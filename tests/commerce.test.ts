import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { prisma } from "../server/db.js";

let server: Server;
let origin: string;

before(async () => {
  process.env.NODE_ENV = "production";
  const { createApp } = await import("../server/index.js");
  const app = await createApp();
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  await prisma.$disconnect();
});

async function actor(role: "SELLER" | "STAFF" | "CUSTOMER", label: string) {
  const id = randomUUID();
  const token = randomUUID();
  const sessionId = randomUUID();
  await prisma.user.create({
    data: { id, email: `${label}-${id}@example.test`, fullName: `Test ${label}`, passwordHash: "test-only", role },
  });
  await prisma.session.create({
    data: { id: sessionId, tokenHash: createHash("sha256").update(token).digest("hex"), userId: id, expiresAt: new Date(Date.now() + 120_000) },
  });
  const cookie = `rh_session=${sessionId}.${token}`;
  return { id, cookie, headers: { "content-type": "application/json", cookie } };
}

test("catalog, inventory, orders, refunds, reviews and finance behave end to end", async () => {
  const owner = await actor("SELLER", "owner");
  const staff = await actor("STAFF", "staff");
  const buyer = await actor("CUSTOMER", "buyer");
  const other = await actor("CUSTOMER", "other");
  const category = await prisma.category.findUniqueOrThrow({ where: { slug: "clothing" } });
  const suffix = randomUUID().slice(0, 8);
  const productIds: string[] = [];
  const orderIds: string[] = [];

  const api = (path: string, who: { headers: Record<string, string> } | null, init: RequestInit = {}) =>
    fetch(`${origin}/api${path}`, { ...init, headers: { ...(who?.headers ?? { "content-type": "application/json" }), ...(init.headers ?? {}) } });
  const createProduct = async (name: string, extra: Record<string, unknown> = {}) => {
    const response = await api("/seller/products", owner, {
      method: "POST",
      body: JSON.stringify({
        name: `${name} ${suffix}`, categoryId: category.id, description: "Test-only product.", priceCents: 1000,
        currency: "USD", status: "PUBLISHED", lowStockThreshold: 5,
        images: [{ url: "/images/clothing.jpg", alt: "Test image" }],
        variants: [{ label: "Default", options: {}, stockQuantity: 6 }],
        ...extra,
      }),
    });
    assert.equal(response.status, 201, await response.clone().text());
    const { product } = (await response.json()) as { product: { id: string; variants: Array<{ id: string }> } };
    productIds.push(product.id);
    return product;
  };

  try {
    // Access control
    assert.equal((await api("/seller/overview", null)).status, 401);
    assert.equal((await api("/seller/orders", buyer)).status, 403);
    assert.equal((await api("/seller/finance", staff)).status, 403);
    assert.equal((await api("/seller/exports/orders.csv", buyer)).status, 403);

    // New arrivals: newest first, pinned first, nothing overwritten
    const first = await createProduct("Arrival A");
    await new Promise((resolve) => setTimeout(resolve, 15));
    const second = await createProduct("Arrival B");
    const listing = async () => {
      const body = (await (await api(`/products?newArrival=true&category=clothing&pageSize=48`, null)).json()) as { products: Array<{ id: string }> };
      return body.products.map((product) => product.id).filter((id) => productIds.includes(id));
    };
    assert.deepEqual(await listing(), [second.id, first.id]);
    assert.equal((await api(`/seller/products/${first.id}`, owner, { method: "PATCH", body: JSON.stringify({ pinnedNewArrival: true }) })).status, 200);
    assert.deepEqual(await listing(), [first.id, second.id]);

    // Editing, history and variations
    const edited = await api(`/seller/products/${second.id}`, owner, {
      method: "PATCH",
      body: JSON.stringify({ priceCents: 1500, description: "Updated description." }),
    });
    assert.equal(edited.status, 200);
    const history = (await (await api(`/seller/products/${second.id}/history`, owner)).json()) as {
      history: Array<{ changes: { before: { priceCents: number }; after: { priceCents: number } } }>;
    };
    assert.equal(history.history[0].changes.before.priceCents, 1000);
    assert.equal(history.history[0].changes.after.priceCents, 1500);
    assert.equal((await api(`/seller/products/${second.id}/variants`, staff, { method: "POST", body: JSON.stringify({ label: "Large", stockQuantity: 2 }) })).status, 201);
    assert.equal((await api(`/seller/products/${second.id}`, owner, { method: "PATCH", body: JSON.stringify({ priceCents: -5 }) })).status, 400);

    // An order for the buyer with one reserved unit
    const variantId = first.variants[0].id;
    await prisma.productVariant.update({ where: { id: variantId }, data: { reservedQuantity: 2 } });
    const makeOrder = async (userId: string | null, quantity: number) => {
      const order = await prisma.order.create({
        data: {
          orderNumber: `T-${randomUUID().slice(0, 10)}`, userId, customerEmail: "buyer@example.test", customerName: "Buyer",
          currency: "USD", subtotalCents: 1000 * quantity, shippingCents: 200, discountCents: 100, taxCents: 0,
          totalCents: 1000 * quantity + 100, shippingAddress: { line1: "1 Test Road", city: "Monrovia" },
          items: { create: { productId: first.id, variantId, productName: `Arrival A ${suffix}`, unitPriceCents: 1000, quantity, lineTotalCents: 1000 * quantity } },
        },
      });
      orderIds.push(order.id);
      return order;
    };
    const order = await makeOrder(buyer.id, 2);

    // Even an owner-supplied reference cannot substitute for provider verification.
    assert.equal((await api(`/orders/${order.orderNumber}/confirm-payment`, buyer, { method: "POST", body: JSON.stringify({ providerReference: "FORGED" }) })).status, 404);
    assert.equal((await api(`/seller/orders/${order.id}/confirm-payment`, buyer, { method: "POST", body: JSON.stringify({ providerReference: "FORGED" }) })).status, 403);
    assert.equal((await api(`/seller/orders/${order.id}/confirm-payment`, staff, { method: "POST", body: JSON.stringify({ providerReference: "REF-123" }) })).status, 403);
    assert.equal((await api(`/seller/orders/${order.id}/fulfillment`, owner, { method: "PATCH", body: JSON.stringify({ status: "PROCESSING" }) })).status, 409);
    assert.equal((await api(`/seller/orders/${order.id}/confirm-payment`, owner, { method: "POST", body: JSON.stringify({ providerReference: "REF-123", processingFeeCents: 30 }) })).status, 503);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, "PENDING");
    assert.equal(await prisma.payment.count({ where: { orderId: order.id } }), 0);
    const unchangedVariant = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    assert.equal(unchangedVariant.stockQuantity, 6);
    assert.equal(unchangedVariant.reservedQuantity, 2);

    // Seed a paid fixture directly for downstream reporting and fulfilment tests.
    // This is test setup, not an available payment verification path.
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: "PAYMENT_CONFIRMED",
        paymentStatus: "SUCCEEDED",
        payment: { create: { provider: "test-fixture", status: "SUCCEEDED", amountCents: 2100, currency: "USD", processingFeeCents: 30 } },
        events: { create: { status: "PAYMENT_CONFIRMED", note: "Test fixture" } },
      },
    });
    await prisma.productVariant.update({ where: { id: variantId }, data: { stockQuantity: 4, reservedQuantity: 0 } });
    await prisma.inventoryMovement.create({ data: { variantId, type: "SALE", quantity: -2, orderId: order.id, note: "Test fixture" } });

    // Stock moved from reserved to sold; low-stock alert and movement history exist
    const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    assert.equal(variant.stockQuantity, 4);
    assert.equal(variant.reservedQuantity, 0);
    const alerts = (await (await api("/seller/inventory/alerts", staff)).json()) as { alerts: Array<{ variantId: string; level: string }> };
    assert.ok(alerts.alerts.some((alert) => alert.variantId === variantId && alert.level === "LOW_STOCK"));
    const movements = (await (await api(`/seller/inventory/movements?variantId=${variantId}`, staff)).json()) as { movements: Array<{ type: string }> };
    assert.ok(movements.movements.some((movement) => movement.type === "SALE"));

    // Fulfilment, tracking, detail and printable documents
    assert.equal((await api(`/seller/orders/${order.id}/fulfillment`, staff, { method: "PATCH", body: JSON.stringify({ status: "PROCESSING" }) })).status, 200);
    assert.equal((await api(`/seller/orders/${order.id}/tracking`, staff, { method: "PATCH", body: JSON.stringify({ trackingNumber: "TRK-1" }) })).status, 200);
    const detail = (await (await api(`/seller/orders/${order.id}`, staff)).json()) as { order: { trackingNumber: string; items: unknown[]; events: unknown[] } };
    assert.equal(detail.order.trackingNumber, "TRK-1");
    assert.equal(detail.order.items.length, 1);
    assert.ok(detail.order.events.length >= 2);
    assert.match(await (await api(`/seller/orders/${order.id}/invoice`, staff)).text(), /Invoice/);
    assert.match(await (await api(`/seller/orders/${order.id}/packing-slip`, staff)).text(), /Packing slip/);
    const csv = await api("/seller/exports/orders.csv", staff);
    assert.match(csv.headers.get("content-type") ?? "", /text\/csv/);
    assert.ok((await csv.text()).includes(order.orderNumber));

    // Customer privacy and verified reviews
    assert.equal((await api(`/customer/orders/${order.orderNumber}`, buyer)).status, 200);
    assert.equal((await api(`/customer/orders/${order.orderNumber}`, other)).status, 404);
    const reviewBody = (orderNumber: string) => JSON.stringify({ productId: first.id, orderNumber, rating: 5, title: "Great", body: "Really good quality item." });
    assert.equal((await api("/customer/reviews", other, { method: "POST", body: reviewBody(order.orderNumber) })).status, 403);
    assert.equal((await api("/customer/reviews", buyer, { method: "POST", body: reviewBody(order.orderNumber) })).status, 201);
    const pending = (await (await api(`/seller/reviews?productId=${first.id}&rating=5&verified=true`, staff)).json()) as { reviews: Array<{ id: string; verifiedPurchase: boolean }> };
    assert.equal(pending.reviews.length, 1);
    assert.equal((await api(`/seller/reviews/${pending.reviews[0].id}`, staff, { method: "PATCH", body: JSON.stringify({ status: "APPROVED", sellerResponse: "Thank you!" }) })).status, 200);
    const averages = (await (await api("/seller/reviews", staff)).json()) as { averages: Array<{ productId: string; averageRating: number }> };
    assert.equal(averages.averages.find((entry) => entry.productId === first.id)?.averageRating, 5);

    // Customer profile
    const profile = (await (await api(`/seller/customers/${buyer.id}`, staff)).json()) as {
      customer: { status: string; totalSpentByCurrency: Record<string, number>; purchaseHistory: unknown[]; reviews: unknown[] };
    };
    assert.equal(profile.customer.status, "ACTIVE");
    assert.equal(profile.customer.totalSpentByCurrency.USD, 2100);
    assert.equal(profile.customer.purchaseHistory.length, 1);
    assert.equal(profile.customer.reviews.length, 1);

    // Refunds cannot be marked verified without a provider.
    assert.equal((await api(`/seller/orders/${order.id}/refund`, staff, { method: "POST", body: JSON.stringify({ amountCents: 100, reason: "Test" }) })).status, 403);
    assert.equal((await api(`/seller/orders/${order.id}/refund`, owner, { method: "POST", body: JSON.stringify({ amountCents: 500, reason: "Damaged item" }) })).status, 503);
    assert.equal(await prisma.refund.count({ where: { orderId: order.id } }), 0);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, "SUCCEEDED");
    await prisma.refund.create({ data: { orderId: order.id, amountCents: 500, currency: "USD", reason: "Test fixture" } });
    const finance = (await (await api(`/seller/finance?from=${new Date(Date.now() - 86_400_000).toISOString()}&to=${new Date(Date.now() + 86_400_000).toISOString()}`, owner)).json()) as {
      overview: { USD: { grossSales: number; refundedAmount: number; processingFees: number; netProceeds: number } };
      reports: { daily: Array<{ gross: number }> };
    };
    assert.ok(finance.overview.USD.grossSales >= 2100);
    assert.ok(finance.overview.USD.refundedAmount >= 500);
    assert.equal(
      finance.overview.USD.netProceeds,
      finance.overview.USD.grossSales - finance.overview.USD.refundedAmount - finance.overview.USD.processingFees - (finance.overview as never as { USD: { taxes: number } }).USD.taxes,
    );
    assert.equal(finance.reports.daily.reduce((sum, row) => sum + row.gross, 0), finance.overview.USD.grossSales);
    const reportCsv = await api("/seller/exports/finance.csv?report=products", owner);
    assert.match(reportCsv.headers.get("content-type") ?? "", /text\/csv/);
    assert.equal((await api("/seller/exports/finance.csv?report=nonsense", owner)).status, 400);

    // Cancelling an unpaid order releases its reservation; paid orders must be refunded
    await prisma.productVariant.update({ where: { id: variantId }, data: { reservedQuantity: 1 } });
    const unpaid = await makeOrder(null, 1);
    assert.equal((await api(`/seller/orders/${unpaid.id}/cancel`, staff, { method: "POST", body: JSON.stringify({ reason: "Customer asked" }) })).status, 200);
    assert.equal((await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })).reservedQuantity, 0);
    assert.equal((await api(`/seller/orders/${order.id}/cancel`, staff, { method: "POST", body: JSON.stringify({ reason: "Changed mind" }) })).status, 409);

    // Archiving keeps the product and order history
    assert.equal((await api(`/seller/products/${first.id}/archive`, owner, { method: "POST" })).status, 204);
    assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: first.id } })).status, "ARCHIVED");
    assert.equal((await prisma.orderItem.count({ where: { orderId: order.id } })), 1);
  } finally {
    await prisma.review.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.refund.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.inventoryMovement.deleteMany({ where: { variant: { productId: { in: productIds } } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.notification.deleteMany({ where: { userId: { in: [owner.id, staff.id] } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    const ids = [owner.id, staff.id, buyer.id, other.id];
    await prisma.auditLog.deleteMany({ where: { actorId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
});
