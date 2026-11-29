import { queueShopifySync } from "../shopifyAdmin.js";
import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireOwner } from "../auth.js";
import { prisma } from "../db.js";

// Mounted inside the seller router, so requireSeller already protects every route here.
const router = Router();

type Tx = Prisma.TransactionClient;

const PAID_STATUSES = ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"] as const;

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  // Neutralise spreadsheet formula injection from customer-supplied text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  return [headers.map(csvCell).join(","), ...rows.map((row) => headers.map((h) => csvCell(row[h])).join(","))].join("\r\n");
}

function money(cents: number, currency: string): string {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

function sendCsv(response: import("express").Response, name: string, rows: Array<Record<string, unknown>>) {
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  response.send(toCsv(rows));
}

async function restoreStock(
  transaction: Tx,
  order: { id: string; paymentStatus: string; items: Array<{ variantId: string | null; quantity: number }> },
  actorId: string,
  note: string,
  restock: boolean,
) {
  const paid = order.paymentStatus !== "PENDING" && order.paymentStatus !== "FAILED";
  for (const item of order.items) {
    if (!item.variantId) continue;
    const variant = await transaction.productVariant.findUnique({ where: { id: item.variantId } });
    if (!variant) continue;
    queueShopifySync(variant.productId);
    if (paid) {
      if (!restock) continue;
      await transaction.productVariant.update({
        where: { id: variant.id },
        data: { stockQuantity: { increment: item.quantity } },
      });
      await transaction.inventoryMovement.create({
        data: { variantId: variant.id, actorId, type: "REFUND", quantity: item.quantity, note, orderId: order.id },
      });
    } else {
      const release = Math.min(variant.reservedQuantity, item.quantity);
      if (!release) continue;
      await transaction.productVariant.update({
        where: { id: variant.id },
        data: { reservedQuantity: { decrement: release } },
      });
      await transaction.inventoryMovement.create({
        data: { variantId: variant.id, actorId, type: "RESERVATION_RELEASE", quantity: release, note, orderId: order.id },
      });
    }
  }
}

router.get("/orders/:id", async (request, response) => {
  const order = await prisma.order.findFirst({
    where: { OR: [{ id: String(request.params.id) }, { orderNumber: String(request.params.id) }] },
    include: {
      items: true,
      payment: { include: { transactions: { orderBy: { createdAt: "desc" } } } },
      events: { orderBy: { createdAt: "asc" } },
      refunds: { orderBy: { createdAt: "desc" } },
      user: { select: { id: true, fullName: true, email: true, phone: true } },
    },
  });
  if (!order) {
    response.status(404).json({ error: "Order not found." });
    return;
  }
  response.json({ order });
});

// No provider verification is configured. Do not treat an owner-entered reference as proof.
router.post("/orders/:id/confirm-payment", requireOwner, (_request, response) => {
  response.status(503).json({ error: "Payment confirmation is unavailable until an approved provider can verify the transaction." });
});

router.post("/orders/:id/refund", requireOwner, (_request, response) => {
  response.status(503).json({ error: "Refunds are unavailable until an approved provider can verify them." });
});

router.post("/orders/:id/cancel", async (request, response) => {
  const parsed = z.object({ reason: z.string().trim().min(3).max(500) }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Give a reason for cancelling this order." });
    return;
  }
  const result = await prisma.$transaction(async (transaction) => {
    const order = await transaction.order.findUnique({ where: { id: String(request.params.id) }, include: { items: true } });
    if (!order) return { kind: "missing" as const };
    if (!["PAYMENT_PENDING", "PAYMENT_CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH"].includes(order.status)) {
      return { kind: "state" as const };
    }
    // A paid order must be refunded, not just cancelled, so money is never left unaccounted for.
    if ((PAID_STATUSES as readonly string[]).includes(order.paymentStatus)) return { kind: "paid" as const };
    await restoreStock(transaction, order, request.user!.id, `Cancelled: ${parsed.data.reason}`, false);
    const updated = await transaction.order.update({
      where: { id: order.id },
      data: { status: "CANCELLED", reservationExpiresAt: null },
    });
    await transaction.orderEvent.create({
      data: { orderId: order.id, actorId: request.user!.id, status: "CANCELLED", note: parsed.data.reason },
    });
    await transaction.auditLog.create({
      data: { actorId: request.user!.id, action: "ORDER_CANCELLED", entityType: "Order", entityId: order.id, changes: { reason: parsed.data.reason } },
    });
    return { kind: "ok" as const, order: updated };
  });
  if (result.kind === "missing") {
    response.status(404).json({ error: "Order not found." });
    return;
  }
  if (result.kind === "state") {
    response.status(409).json({ error: "This order can no longer be cancelled." });
    return;
  }
  if (result.kind === "paid") {
    response.status(409).json({ error: "This order is paid. Refund it instead of cancelling." });
    return;
  }
  response.json({ order: result.order });
});

router.patch("/orders/:id/tracking", async (request, response) => {
  const parsed = z.object({
    trackingNumber: z.string().trim().min(1).max(120),
    carrier: z.string().trim().max(120).optional(),
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a tracking number." });
    return;
  }
  const order = await prisma.order.findUnique({ where: { id: String(request.params.id) }, select: { id: true, status: true } });
  if (!order) {
    response.status(404).json({ error: "Order not found." });
    return;
  }
  const updated = await prisma.order.update({ where: { id: order.id }, data: { trackingNumber: parsed.data.trackingNumber } });
  await prisma.orderEvent.create({
    data: { orderId: order.id, actorId: request.user!.id, status: order.status, note: `Tracking added${parsed.data.carrier ? ` (${parsed.data.carrier})` : ""}: ${parsed.data.trackingNumber}` },
  });
  response.json({ order: updated });
});

async function printableOrder(id: string) {
  return prisma.order.findFirst({
    where: { OR: [{ id }, { orderNumber: id }] },
    include: { items: true, payment: true, refunds: true },
  });
}

const printStyles = `body{font:14px/1.5 system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 16px;color:#111}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #ddd}td.n,th.n{text-align:right}h1{margin:0}@media print{button{display:none}}`;

router.get("/orders/:id/invoice", async (request, response) => {
  const order = await printableOrder(String(request.params.id));
  if (!order) {
    response.status(404).send("Order not found.");
    return;
  }
  const address = order.shippingAddress as Record<string, unknown>;
  const rows = order.items
    .map((item) => `<tr><td>${escapeHtml(item.productName)}${item.variantLabel ? ` — ${escapeHtml(item.variantLabel)}` : ""}</td><td class="n">${item.quantity}</td><td class="n">${money(item.unitPriceCents, order.currency)}</td><td class="n">${money(item.lineTotalCents, order.currency)}</td></tr>`)
    .join("");
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
  response.send(`<!doctype html><meta charset="utf-8"><title>Invoice ${escapeHtml(order.orderNumber)}</title><style>${printStyles}</style>
<h1>Invoice ${escapeHtml(order.orderNumber)}</h1><p>Radiant Hope Store · ${order.createdAt.toISOString().slice(0, 10)}</p>
<p><strong>${escapeHtml(order.customerName)}</strong><br>${escapeHtml(order.customerEmail)}<br>${escapeHtml(Object.values(address).join(", "))}</p>
<table><tr><th>Item</th><th class="n">Qty</th><th class="n">Price</th><th class="n">Total</th></tr>${rows}</table>
<p class="n">Subtotal: ${money(order.subtotalCents, order.currency)}<br>Delivery: ${money(order.shippingCents, order.currency)}<br>Discounts: −${money(order.discountCents, order.currency)}<br>Tax: ${money(order.taxCents, order.currency)}<br><strong>Total: ${money(order.totalCents, order.currency)}</strong></p>
<p>Payment: ${escapeHtml(order.paymentStatus.replaceAll("_", " ").toLowerCase())}${order.payment?.providerReference ? ` · ref ${escapeHtml(order.payment.providerReference)}` : ""}</p><button onclick="print()">Print</button>`);
});

router.get("/orders/:id/packing-slip", async (request, response) => {
  const order = await printableOrder(String(request.params.id));
  if (!order) {
    response.status(404).send("Order not found.");
    return;
  }
  const address = order.shippingAddress as Record<string, unknown>;
  const rows = order.items
    .map((item) => `<tr><td>${escapeHtml(item.productSku ?? "")}</td><td>${escapeHtml(item.productName)}${item.variantLabel ? ` — ${escapeHtml(item.variantLabel)}` : ""}</td><td class="n">${item.quantity}</td></tr>`)
    .join("");
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
  response.send(`<!doctype html><meta charset="utf-8"><title>Packing slip ${escapeHtml(order.orderNumber)}</title><style>${printStyles}</style>
<h1>Packing slip ${escapeHtml(order.orderNumber)}</h1>
<p><strong>Ship to:</strong> ${escapeHtml(order.customerName)}<br>${escapeHtml(Object.values(address).join(", "))}<br>${escapeHtml(order.customerPhone ?? "")}</p>
${order.deliveryInstructions ? `<p><strong>Delivery notes:</strong> ${escapeHtml(order.deliveryInstructions)}</p>` : ""}
<table><tr><th>SKU</th><th>Item</th><th class="n">Qty</th></tr>${rows}</table><button onclick="print()">Print</button>`);
});

router.get("/exports/orders.csv", async (request, response) => {
  const from = z.coerce.date().safeParse(request.query.from);
  const to = z.coerce.date().safeParse(request.query.to);
  const orders = await prisma.order.findMany({
    where: from.success || to.success
      ? { createdAt: { ...(from.success ? { gte: from.data } : {}), ...(to.success ? { lte: to.data } : {}) } }
      : {},
    include: { items: true, refunds: true },
    orderBy: { createdAt: "desc" },
    take: 10000,
  });
  sendCsv(response, "orders.csv", orders.map((order) => ({
    order_number: order.orderNumber,
    date: order.createdAt.toISOString(),
    customer: order.customerName,
    email: order.customerEmail,
    items: order.items.map((item) => `${item.quantity} x ${item.productName}`).join("; "),
    currency: order.currency,
    subtotal: (order.subtotalCents / 100).toFixed(2),
    delivery: (order.shippingCents / 100).toFixed(2),
    discount: (order.discountCents / 100).toFixed(2),
    tax: (order.taxCents / 100).toFixed(2),
    total: (order.totalCents / 100).toFixed(2),
    refunded: (order.refunds.reduce((sum, refund) => sum + refund.amountCents, 0) / 100).toFixed(2),
    payment_status: order.paymentStatus,
    fulfillment_status: order.status,
    tracking: order.trackingNumber ?? "",
  })));
});

router.get("/customers/:id", async (request, response) => {
  const customer = await prisma.user.findFirst({
    where: { id: String(request.params.id), role: "CUSTOMER" },
    select: {
      id: true, fullName: true, email: true, phone: true, createdAt: true, disabledAt: true, emailVerifiedAt: true,
      addresses: true,
      reviews: { include: { product: { select: { name: true, slug: true } } }, orderBy: { createdAt: "desc" } },
      notifications: { orderBy: { createdAt: "desc" }, take: 50 },
      orders: { include: { items: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!customer) {
    response.status(404).json({ error: "Customer not found." });
    return;
  }
  const paid = customer.orders.filter((order) => (PAID_STATUSES as readonly string[]).includes(order.paymentStatus));
  const totals: Record<string, number> = {};
  for (const order of paid) totals[order.currency] = (totals[order.currency] ?? 0) + order.totalCents;
  const { disabledAt, notifications, ...rest } = customer;
  response.json({
    customer: {
      ...rest,
      status: disabledAt ? "SUSPENDED" : paid.length ? "ACTIVE" : "PROSPECT",
      totalSpentByCurrency: totals,
      lastPurchaseAt: paid[0]?.createdAt ?? null,
      purchaseHistory: paid.flatMap((order) =>
        order.items.map((item) => ({
          orderNumber: order.orderNumber,
          date: order.createdAt,
          productName: item.productName,
          variantLabel: item.variantLabel,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          currency: order.currency,
        })),
      ),
      communications: notifications,
    },
  });
});

router.patch("/customers/:id/status", requireOwner, async (request, response) => {
  const parsed = z.object({ suspended: z.boolean() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Choose whether to suspend this customer." });
    return;
  }
  const result = await prisma.user.updateMany({
    where: { id: String(request.params.id), role: "CUSTOMER" },
    data: { disabledAt: parsed.data.suspended ? new Date() : null },
  });
  if (!result.count) {
    response.status(404).json({ error: "Customer not found." });
    return;
  }
  if (parsed.data.suspended) await prisma.session.deleteMany({ where: { userId: String(request.params.id) } });
  await prisma.auditLog.create({
    data: { actorId: request.user!.id, action: parsed.data.suspended ? "CUSTOMER_SUSPENDED" : "CUSTOMER_REINSTATED", entityType: "User", entityId: String(request.params.id) },
  });
  response.status(204).end();
});

router.post("/products/:id/variants", async (request, response) => {
  const parsed = z.object({
    label: z.string().trim().min(1).max(120),
    sku: z.string().trim().max(64).optional(),
    options: z.record(z.string(), z.string().trim().max(100)).default({}),
    priceCents: z.number().int().positive().optional(),
    stockQuantity: z.number().int().min(0).max(100000).default(0),
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Check the variation details." });
    return;
  }
  const product = await prisma.product.findUnique({ where: { id: String(request.params.id) }, select: { id: true } });
  if (!product) {
    response.status(404).json({ error: "Product not found." });
    return;
  }
  try {
    const variant = await prisma.$transaction(async (transaction) => {
      const last = await transaction.productVariant.aggregate({ where: { productId: product.id }, _max: { position: true } });
      const created = await transaction.productVariant.create({
        data: { ...parsed.data, sku: parsed.data.sku || null, productId: product.id, position: (last._max.position ?? -1) + 1 },
      });
      if (created.stockQuantity > 0) {
        await transaction.inventoryMovement.create({
          data: { variantId: created.id, actorId: request.user!.id, type: "RESTOCK", quantity: created.stockQuantity, note: "Opening stock" },
        });
      }
      await transaction.auditLog.create({
        data: { actorId: request.user!.id, action: "VARIANT_ADDED", entityType: "Product", entityId: product.id, changes: { variantId: created.id, label: created.label } },
      });
      return created;
    });
    queueShopifySync(variant.productId);
    response.status(201).json({ variant });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      response.status(409).json({ error: "That SKU or option already exists." });
      return;
    }
    throw error;
  }
});

router.get("/products/:id/history", async (request, response) => {
  const history = await prisma.auditLog.findMany({
    where: { entityType: "Product", entityId: String(request.params.id) },
    include: { actor: { select: { fullName: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  response.json({ history });
});

router.get("/inventory/movements", async (request, response) => {
  const variantId = z.string().uuid().safeParse(request.query.variantId);
  const movements = await prisma.inventoryMovement.findMany({
    where: variantId.success ? { variantId: variantId.data } : {},
    include: {
      variant: { select: { label: true, sku: true, product: { select: { name: true } } } },
      actor: { select: { fullName: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  response.json({ movements });
});

router.get("/inventory/alerts", async (_request, response) => {
  const variants = await prisma.productVariant.findMany({
    where: { product: { status: "PUBLISHED" } },
    include: { product: { select: { id: true, name: true, lowStockThreshold: true } } },
  });
  const alerts = variants
    .map((variant) => ({ variant, available: variant.stockQuantity - variant.reservedQuantity }))
    .filter(({ variant, available }) => available <= variant.product.lowStockThreshold)
    .map(({ variant, available }) => ({
      variantId: variant.id,
      productId: variant.product.id,
      productName: variant.product.name,
      label: variant.label,
      sku: variant.sku,
      available: Math.max(0, available),
      threshold: variant.product.lowStockThreshold,
      level: available <= 0 ? "OUT_OF_STOCK" : "LOW_STOCK",
    }))
    .sort((a, b) => a.available - b.available);
  response.json({ alerts });
});

router.get("/announcements", async (_request, response) => {
  response.json({ announcements: await prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 50 }) });
});

router.post("/announcements", requireOwner, async (request, response) => {
  const parsed = z.object({
    text: z.string().trim().min(3).max(200),
    href: z.string().trim().max(500).refine((v) => v.startsWith("/") || /^https:\/\//.test(v)).optional(),
    active: z.boolean().default(true),
    startsAt: z.coerce.date().optional(),
    expiresAt: z.coerce.date().optional(),
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Check the announcement text and link." });
    return;
  }
  const announcement = await prisma.announcement.create({ data: parsed.data });
  response.status(201).json({ announcement });
});

router.patch("/announcements/:id", requireOwner, async (request, response) => {
  const parsed = z.object({ active: z.boolean() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Choose whether the announcement is active." });
    return;
  }
  const result = await prisma.announcement.updateMany({ where: { id: String(request.params.id) }, data: { active: parsed.data.active } });
  if (!result.count) {
    response.status(404).json({ error: "Announcement not found." });
    return;
  }
  response.status(204).end();
});

type PeriodRow = { period: string; currency: string; orders: number; gross: number; discounts: number; taxes: number; refunds: number };

function periodKey(date: Date, unit: "day" | "week" | "month" | "year"): string {
  const iso = date.toISOString();
  if (unit === "day") return iso.slice(0, 10);
  if (unit === "month") return iso.slice(0, 7);
  if (unit === "year") return iso.slice(0, 4);
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return `week of ${start.toISOString().slice(0, 10)}`;
}

async function buildFinance(from: Date, to: Date) {
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: from, lte: to } },
    include: { items: { include: { product: { select: { category: { select: { name: true } } } } } }, refunds: true, payment: true },
    orderBy: { createdAt: "asc" },
  });
  const payouts = await prisma.payout.findMany({ where: { createdAt: { gte: from, lte: to } }, orderBy: { createdAt: "asc" } });

  const overview: Record<string, Record<string, number>> = {};
  const bucket = (currency: string) =>
    (overview[currency] ??= {
      grossSales: 0, completedSales: 0, pendingOrders: 0, pendingAmount: 0, cancelledOrders: 0, refundedOrders: 0,
      refundedAmount: 0, discounts: 0, taxes: 0, processingFees: 0, netProceeds: 0, payoutsReceived: 0, payoutsOutstanding: 0,
    });
  for (const order of orders) {
    const b = bucket(order.currency);
    if (order.status === "CANCELLED") b.cancelledOrders += 1;
    if (order.paymentStatus === "PENDING" && order.status !== "CANCELLED") {
      b.pendingOrders += 1;
      b.pendingAmount += order.totalCents;
    }
    if (!(PAID_STATUSES as readonly string[]).includes(order.paymentStatus)) continue;
    b.grossSales += order.totalCents;
    b.discounts += order.discountCents;
    b.taxes += order.taxCents;
    b.processingFees += order.payment?.processingFeeCents ?? order.estimatedFeesCents ?? 0;
    if (order.status === "DELIVERED") b.completedSales += order.totalCents;
    if (order.refunds.length) b.refundedOrders += 1;
    b.refundedAmount += order.refunds.reduce((sum, refund) => sum + refund.amountCents, 0);
  }
  for (const b of Object.values(overview)) {
    b.netProceeds = b.grossSales - b.refundedAmount - b.processingFees - b.taxes;
  }
  for (const payout of payouts) {
    const b = bucket(payout.currency);
    if (!payout.estimated && payout.status === "RECEIVED") b.payoutsReceived += payout.amountCents;
    else b.payoutsOutstanding += payout.amountCents;
  }

  const series = (unit: "day" | "week" | "month" | "year"): PeriodRow[] => {
    const map = new Map<string, PeriodRow>();
    for (const order of orders) {
      if (!(PAID_STATUSES as readonly string[]).includes(order.paymentStatus)) continue;
      const period = periodKey(order.createdAt, unit);
      const key = `${period}|${order.currency}`;
      const row = map.get(key) ?? { period, currency: order.currency, orders: 0, gross: 0, discounts: 0, taxes: 0, refunds: 0 };
      row.orders += 1;
      row.gross += order.totalCents;
      row.discounts += order.discountCents;
      row.taxes += order.taxCents;
      row.refunds += order.refunds.reduce((sum, refund) => sum + refund.amountCents, 0);
      map.set(key, row);
    }
    return [...map.values()];
  };

  const products = new Map<string, { product: string; currency: string; units: number; revenue: number }>();
  const categories = new Map<string, { category: string; currency: string; units: number; revenue: number }>();
  for (const order of orders) {
    if (!(PAID_STATUSES as readonly string[]).includes(order.paymentStatus)) continue;
    for (const item of order.items) {
      const pKey = `${item.productName}|${order.currency}`;
      const p = products.get(pKey) ?? { product: item.productName, currency: order.currency, units: 0, revenue: 0 };
      p.units += item.quantity;
      p.revenue += item.lineTotalCents;
      products.set(pKey, p);
      const name = item.product?.category.name ?? "Uncategorised";
      const cKey = `${name}|${order.currency}`;
      const c = categories.get(cKey) ?? { category: name, currency: order.currency, units: 0, revenue: 0 };
      c.units += item.quantity;
      c.revenue += item.lineTotalCents;
      categories.set(cKey, c);
    }
  }

  return {
    overview,
    reports: {
      daily: series("day"),
      weekly: series("week"),
      monthly: series("month"),
      annual: series("year"),
      products: [...products.values()].sort((a, b) => b.revenue - a.revenue),
      categories: [...categories.values()].sort((a, b) => b.revenue - a.revenue),
      payouts: payouts.map((payout) => ({
        date: payout.createdAt.toISOString().slice(0, 10),
        provider: payout.provider,
        reference: payout.providerReference ?? "",
        currency: payout.currency,
        amount: payout.amountCents,
        status: payout.status,
        estimated: payout.estimated,
        received_at: payout.receivedAt?.toISOString() ?? "",
        note: payout.reconciliationNote ?? "",
      })),
      orders: orders.map((order) => ({
        order_number: order.orderNumber,
        date: order.createdAt.toISOString(),
        currency: order.currency,
        total: order.totalCents,
        payment_status: order.paymentStatus,
        status: order.status,
      })),
    },
  };
}

const rangeSchema = z.object({
  from: z.coerce.date().default(() => new Date(Date.now() - 30 * 86_400_000)),
  to: z.coerce.date().default(() => new Date()),
});

router.get("/finance", requireOwner, async (request, response) => {
  const range = rangeSchema.safeParse(request.query);
  if (!range.success) {
    response.status(400).json({ error: "Check the report dates." });
    return;
  }
  const finance = await buildFinance(range.data.from, range.data.to);
  response.json({ from: range.data.from, to: range.data.to, ...finance });
});

router.get("/exports/finance.csv", requireOwner, async (request, response) => {
  const range = rangeSchema.safeParse(request.query);
  const report = z.enum(["daily", "weekly", "monthly", "annual", "products", "categories", "orders", "payouts"]).safeParse(request.query.report);
  if (!range.success || !report.success) {
    response.status(400).json({ error: "Choose a report and a valid date range." });
    return;
  }
  const finance = await buildFinance(range.data.from, range.data.to);
  const rows = finance.reports[report.data] as Array<Record<string, unknown>>;
  sendCsv(response, `${report.data}-report.csv`, rows.map((row) =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [
      key,
      typeof value === "number" && !["orders", "units"].includes(key) ? (value / 100).toFixed(2) : value,
    ])),
  ));
});

// A print-ready page; the browser's "Save as PDF" produces the PDF without a PDF dependency.
router.get("/exports/finance.pdf", requireOwner, async (request, response) => {
  const range = rangeSchema.safeParse(request.query);
  if (!range.success) {
    response.status(400).json({ error: "Check the report dates." });
    return;
  }
  const finance = await buildFinance(range.data.from, range.data.to);
  const sections = Object.entries(finance.overview)
    .map(([currency, b]) => `<h2>${escapeHtml(currency)}</h2><table>${Object.entries(b).map(([k, v]) => `<tr><td>${escapeHtml(k.replace(/([A-Z])/g, " $1").toLowerCase())}</td><td class="n">${/Orders$/.test(k) ? v : money(v, currency)}</td></tr>`).join("")}</table>`)
    .join("");
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'");
  response.send(`<!doctype html><meta charset="utf-8"><title>Financial report</title><style>${printStyles}</style><h1>Financial report</h1><p>${range.data.from.toISOString().slice(0, 10)} to ${range.data.to.toISOString().slice(0, 10)}</p>${sections || "<p>No orders in this period.</p>"}<button onclick="print()">Save as PDF</button>`);
});

export default router;
