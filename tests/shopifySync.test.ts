import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, test } from "node:test";

/**
 * The web app → Shopify integration, end to end, against a fake Shopify:
 * every request to *.myshopify.com is answered here (token exchange, Admin GraphQL,
 * Storefront cartCreate). The database, HTTP routes and webhook signatures are real.
 */

const SHOP = "radiant-hope-test.myshopify.com";
const SECRET = "test-client-secret";
Object.assign(process.env, {
  NODE_ENV: "production",
  SHOPIFY_STORE_DOMAIN: SHOP,
  SHOPIFY_STOREFRONT_ACCESS_TOKEN: "storefront-token",
  SHOPIFY_CLIENT_ID: "test-client-id",
  SHOPIFY_CLIENT_SECRET: SECRET,
  PUBLIC_URL: "https://radiant-hope.example",
  PAYMENT_PROVIDER: "shopify",
});

type Call = { url: string; headers: Record<string, string>; body: string };
const calls: Call[] = [];
const shopify = {
  tokenRequests: 0,
  products: new Map<string, { id: string; handle: string; variants: Map<string, string> }>(),
  cartInputs: [] as unknown[],
};
let nextId = 1000;

function graphqlResponse(query: string, variables: Record<string, any>) {
  if (query.includes("locations(")) return { locations: { nodes: [{ id: "gid://shopify/Location/1", isActive: true }] } };
  if (query.includes("publications(")) {
    return {
      publications: {
        nodes: [
          { id: "gid://shopify/Publication/online", catalog: { title: "Online Store" }, channels: { nodes: [{ name: "Online Store" }] } },
          { id: "gid://shopify/Publication/headless", catalog: { title: "Headless" }, channels: { nodes: [{ name: "Headless" }] } },
        ],
      },
    };
  }
  if (query.includes("productSet(")) {
    const { identifier, input } = variables;
    let product = identifier.id
      ? [...shopify.products.values()].find((item) => item.id === identifier.id)
      : shopify.products.get(identifier.handle);
    if (!product) {
      product = { id: `gid://shopify/Product/${nextId++}`, handle: input.handle, variants: new Map() };
      shopify.products.set(input.handle, product);
    }
    const nodes = input.variants.map((variant: any) => {
      const key = JSON.stringify(variant.optionValues);
      const id = variant.id ?? product!.variants.get(key) ?? `gid://shopify/ProductVariant/${nextId++}`;
      product!.variants.set(key, id);
      return { id, selectedOptions: variant.optionValues.map((option: any) => ({ name: option.optionName, value: option.name })) };
    });
    return { productSet: { product: { id: product.id, status: input.status, variants: { nodes } }, userErrors: [] } };
  }
  if (query.includes("publishablePublish(")) return { publishablePublish: { userErrors: [] } };
  if (query.includes("cartCreate(")) {
    shopify.cartInputs.push(variables.input);
    return { cartCreate: { cart: { id: "gid://shopify/Cart/1", checkoutUrl: `https://${SHOP}/cart/c/test-checkout`, totalQuantity: 1 }, userErrors: [], warnings: [] } };
  }
  throw new Error(`Unexpected Shopify query: ${query.slice(0, 80)}`);
}

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.includes(".myshopify.com")) return realFetch(input, init);
  const headers = Object.fromEntries(new Headers(init?.headers).entries());
  const body = init?.body instanceof URLSearchParams ? init.body.toString() : String(init?.body ?? "");
  calls.push({ url, headers, body });
  if (url.endsWith("/admin/oauth/access_token")) {
    shopify.tokenRequests += 1;
    const params = new URLSearchParams(body);
    const ok = params.get("grant_type") === "client_credentials" && params.get("client_secret") === SECRET;
    return Response.json(ok ? { access_token: "admin-token", scope: "write_products", expires_in: 86399 } : { error: "invalid_client" }, { status: ok ? 200 : 400 });
  }
  const { query, variables } = JSON.parse(body);
  return Response.json({ data: graphqlResponse(query, variables) });
}) as typeof fetch;

const { prisma } = await import("../server/db.js");
const { buildProductSetInput, syncProductToShopify, productForSyncInclude } = await import("../server/shopifyAdmin.js");

let server: Server;
let origin: string;
const suffix = randomUUID().slice(0, 8);
let categoryId = "";
let productId = "";

