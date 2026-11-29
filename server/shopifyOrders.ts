import type { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { queueShopifySync } from "./shopifyAdmin.js";

/**
 * Orders paid through Shopify checkout come back to the web app as webhooks:
 *   orders/paid       → create the order (payment confirmed), lower stock, empty the bag
 *   orders/cancelled  → mark cancelled and return stock
 *   refunds/create    → record the refund and return restocked items
 * Every handler is idempotent: Shopify may deliver the same event more than once.
 */

type Money = { shop_money?: { amount: string } };
export type ShopifyOrderPayload = {
  id: number;
  admin_graphql_api_id: string;
  name: string;
  email: string | null;
  contact_email?: string | null;
  currency: string;
  total_price: string;
  subtotal_price: string;
  total_tax: string;
  total_discounts: string;
  total_shipping_price_set?: Money;
  financial_status: string;
  note_attributes?: Array<{ name: string; value: string }>;
  customer?: { first_name?: string | null; last_name?: string | null; email?: string | null; phone?: string | null } | null;
  shipping_address?: Record<string, string | null> | null;
  line_items: Array<{ variant_id: number | null; quantity: number; price: string; title: string; variant_title: string | null; sku: string | null }>;
  cancel_reason?: string | null;
};

export type ShopifyRefundPayload = {
  id: number;
  order_id: number;
  note?: string | null;
  refund_line_items?: Array<{ quantity: number; restock_type?: string; line_item: { variant_id: number | null } }>;
  transactions?: Array<{ kind: string; status: string; amount: string; currency?: string }>;
};

const cents = (amount: string | undefined | null) => Math.round(Number.parseFloat(amount ?? "0") * 100) || 0;
const variantGid = (id: number) => `gid://shopify/ProductVariant/${id}`;
const orderGid = (id: number) => `gid://shopify/Order/${id}`;

function attribute(payload: ShopifyOrderPayload, name: string): string | null {
  return payload.note_attributes?.find((item) => item.name === name)?.value ?? null;
}

export async function handleOrderPaid(payload: ShopifyOrderPayload): Promise<{ status: "created" | "exists"; orderNumber: string }> {
  const shopifyOrderId = payload.admin_graphql_api_id || orderGid(payload.id);
  const orderNumber = `SH-${payload.name.replace(/^#/, "")}`;
  const existing = await prisma.order.findUnique({ where: { shopifyOrderId }, select: { orderNumber: true } });
  if (existing) return { status: "exists", orderNumber: existing.orderNumber };

  const variantIds = payload.line_items.filter((item) => item.variant_id).map((item) => variantGid(item.variant_id!));
  const variants = await prisma.productVariant.findMany({
    where: { shopifyVariantId: { in: variantIds } },
    include: { product: { select: { id: true, name: true, images: { take: 1, orderBy: { sortOrder: "asc" } } } } },
  });
  const byGid = new Map(variants.map((variant) => [variant.shopifyVariantId!, variant]));

  const email = (payload.email || payload.contact_email || payload.customer?.email || "").toLowerCase();
  const attributedUser = attribute(payload, "rh_user_id");
  const user = attributedUser
    ? await prisma.user.findUnique({ where: { id: attributedUser }, select: { id: true } })
    : email
      ? await prisma.user.findUnique({ where: { email }, select: { id: true } })
      : null;
  const name = [payload.customer?.first_name, payload.customer?.last_name].filter(Boolean).join(" ") || email || "Shopify customer";
  const total = cents(payload.total_price);

  const order = await prisma.$transaction(async (transaction) => {
    const created = await transaction.order.create({
      data: {
        orderNumber,
        shopifyOrderId,
        userId: user?.id ?? null,
        customerEmail: email || "unknown@shopify.invalid",
        customerName: name,
        customerPhone: payload.customer?.phone ?? null,
        currency: payload.currency,
        status: "PAYMENT_CONFIRMED",
        paymentStatus: "SUCCEEDED",
        subtotalCents: cents(payload.subtotal_price),
        shippingCents: cents(payload.total_shipping_price_set?.shop_money?.amount),
        discountCents: cents(payload.total_discounts),
        taxCents: cents(payload.total_tax),
        totalCents: total,
        shippingAddress: (payload.shipping_address ?? {}) as Prisma.InputJsonValue,
        items: {
          create: payload.line_items.map((item) => {
            const variant = item.variant_id ? byGid.get(variantGid(item.variant_id)) : undefined;
            return {
              productId: variant?.product.id ?? null,
              variantId: variant?.id ?? null,
              productName: variant?.product.name ?? item.title,
              productSku: item.sku,
              variantLabel: item.variant_title && item.variant_title !== "Default Title" ? item.variant_title : null,
              imageUrl: variant?.product.images[0]?.url ?? null,
              unitPriceCents: cents(item.price),
              quantity: item.quantity,
              lineTotalCents: cents(item.price) * item.quantity,
            };
          }),
        },
        payment: {
          create: {
            provider: "shopify",
            providerReference: shopifyOrderId,
            status: "SUCCEEDED",
            amountCents: total,
            currency: payload.currency,
            verifiedAt: new Date(),
          },
        },
        events: { create: { status: "PAYMENT_CONFIRMED", note: `Paid through Shopify checkout (${payload.name}).` } },
      },
    });
    // Stock: Shopify already lowered its own count; mirror the sale here.
    for (const item of payload.line_items) {
      const variant = item.variant_id ? byGid.get(variantGid(item.variant_id)) : undefined;
      if (!variant) continue;
      await transaction.productVariant.update({
        where: { id: variant.id },
        data: { stockQuantity: Math.max(0, variant.stockQuantity - item.quantity) },
      });
      await transaction.inventoryMovement.create({
        data: { variantId: variant.id, type: "SALE", quantity: -item.quantity, orderId: created.id, note: `Shopify order ${payload.name}` },
      });
    }
    const cartId = attribute(payload, "rh_cart_id");
    if (cartId) await transaction.cartItem.deleteMany({ where: { cartId } });
    if (user) {
      await transaction.notification.create({
        data: { userId: user.id, title: `Order ${orderNumber} confirmed`, body: "Thank you — your payment was received.", href: `/account/orders?order=${orderNumber}` },
      });
    }
    return created;
  });
  // Push the authoritative counts back so both systems agree even if an edit raced the sale.
  new Set(variants.map((variant) => variant.product.id)).forEach((productId) => queueShopifySync(productId));
  return { status: "created", orderNumber: order.orderNumber };
}

async function restock(orderId: string, lines: Array<{ variantId: string | null; quantity: number }>, note: string) {
  const touched = new Set<string>();
  await prisma.$transaction(async (transaction) => {
    for (const line of lines) {
      if (!line.variantId || line.quantity <= 0) continue;
      const variant = await transaction.productVariant.update({
        where: { id: line.variantId },
        data: { stockQuantity: { increment: line.quantity } },
        select: { productId: true },
      });
      await transaction.inventoryMovement.create({ data: { variantId: line.variantId, type: "REFUND", quantity: line.quantity, orderId, note } });
      touched.add(variant.productId);
    }
  });
  touched.forEach((productId) => queueShopifySync(productId));
}

export async function handleOrderCancelled(payload: ShopifyOrderPayload): Promise<{ status: "cancelled" | "unknown" | "already" }> {
  const order = await prisma.order.findUnique({
    where: { shopifyOrderId: payload.admin_graphql_api_id || orderGid(payload.id) },
    include: { items: true },
  });
  if (!order) return { status: "unknown" };
  if (order.status === "CANCELLED") return { status: "already" };
  await prisma.order.update({
    where: { id: order.id },
    data: { status: "CANCELLED", events: { create: { status: "CANCELLED", note: `Cancelled in Shopify${payload.cancel_reason ? ` (${payload.cancel_reason})` : ""}.` } } },
  });
  await restock(order.id, order.items.map((item) => ({ variantId: item.variantId, quantity: item.quantity })), "Shopify order cancelled");
  return { status: "cancelled" };
}

export async function handleRefundCreated(payload: ShopifyRefundPayload): Promise<{ status: "recorded" | "unknown" | "exists" }> {
  const order = await prisma.order.findUnique({ where: { shopifyOrderId: orderGid(payload.order_id) }, include: { refunds: true } });
  if (!order) return { status: "unknown" };
  const reference = `gid://shopify/Refund/${payload.id}`;
  if (order.refunds.some((refund) => refund.providerReference === reference)) return { status: "exists" };
  const amount = (payload.transactions ?? [])
    .filter((transaction) => transaction.kind === "refund" && transaction.status === "success")
    .reduce((sum, transaction) => sum + cents(transaction.amount), 0);
  const refundedBefore = order.refunds.reduce((sum, refund) => sum + refund.amountCents, 0);
  const fully = refundedBefore + amount >= order.totalCents;
  await prisma.order.update({
    where: { id: order.id },
    data: {
      paymentStatus: fully ? "REFUNDED" : "PARTIALLY_REFUNDED",
      ...(fully ? { status: "REFUNDED" } : {}),
      refunds: { create: { providerReference: reference, amountCents: amount, currency: order.currency, reason: payload.note ?? null, verifiedAt: new Date() } },
      events: { create: { status: fully ? "REFUNDED" : order.status, note: `Refund of ${(amount / 100).toFixed(2)} ${order.currency} issued in Shopify.` } },
    },
  });
  const variants = await prisma.productVariant.findMany({
    where: { shopifyVariantId: { in: (payload.refund_line_items ?? []).filter((line) => line.line_item.variant_id).map((line) => variantGid(line.line_item.variant_id!)) } },
    select: { id: true, shopifyVariantId: true },
  });
  const byGid = new Map(variants.map((variant) => [variant.shopifyVariantId!, variant.id]));
  await restock(
    order.id,
    (payload.refund_line_items ?? [])
      .filter((line) => line.restock_type && line.restock_type !== "no_restock" && line.line_item.variant_id)
      .map((line) => ({ variantId: byGid.get(variantGid(line.line_item.variant_id!)) ?? null, quantity: line.quantity })),
    "Shopify refund (restocked)",
  );
  return { status: "recorded" };
}
