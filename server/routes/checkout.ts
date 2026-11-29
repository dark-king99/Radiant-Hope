import { Router } from "express";
import { prisma } from "../db.js";
import { getPaymentReadiness } from "../payments.js";
import { getShopifyClient, readShopifyConfig } from "../shopify.js";
import { syncProductToShopify } from "../shopifyAdmin.js";
import { getCart } from "./cart.js";

const router = Router();

async function unavailableRequirements() {
  const readiness = getPaymentReadiness();
  // With Shopify checkout, currency, shipping rates and taxes are configured in Shopify.
  if (readiness.selectedProvider === "shopify") return readiness.requirements;

  const [currency, shipping] = await Promise.all([
    prisma.storeSetting.findUnique({ where: { key: "currency" }, select: { value: true } }),
    prisma.storeSetting.findUnique({ where: { key: "shipping" }, select: { value: true } }),
  ]);
  const requirements: string[] = [];
  if (!process.env.STORE_CURRENCY && !currency) requirements.push("Store currency has not been configured.");
  if (!shipping) requirements.push("Shipping regions and rates have not been configured.");
  requirements.push(...readiness.requirements);
  return requirements;
}

router.get("/status", async (_request, response) => {
  const readiness = getPaymentReadiness();
  const requirements = await unavailableRequirements();
  const available = readiness.available && requirements.length === 0;
  response.json({
    available,
    provider: available ? readiness.selectedProvider : null,
    requirements,
    message: available
      ? "Checkout is completed securely on Shopify."
      : "Checkout is not available until the store's market, delivery, and payment settings are confirmed.",
  });
});

const CART_CREATE = `#graphql
  mutation RadiantHopeCheckout($input: CartInput!) {
    cartCreate(input: $input) {
      cart { id checkoutUrl totalQuantity }
      userErrors { code field message }
      warnings { code message }
    }
  }
`;

type CartCreateResult = {
  cartCreate: {
    cart: { id: string; checkoutUrl: string; totalQuantity: number } | null;
    userErrors: Array<{ code: string | null; field: string[] | null; message: string }>;
    warnings: Array<{ code: string; message: string }>;
  };
};

/**
 * Starts checkout: turns the shopper's bag into a Shopify cart and returns its checkout
 * URL. Payment is taken by Shopify; the order comes back through the orders/paid webhook.
 */
router.post("/", async (request, response) => {
  const readiness = getPaymentReadiness();
  const requirements = await unavailableRequirements();
  const client = getShopifyClient();
  if (readiness.selectedProvider !== "shopify" || !readiness.available || requirements.length || !client) {
    response.status(503).json({ error: "Checkout is currently unavailable.", requirements });
    return;
  }

  const cart = await getCart(request, response);
  const load = () =>
    prisma.cartItem.findMany({
      where: { cartId: cart.id },
      include: { product: { select: { id: true, name: true, status: true } }, variant: true },
      orderBy: { createdAt: "asc" },
    });
  let items = await load();
  if (!items.length) {
    response.status(400).json({ error: "Your bag is empty." });
    return;
  }
  const unavailable = items.filter((item) => item.product.status !== "PUBLISHED");
  if (unavailable.length) {
    response.status(409).json({ error: `${unavailable.map((item) => item.product.name).join(", ")} is no longer available. Remove it to continue.` });
    return;
  }
  const short = items.filter((item) => item.quantity > item.variant.stockQuantity - item.variant.reservedQuantity);
  if (short.length) {
    response.status(409).json({ error: `Only limited stock is left for ${short.map((item) => item.product.name).join(", ")}. Update your bag to continue.` });
    return;
  }

  // Anything not yet in Shopify is pushed now, so checkout never fails on a missed sync.
  const unsynced = [...new Set(items.filter((item) => !item.variant.shopifyVariantId).map((item) => item.product.id))];
  if (unsynced.length) {
    for (const productId of unsynced) await syncProductToShopify(productId);
    items = await load();
    const stillMissing = items.filter((item) => !item.variant.shopifyVariantId);
    if (stillMissing.length) {
      console.error("[checkout] products could not be prepared in Shopify:", stillMissing.map((item) => item.product.id));
      response.status(503).json({ error: "Some items could not be prepared for checkout. Please try again shortly." });
      return;
    }
  }

  const tokenKind = readShopifyConfig().config?.token.kind;
  const { data, errors } = await client.request<CartCreateResult>(CART_CREATE, {
    variables: {
      input: {
        lines: items.map((item) => ({ merchandiseId: item.variant.shopifyVariantId, quantity: item.quantity })),
        // Returned on the order as note attributes: links the payment back to this bag and account.
        attributes: [{ key: "rh_cart_id", value: cart.id }, ...(request.user ? [{ key: "rh_user_id", value: request.user.id }] : [])],
        ...(request.user ? { buyerIdentity: { email: request.user.email } } : {}),
      },
    },
    // Shopify asks server-side callers using a private token to forward the buyer's IP.
    ...(tokenKind === "private" && request.ip ? { headers: { "Shopify-Storefront-Buyer-IP": request.ip } } : {}),
  });
  const created = data?.cartCreate;
  if (errors || !created?.cart || created.userErrors.length) {
    console.error("[checkout] cartCreate failed:", JSON.stringify(errors ?? created?.userErrors));
    response.status(502).json({ error: "Checkout could not be started. Please try again in a moment." });
    return;
  }
  response.json({ checkoutUrl: created.cart.checkoutUrl, provider: "shopify" });
});

export default router;