before(async () => {
  const { createApp } = await import("../server/index.js");
  server = (await createApp()).listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const category = await prisma.category.create({ data: { name: `Shopify test ${suffix}`, slug: `shopify-test-${suffix}` } });
  categoryId = category.id;
  const product = await prisma.product.create({
    data: {
      name: `Linen shirt ${suffix}`,
      slug: `linen-shirt-${suffix}`,
      description: "Breathable linen.\n\nRelaxed fit.",
      status: "PUBLISHED",
      publishedAt: new Date(),
      priceCents: 3900,
      compareAtCents: 4900,
      currency: "USD",
      categoryId,
      tags: ["linen"],
      images: { create: [{ url: "/images/clothing.jpg", alt: "A linen shirt", sortOrder: 0 }] },
      variants: {
        create: [
          { label: "S", options: { size: "S" }, stockQuantity: 5, sku: `LS-S-${suffix}`, position: 0 },
          { label: "M", options: { size: "M" }, stockQuantity: 2, reservedQuantity: 1, position: 1 },
        ],
      },
    },
  });
  productId = product.id;
});

after(async () => {
  const orders = await prisma.order.findMany({ where: { orderNumber: { startsWith: `SH-${suffix}` } }, select: { id: true } });
  const orderIds = orders.map((order) => order.id);
  await prisma.inventoryMovement.deleteMany({ where: { variant: { productId } } });
  await prisma.refund.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.cartItem.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { categoryId } });
  await prisma.category.deleteMany({ where: { id: categoryId } });
  await prisma.shopifyWebhookDelivery.deleteMany({ where: { id: { startsWith: `test-${suffix}` } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

test("productSet input mirrors the product, its options, stock and photos", async () => {
  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId }, include: productForSyncInclude });
  const { input } = buildProductSetInput(product, { locationId: "gid://shopify/Location/1", publicUrl: "https://radiant-hope.example", includeFiles: true, vendor: "Radiant Hope Store" });
  assert.equal(input.title, `Linen shirt ${suffix}`);
  assert.equal(input.handle, `linen-shirt-${suffix}`);
  assert.equal(input.status, "ACTIVE");
  assert.equal(input.descriptionHtml, "<p>Breathable linen.</p><p>Relaxed fit.</p>");
  assert.deepEqual(input.productOptions, [{ name: "Size", values: [{ name: "S" }, { name: "M" }] }]);
  const variants = input.variants as Array<Record<string, any>>;
  assert.deepEqual(variants[0].optionValues, [{ optionName: "Size", name: "S" }]);
  assert.equal(variants[0].price, "39.00");
  assert.equal(variants[0].compareAtPrice, "49.00");
  assert.deepEqual(variants[0].inventoryQuantities, [{ locationId: "gid://shopify/Location/1", name: "available", quantity: 5 }]);
  assert.deepEqual(variants[1].inventoryQuantities, [{ locationId: "gid://shopify/Location/1", name: "available", quantity: 1 }], "reserved stock is held back");
  assert.deepEqual(variants[0].inventoryItem, { tracked: true, sku: `LS-S-${suffix}` });
  assert.deepEqual(input.files, [{ originalSource: "https://radiant-hope.example/images/clothing.jpg", alt: "A linen shirt", contentType: "IMAGE" }]);
});

test("a single-option product uses Shopify's Default Title variant; relative photos need PUBLIC_URL", () => {
  const product = {
    name: "Rice", slug: "rice", description: "Long grain", status: "DRAFT", priceCents: 1450, compareAtCents: null, brand: null, tags: [], seoTitle: null, seoDescription: null,
    category: { name: "Pantry", parent: { name: "Food & groceries" } },
    images: [{ url: "/images/food.jpg", alt: "Rice" }],
    variants: [{ label: "Standard", options: {}, priceCents: null, stockQuantity: 9, reservedQuantity: 0, sku: null, shopifyVariantId: null }],
  } as unknown as Parameters<typeof buildProductSetInput>[0];
  const { input, skippedImages } = buildProductSetInput(product, { locationId: "L", publicUrl: null, includeFiles: true, vendor: "Radiant Hope Store" });
  assert.deepEqual(input.productOptions, [{ name: "Title", values: [{ name: "Default Title" }] }]);
  assert.equal(input.status, "DRAFT");
  assert.equal(input.productType, "Food & groceries");
  assert.deepEqual(input.files, []);
  assert.deepEqual(skippedImages, ["/images/food.jpg"]);
});

test("syncing creates the product in Shopify, publishes it to Headless and stores the IDs", async () => {
  calls.length = 0;
  const first = await syncProductToShopify(productId);
  assert.equal(first.ok, true, first.error);
  assert.equal(shopify.tokenRequests, 1, "client credentials exchanged once");
  const productSet = calls.find((call) => call.body.includes("productSet("))!;
  assert.equal(productSet.url, `https://${SHOP}/admin/api/2026-10/graphql.json`);
  assert.equal(productSet.headers["x-shopify-access-token"], "admin-token");
  assert.deepEqual(JSON.parse(productSet.body).variables.identifier, { handle: `linen-shirt-${suffix}` });
  const publish = calls.find((call) => call.body.includes("publishablePublish("))!;
  assert.deepEqual(JSON.parse(publish.body).variables.input, [{ publicationId: "gid://shopify/Publication/headless" }], "only the Headless channel");

  const saved = await prisma.product.findUniqueOrThrow({ where: { id: productId }, include: { variants: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] } } });
  assert.match(saved.shopifyProductId ?? "", /^gid:\/\/shopify\/Product\//);
  assert.equal(saved.shopifySyncError, null);
  assert.ok(saved.variants.every((variant) => variant.shopifyVariantId?.startsWith("gid://shopify/ProductVariant/")));

  // Second sync: updates by ID, keeps variant IDs, does not re-upload unchanged photos.
  calls.length = 0;
  await prisma.productVariant.update({ where: { id: saved.variants[0].id }, data: { stockQuantity: 4 } });
  assert.equal((await syncProductToShopify(productId)).ok, true);
  const second = JSON.parse(calls.find((call) => call.body.includes("productSet("))!.body).variables;
  assert.deepEqual(second.identifier, { id: saved.shopifyProductId });
  assert.equal(second.input.files, undefined);
  assert.equal(second.input.variants[0].id, saved.variants[0].shopifyVariantId);
  assert.equal(second.input.variants[0].inventoryQuantities[0].quantity, 4);
  assert.equal(shopify.tokenRequests, 1, "the cached token is reused");
});

test("demo products are never sent to Shopify", async () => {
  await prisma.product.update({ where: { id: productId }, data: { tags: ["linen", "demo"] } });
  const result = await syncProductToShopify(productId);
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /Demo products/);
  await prisma.product.update({ where: { id: productId }, data: { tags: ["linen"] } });
});

test("checkout turns the bag into a Shopify cart and returns its checkout URL", async () => {
  const variant = await prisma.productVariant.findFirstOrThrow({ where: { productId, label: "S" } });
  const add = await fetch(`${origin}/api/cart/items`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ variantId: variant.id, quantity: 2 }) });
  assert.equal(add.status, 201);
  const cookie = add.headers.get("set-cookie")!.split(";")[0];
  const status = await (await fetch(`${origin}/api/checkout/status`, { headers: { cookie } })).json();
  assert.equal(status.available, true);
  assert.equal(status.provider, "shopify");
  const cart = await (await fetch(`${origin}/api/cart`, { headers: { cookie } })).json();
  assert.ok(!("costCents" in cart.items[0].product), "the bag never exposes cost price");

  const response = await fetch(`${origin}/api/checkout`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: "{}" });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.checkoutUrl, `https://${SHOP}/cart/c/test-checkout`);
  const input = shopify.cartInputs.at(-1) as { lines: unknown[]; attributes: Array<{ key: string; value: string }> };
  assert.deepEqual(input.lines, [{ merchandiseId: variant.shopifyVariantId, quantity: 2 }]);
  assert.ok(input.attributes.some((attribute) => attribute.key === "rh_cart_id"));
});

function sign(body: string, secret = SECRET) {
  return createHmac("sha256", secret).update(body).digest("base64");
}
async function deliver(topic: string, payload: unknown, options: { id?: string; secret?: string } = {}) {
  const body = JSON.stringify(payload);
  return fetch(`${origin}/api/shopify/webhooks`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-shopify-topic": topic,
      "x-shopify-shop-domain": SHOP,
      "x-shopify-webhook-id": options.id ?? `test-${suffix}-${randomUUID()}`,
      "x-shopify-hmac-sha256": sign(body, options.secret),
    },
    body,
  });
}

test("a paid Shopify order is recorded here, lowers stock and empties the bag", async () => {
  const variant = await prisma.productVariant.findFirstOrThrow({ where: { productId, label: "S" } });
  const cartItem = await prisma.cartItem.findFirstOrThrow({ where: { variantId: variant.id } });
  const numericVariantId = Number(variant.shopifyVariantId!.split("/").pop());
  const payload = {
    id: 777001,
    admin_graphql_api_id: `gid://shopify/Order/${suffix}`,
    name: `#${suffix}`,
    email: "ama@example.test",
    currency: "USD",
    total_price: "83.00",
    subtotal_price: "78.00",
    total_tax: "0.00",
    total_discounts: "0.00",
    total_shipping_price_set: { shop_money: { amount: "5.00" } },
    financial_status: "paid",
    note_attributes: [{ name: "rh_cart_id", value: cartItem.cartId }],
    customer: { first_name: "Ama", last_name: "Mensah", email: "ama@example.test" },
    shipping_address: { address1: "Broad Street", city: "Monrovia", country: "Liberia" },
    line_items: [{ variant_id: numericVariantId, quantity: 2, price: "39.00", title: `Linen shirt ${suffix}`, variant_title: "S", sku: variant.sku }],
  };

  assert.equal((await deliver("orders/paid", payload, { secret: "wrong" })).status, 401, "a bad signature is refused");

  const deliveryId = `test-${suffix}-paid`;
  const response = await deliver("orders/paid", payload, { id: deliveryId });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "created", orderNumber: `SH-${suffix}` });

  const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: `SH-${suffix}` }, include: { items: true, payment: true } });
  assert.equal(order.paymentStatus, "SUCCEEDED");
  assert.equal(order.status, "PAYMENT_CONFIRMED");
  assert.equal(order.totalCents, 8300);
  assert.equal(order.shippingCents, 500);
  assert.equal(order.payment?.provider, "shopify");
  assert.equal(order.items[0].variantId, variant.id);
  assert.equal((await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stockQuantity, variant.stockQuantity - 2);
  assert.equal(await prisma.cartItem.count({ where: { cartId: cartItem.cartId } }), 0, "the bag is emptied");

  // The same delivery again, and the same order under a new delivery ID, change nothing.
  assert.deepEqual(await (await deliver("orders/paid", payload, { id: deliveryId })).json(), { status: "duplicate" });
  assert.equal((await (await deliver("orders/paid", payload)).json()).status, "exists");
  assert.equal((await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stockQuantity, variant.stockQuantity - 2);

  // A refund with restock returns the items.
  const refund = await deliver("refunds/create", {
    id: 555,
    order_id: 0,
    refund_line_items: [{ quantity: 1, restock_type: "return", line_item: { variant_id: numericVariantId } }],
    transactions: [{ kind: "refund", status: "success", amount: "39.00" }],
  });
  assert.equal((await refund.json()).status, "unknown", "refunds for unknown orders are ignored");
  await prisma.order.update({ where: { id: order.id }, data: { shopifyOrderId: "gid://shopify/Order/777001" } });
  const recorded = await deliver("refunds/create", {
    id: 556,
    order_id: 777001,
    refund_line_items: [{ quantity: 1, restock_type: "return", line_item: { variant_id: numericVariantId } }],
    transactions: [{ kind: "refund", status: "success", amount: "39.00" }],
  });
  assert.equal((await recorded.json()).status, "recorded");
  const refunded = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(refunded.paymentStatus, "PARTIALLY_REFUNDED");
  assert.equal((await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stockQuantity, variant.stockQuantity - 1);
});

test("seller endpoints require a seller and report the connection", async () => {
  assert.equal((await fetch(`${origin}/api/seller/shopify`)).status, 401);
  const status = await (await fetch(`${origin}/api/shopify/status`)).json();
  assert.equal(status.configured, true);
  assert.ok(!JSON.stringify(status).includes("storefront-token"), "tokens are never returned");
  assert.equal(createHash("sha256").update("x").digest("hex").length, 64);
});

test("a refused Shopify token request explains the cause", async () => {
  const { tokenErrorMessage } = await import("../server/shopifyAdmin.js");
  const notPermitted = tokenErrorMessage(400, {}, "Oauth error shop_not_permitted: Client credentials cannot be performed on this shop.", "shop.myshopify.com");
  assert.match(notPermitted, /shop_not_permitted/);
  assert.match(notPermitted, /same Shopify organization/);
  const badClient = tokenErrorMessage(400, { error: "invalid_client" }, "", "shop.myshopify.com");
  assert.match(badClient, /Client ID or Client secret is wrong/);
});

test("photo addresses are checked before they are sent to Shopify", async () => {
  const { checkImageSource } = await import("../server/shopifyAdmin.js");
  const answer = (status: number, type: string) => (async () => new Response("x", { status, headers: { "content-type": type } })) as typeof fetch;
  assert.equal(await checkImageSource("https://a.test/p.jpg", answer(200, "image/jpeg")), null);
  assert.match((await checkImageSource("https://a.test/p", answer(200, "text/html; charset=utf-8")))!, /web page, not a photo/);
  assert.match((await checkImageSource("https://a.test/p.jpg", answer(404, "text/plain")))!, /404/);
  const offline = (async () => { throw new TypeError("fetch failed"); }) as typeof fetch;
  assert.equal(await checkImageSource("https://a.test/p.jpg", offline), null, "a network hiccup never drops a photo");
});
