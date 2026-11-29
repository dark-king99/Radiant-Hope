import { Router } from "express";
import { z } from "zod";
import { hashPassword, requireOwner, requireSeller } from "../auth.js";
import { prisma } from "../db.js";
import { queueShopifySync } from "../shopifyAdmin.js";
import merchandising from "./merchandising.js";
import sellerShopify from "./sellerShopify.js";
import { mediaUploadRouter } from "../media.js";
import sellerOps from "./sellerOps.js";

const router = Router();
router.use(requireSeller);

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

const imageSchema = z.object({
  url: z.string().trim().min(1).max(2048).refine(
    (value) => value.startsWith("/") || /^https:\/\//i.test(value),
    "Use a local path or secure https image URL.",
  ),
  alt: z.string().trim().min(2).max(240),
});

const variantSchema = z.object({
  label: z.string().trim().min(1).max(120),
  sku: z.string().trim().max(64).optional(),
  options: z.record(z.string(), z.string().trim().max(100)),
  priceCents: z.number().int().positive().optional(),
  stockQuantity: z.number().int().min(0).max(100000),
});

// Category detail fields shown on the product page (size guide, material, ingredients,
// allergens, dimensions, usage...). Plain text only.
const specificationsSchema = z.record(z.string().trim().min(1).max(60), z.string().trim().max(1000)).refine(
  (value) => Object.keys(value).length <= 30,
  "Use at most 30 product details.",
);

const createProductSchema = z.object({
  name: z.string().trim().min(2).max(180),
  sku: z.string().trim().max(64).optional(),
  categoryId: z.string().uuid(),
  description: z.string().trim().min(1).max(10000),
  brand: z.string().trim().max(120).optional(),
  priceCents: z.number().int().positive(),
  compareAtCents: z.number().int().positive().optional(),
  costCents: z.number().int().min(0).optional(),
  currency: z.string().trim().regex(/^[A-Z]{3}$/),
  lowStockThreshold: z.number().int().min(0).max(10000).default(5),
  featured: z.boolean().default(false),
  pinnedNewArrival: z.boolean().default(false),
  status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  images: z.array(imageSchema).max(12).default([]),
  specifications: specificationsSchema.optional(),
  variants: z.array(variantSchema).min(1).max(100),
});

// Defaults must not apply to edits: an omitted field means "leave unchanged".
const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(180),
  sku: z.string().trim().max(64),
  categoryId: z.string().uuid(),
  description: z.string().trim().min(1).max(10000),
  brand: z.string().trim().max(120),
  priceCents: z.number().int().positive(),
  compareAtCents: z.number().int().positive(),
  costCents: z.number().int().min(0),
  currency: z.string().trim().regex(/^[A-Z]{3}$/),
  lowStockThreshold: z.number().int().min(0).max(10000),
  featured: z.boolean(),
  pinnedNewArrival: z.boolean(),
  status: z.enum(["DRAFT", "PUBLISHED"]),
  tags: z.array(z.string().trim().min(1).max(40)).max(30),
  images: z.array(imageSchema).max(12),
  specifications: specificationsSchema,
}).partial();

router.get("/overview", async (request, response) => {
  const [
    totalProducts,
    activeProducts,
    outOfStockProducts,
    totalOrders,
    pendingOrders,
    totalCustomers,
    confirmedSales,
    pendingAmount,
    receivedPayouts,
    successfulPayments,
  ] = await Promise.all([
    prisma.product.count({ where: { status: { not: "ARCHIVED" } } }),
    prisma.product.count({ where: { status: "PUBLISHED" } }),
    prisma.product.count({
      where: {
        status: "PUBLISHED",
        variants: {
          every: {
            stockQuantity: { lte: prisma.productVariant.fields.reservedQuantity },
          },
        },
      },
    }),
    prisma.order.count(),
    prisma.order.count({ where: { paymentStatus: "PENDING" } }),
    prisma.user.count({ where: { role: "CUSTOMER" } }),
    prisma.order.aggregate({
      where: { paymentStatus: "SUCCEEDED" },
      _sum: { totalCents: true },
    }),
    prisma.order.aggregate({
      where: { paymentStatus: "PENDING" },
      _sum: { totalCents: true },
    }),
    prisma.payout.aggregate({
      where: { estimated: false, receivedAt: { not: null }, status: "RECEIVED" },
      _sum: { amountCents: true },
    }),
    prisma.payment.aggregate({
      where: { status: "SUCCEEDED" },
      _sum: { processingFeeCents: true, taxCents: true },
      _count: { _all: true },
    }),
  ]);

  const grossSalesCents = confirmedSales._sum.totalCents ?? 0;
  const estimatedFeesCents = successfulPayments._sum.processingFeeCents;
  const estimatedTaxesCents = successfulPayments._sum.taxCents;
  const estimatesAvailable =
    successfulPayments._count._all > 0 &&
    estimatedFeesCents !== null &&
    estimatedTaxesCents !== null;

  response.json({
    counts: {
      totalProducts,
      activeProducts,
      outOfStockProducts,
      totalOrders,
      pendingOrders,
      totalCustomers,
    },
    finance: request.user!.role !== "SELLER" ? null : {
      pendingPaymentCents: pendingAmount._sum.totalCents ?? 0,
      confirmedGrossSalesCents: grossSalesCents,
      estimatedProcessingFeesCents: estimatesAvailable ? estimatedFeesCents : null,
      estimatedTaxesCents: estimatesAvailable ? estimatedTaxesCents : null,
      estimatedNetProceedsCents: estimatesAvailable
        ? grossSalesCents - estimatedFeesCents - estimatedTaxesCents
        : null,
      actualReceivedProceedsCents: receivedPayouts._sum.amountCents ?? 0,
      currency: null,
    },
    estimatesConfigured: estimatesAvailable,
  });
});

router.get("/products", async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 25));
  const status = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).safeParse(request.query.status);
  const paymentStatus = z.enum(["PENDING", "AUTHORIZED", "SUCCEEDED", "FAILED", "REFUNDED", "PARTIALLY_REFUNDED"]).safeParse(request.query.paymentStatus);
  const from = z.coerce.date().safeParse(request.query.from);
  const to = z.coerce.date().safeParse(request.query.to);
  const where = {
    ...(status.success ? { status: status.data } : {}),
    ...(paymentStatus.success ? { paymentStatus: paymentStatus.data } : {}),
    ...(from.success || to.success
      ? { createdAt: { ...(from.success ? { gte: from.data } : {}), ...(to.success ? { lte: to.data } : {}) } }
      : {}),
    ...(typeof request.query.search === "string" && request.query.search.trim()
      ? {
          OR: [
            { name: { contains: request.query.search.trim(), mode: "insensitive" as const } },
            { sku: { contains: request.query.search.trim(), mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        category: { select: { name: true, slug: true } },
        images: { orderBy: { sortOrder: "asc" }, select: { url: true, alt: true } },
        variants: { select: { id: true, sku: true, label: true, stockQuantity: true, reservedQuantity: true } },
      },
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.product.count({ where }),
  ]);
  response.json({ products, page, pageSize, total, pageCount: Math.ceil(total / pageSize) });
});

router.post("/products", async (request, response) => {
  const parsed = createProductSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Check the product details and required options.", fields: parsed.error.flatten().fieldErrors });
    return;
  }
  const input = parsed.data;
  const category = await prisma.category.findFirst({
    where: { id: input.categoryId, active: true },
    select: { id: true },
  });
  if (!category) {
    response.status(400).json({ error: "Choose an active category." });
    return;
  }
  if (input.status === "PUBLISHED" && input.images.length === 0) {
    response.status(400).json({ error: "Add at least one product image before publishing." });
    return;
  }

  try {
    const product = await prisma.$transaction(async (transaction) => {
      const created = await transaction.product.create({
        data: {
          name: input.name,
          slug: slugify(input.name),
          sku: input.sku || null,
          categoryId: input.categoryId,
          description: input.description,
          brand: input.brand,
          priceCents: input.priceCents,
          compareAtCents: input.compareAtCents,
          costCents: input.costCents,
          currency: input.currency,
          lowStockThreshold: input.lowStockThreshold,
          featured: input.featured,
          pinnedNewArrival: input.pinnedNewArrival,
          status: input.status,
          publishedAt: input.status === "PUBLISHED" ? new Date() : null,
          tags: input.tags.map((tag) => tag.toLowerCase()),
          ...(input.specifications ? { specifications: input.specifications } : {}),
        },
      });
      if (input.images.length) {
        await transaction.productImage.createMany({
          data: input.images.map((image, sortOrder) => ({
            ...image,
            productId: created.id,
            sortOrder,
          })),
        });
      }
      await transaction.productVariant.createMany({
        data: input.variants.map((variant, position) => ({
          productId: created.id,
          position,
          label: variant.label,
          sku: variant.sku || null,
          options: variant.options,
          priceCents: variant.priceCents,
          stockQuantity: variant.stockQuantity,
        })),
      });
      const product = await transaction.product.findUniqueOrThrow({
        where: { id: created.id },
        include: { images: true, variants: true, category: true },
      });

      const initialStockEvents = product.variants
        .filter((variant) => variant.stockQuantity > 0)
        .map((variant) => ({
          variantId: variant.id,
          actorId: request.user!.id,
          type: "RESTOCK" as const,
          quantity: variant.stockQuantity,
          note: "Opening inventory",
        }));
      if (initialStockEvents.length) {
        await transaction.inventoryMovement.createMany({ data: initialStockEvents });
      }

      await transaction.auditLog.create({
        data: {
          actorId: request.user!.id,
          action: "PRODUCT_CREATED",
          entityType: "Product",
          entityId: created.id,
          changes: { status: input.status },
        },
      });
      return product;
    });
    queueShopifySync(product.id);
    response.status(201).json({ product });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      response.status(409).json({ error: "A product with that name or SKU already exists." });
      return;
    }
    throw error;
  }
});

router.patch("/products/:id", async (request, response) => {
  const parsed = updateProductSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Check the product details.", fields: parsed.error.flatten().fieldErrors });
    return;
  }

  const existing = await prisma.product.findUnique({
    where: { id: request.params.id },
    include: { images: true, variants: true },
  });
  if (!existing) {
    response.status(404).json({ error: "Product not found." });
    return;
  }

  const input = parsed.data;
  const nextStatus = input.status ?? existing.status;
  const nextImages = input.images ?? existing.images;
  if (nextStatus === "PUBLISHED" && (!nextImages.length || !existing.variants.length)) {
    response.status(400).json({ error: "A published product needs at least one image and one product option." });
    return;
  }
  if (input.categoryId) {
    const category = await prisma.category.findFirst({
      where: { id: input.categoryId, active: true },
      select: { id: true },
    });
    if (!category) {
      response.status(400).json({ error: "Choose an active category." });
      return;
    }
  }

  try {
    const product = await prisma.$transaction(async (transaction) => {
      if (input.images) {
        await transaction.productImage.deleteMany({ where: { productId: existing.id } });
      }
      const updated = await transaction.product.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined
            ? { name: input.name, slug: slugify(input.name) }
            : {}),
          ...(input.sku !== undefined ? { sku: input.sku || null } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.brand !== undefined ? { brand: input.brand } : {}),
          ...(input.priceCents !== undefined ? { priceCents: input.priceCents } : {}),
          ...(input.compareAtCents !== undefined ? { compareAtCents: input.compareAtCents } : {}),
          ...(input.costCents !== undefined ? { costCents: input.costCents } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.lowStockThreshold !== undefined ? { lowStockThreshold: input.lowStockThreshold } : {}),
          ...(input.featured !== undefined ? { featured: input.featured } : {}),
          ...(input.pinnedNewArrival !== undefined ? { pinnedNewArrival: input.pinnedNewArrival } : {}),
          ...(input.status !== undefined
            ? {
                status: input.status,
                publishedAt:
                  input.status === "PUBLISHED"
                    ? existing.publishedAt ?? new Date()
                    : null,
              }
            : {}),
          ...(input.tags !== undefined ? { tags: input.tags.map((tag) => tag.toLowerCase()) } : {}),
          ...(input.specifications !== undefined ? { specifications: input.specifications } : {}),
          ...(input.images
            ? { images: { create: input.images.map((image, sortOrder) => ({ ...image, sortOrder })) } }
            : {}),
        },
        include: { images: true, variants: true, category: true },
      });
      await transaction.auditLog.create({
        data: {
          actorId: request.user!.id,
          action: "PRODUCT_UPDATED",
          entityType: "Product",
          entityId: existing.id,
          changes: {
            fields: Object.keys(input),
            before: {
              priceCents: existing.priceCents,
              compareAtCents: existing.compareAtCents,
              status: existing.status,
              description: existing.description,
              categoryId: existing.categoryId,
              imageCount: existing.images.length,
            },
            after: {
              priceCents: updated.priceCents,
              compareAtCents: updated.compareAtCents,
              status: updated.status,
              description: updated.description,
              categoryId: updated.categoryId,
              imageCount: updated.images.length,
            },
          },
        },
      });
      return updated;
    });
    queueShopifySync(product.id);
    response.json({ product });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      response.status(409).json({ error: "A product with that name or SKU already exists." });
      return;
    }
    throw error;
  }
});

router.post("/products/:id/archive", async (request, response) => {
  const product = await prisma.product.updateMany({
    where: { id: request.params.id, status: { not: "ARCHIVED" } },
    data: { status: "ARCHIVED" },
  });
  if (!product.count) {
    response.status(404).json({ error: "Product not found." });
    return;
  }
  await prisma.auditLog.create({
    data: {
      actorId: request.user!.id,
      action: "PRODUCT_ARCHIVED",
      entityType: "Product",
      entityId: request.params.id,
    },
  });
  queueShopifySync(request.params.id);
  response.status(204).end();
});

router.get("/categories", async (_request, response) => {
  const categories = await prisma.category.findMany({
    include: { _count: { select: { products: true, children: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  response.json({ categories });
});

const categorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  imageUrl: z.string().trim().max(2048).optional(),
  parentId: z.string().uuid().nullable().optional(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

router.post("/categories", async (request, response) => {
  const parsed = categorySchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a category name and valid details.", fields: parsed.error.flatten().fieldErrors });
    return;
  }
  // Subcategories are namespaced by their parent ("clothing-women", "footwear-women").
  const parent = parsed.data.parentId
    ? await prisma.category.findFirst({ where: { id: parsed.data.parentId, parentId: null }, select: { slug: true } })
    : null;
  if (parsed.data.parentId && !parent) {
    response.status(400).json({ error: "Choose a top-level category as the parent." });
    return;
  }
  try {
    const category = await prisma.category.create({
      data: { ...parsed.data, slug: parent ? `${parent.slug}-${slugify(parsed.data.name)}` : slugify(parsed.data.name) },
    });
    response.status(201).json({ category });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      response.status(409).json({ error: "A category with that name already exists." });
      return;
    }
    throw error;
  }
});

router.patch("/categories/:id", async (request, response) => {
  const parsed = categorySchema.partial().safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Check the category details.", fields: parsed.error.flatten().fieldErrors });
    return;
  }
  try {
    const current = await prisma.category.findUnique({ where: { id: request.params.id }, select: { parent: { select: { slug: true } } } });
    const category = await prisma.category.update({
      where: { id: request.params.id },
      data: {
        ...parsed.data,
        ...(parsed.data.name
          ? { slug: current?.parent ? `${current.parent.slug}-${slugify(parsed.data.name)}` : slugify(parsed.data.name) }
          : {}),
      },
    });
    response.json({ category });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      response.status(409).json({ error: "A category with that name already exists." });
      return;
    }
    throw error;
  }
});

router.get("/inventory", async (request, response) => {
  const items = await prisma.productVariant.findMany({
    where: {
      product: { status: "PUBLISHED" },
      ...(typeof request.query.search === "string" && request.query.search.trim()
        ? {
            OR: [
              { label: { contains: request.query.search.trim(), mode: "insensitive" } },
              { sku: { contains: request.query.search.trim(), mode: "insensitive" } },
              { product: { name: { contains: request.query.search.trim(), mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    include: {
      product: {
        select: { id: true, name: true, slug: true, lowStockThreshold: true, images: { take: 1 } },
      },
    },
    orderBy: [{ product: { name: "asc" } }, { label: "asc" }],
    take: 250,
  });
  response.json({
    items: items.map((item) => ({
      ...item,
      availableQuantity: Math.max(0, item.stockQuantity - item.reservedQuantity),
      lowStock: item.stockQuantity - item.reservedQuantity <= item.product.lowStockThreshold,
    })),
  });
});

router.post("/inventory/:variantId/adjust", async (request, response) => {
  const parsed = z.object({
    quantity: z.number().int().min(-100000).max(100000).refine((quantity) => quantity !== 0),
    note: z.string().trim().min(3).max(500),
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a non-zero stock adjustment and a reason." });
    return;
  }

  const result = await prisma.$transaction(async (transaction) => {
    const variant = await transaction.productVariant.findUnique({
      where: { id: request.params.variantId },
    });
    if (!variant) return null;
    const nextQuantity = variant.stockQuantity + parsed.data.quantity;
    if (nextQuantity < variant.reservedQuantity) {
      return { insufficient: true as const };
    }
    const updated = await transaction.productVariant.update({
      where: { id: variant.id },
      data: { stockQuantity: nextQuantity },
    });
    await transaction.inventoryMovement.create({
      data: {
        variantId: variant.id,
        actorId: request.user!.id,
        type: parsed.data.quantity > 0 ? "RESTOCK" : "STOCK_ADJUSTMENT",
        quantity: parsed.data.quantity,
        note: parsed.data.note,
      },
    });
    await transaction.auditLog.create({
      data: {
        actorId: request.user!.id,
        action: "INVENTORY_ADJUSTED",
        entityType: "ProductVariant",
        entityId: variant.id,
        changes: { quantity: parsed.data.quantity, note: parsed.data.note },
      },
    });
    return { updated };
  });
  if (!result) {
    response.status(404).json({ error: "Product option not found." });
    return;
  }
  if ("insufficient" in result) {
    response.status(409).json({ error: "Stock cannot be reduced below quantities reserved for open orders." });
    return;
  }
  queueShopifySync(result.updated.productId);
  response.json({ variant: result.updated });
});

router.get("/orders", async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 25));
  const statuses = ["PAYMENT_PENDING", "PAYMENT_CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED", "REFUNDED"] as const;
  const status = z.enum(statuses).safeParse(request.query.status);
  const where = {
    ...(status.success ? { status: status.data } : {}),
    ...(typeof request.query.search === "string" && request.query.search.trim()
      ? {
          OR: [
            { orderNumber: { contains: request.query.search.trim(), mode: "insensitive" as const } },
            { customerEmail: { contains: request.query.search.trim(), mode: "insensitive" as const } },
            { customerName: { contains: request.query.search.trim(), mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: {
        items: { select: { productName: true, quantity: true, unitPriceCents: true } },
        payment: { select: { status: true, provider: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.order.count({ where }),
  ]);
  response.json({ orders, page, pageSize, total, pageCount: Math.ceil(total / pageSize) });
});

router.patch("/orders/:id/fulfillment", async (request, response) => {
  const parsed = z.object({
    status: z.enum(["PROCESSING", "READY_FOR_DISPATCH", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"]),
    trackingNumber: z.string().trim().max(120).optional(),
    note: z.string().trim().max(500).optional(),
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Choose a valid fulfillment status." });
    return;
  }

  const result = await prisma.$transaction(async (transaction) => {
    const order = await transaction.order.findUnique({ where: { id: request.params.id } });
    if (!order) return { kind: "missing" as const };
    if (order.paymentStatus !== "SUCCEEDED") {
      return { kind: "unpaid" as const };
    }
    const allowed: Record<string, string[]> = {
      PAYMENT_CONFIRMED: ["PROCESSING", "CANCELLED"],
      PROCESSING: ["READY_FOR_DISPATCH", "CANCELLED"],
      READY_FOR_DISPATCH: ["SHIPPED", "CANCELLED"],
      SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
      OUT_FOR_DELIVERY: ["DELIVERED"],
    };
    if (!allowed[order.status]?.includes(parsed.data.status)) {
      return { kind: "transition" as const };
    }

    const updated = await transaction.order.update({
      where: { id: order.id },
      data: {
        status: parsed.data.status,
        ...(parsed.data.trackingNumber !== undefined
          ? { trackingNumber: parsed.data.trackingNumber }
          : {}),
      },
    });
    await transaction.orderEvent.create({
      data: {
        orderId: order.id,
        actorId: request.user!.id,
        status: parsed.data.status,
        note: parsed.data.note,
      },
    });
    if (order.userId) {
      await transaction.notification.create({
        data: {
          userId: order.userId,
          title: `Order ${order.orderNumber} updated`,
          body: parsed.data.note || `Your order status is now ${parsed.data.status.replaceAll("_", " ").toLowerCase()}.`,
          href: `/account/orders/${encodeURIComponent(order.orderNumber)}`,
        },
      });
    }
    return { kind: "updated" as const, order: updated };
  });

  if (result.kind === "missing") {
    response.status(404).json({ error: "Order not found." });
    return;
  }
  if (result.kind === "unpaid") {
    response.status(409).json({ error: "A payment must be verified before an order can be fulfilled." });
    return;
  }
  if (result.kind === "transition") {
    response.status(409).json({ error: "That order status transition is not allowed." });
    return;
  }
  response.json({ order: result.order });
});

router.get("/customers", async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 25));
  const search = typeof request.query.search === "string" ? request.query.search.trim() : "";
  const where = {
    role: "CUSTOMER" as const,
    ...(search
      ? {
          OR: [
            { fullName: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [customers, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        createdAt: true,
        _count: { select: { orders: true } },
        orders: {
          where: { paymentStatus: "SUCCEEDED" },
          select: { totalCents: true, createdAt: true },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);
  response.json({
    customers: customers.map(({ orders, ...customer }) => ({
      ...customer,
      totalSpentCents: orders.reduce((sum, order) => sum + order.totalCents, 0),
      lastPurchaseAt: orders[0]?.createdAt ?? null,
    })),
    page,
    pageSize,
    total,
    pageCount: Math.ceil(total / pageSize),
  });
});

router.get("/reviews", async (request, response) => {
  const status = z.enum(["PENDING", "APPROVED", "REJECTED"]).safeParse(request.query.status);
  const rating = z.coerce.number().int().min(1).max(5).safeParse(request.query.rating);
  const productId = z.string().uuid().safeParse(request.query.productId);
  const where = {
    ...(status.success ? { status: status.data } : {}),
    ...(rating.success ? { rating: rating.data } : {}),
    ...(productId.success ? { productId: productId.data } : {}),
    ...(request.query.verified === "true" ? { verifiedPurchase: true } : {}),
  };
  const averages = await prisma.review.groupBy({
    by: ["productId"],
    where: { status: "APPROVED" },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const reviews = await prisma.review.findMany({
    where,
    include: {
      product: { select: { name: true, slug: true } },
      user: { select: { fullName: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  response.json({
    reviews,
    averages: averages.map((entry) => ({
      productId: entry.productId,
      averageRating: entry._avg.rating,
      count: entry._count._all,
    })),
  });
});

router.patch("/reviews/:id", async (request, response) => {
  const parsed = z.object({
    status: z.enum(["APPROVED", "REJECTED"]).optional(),
    sellerResponse: z.string().trim().max(2000).optional(),
  }).safeParse(request.body);
  if (!parsed.success || (!parsed.data.status && parsed.data.sellerResponse === undefined)) {
    response.status(400).json({ error: "Choose an approval decision." });
    return;
  }
  const found = await prisma.review.findUnique({ where: { id: request.params.id }, select: { id: true } });
  if (!found) {
    response.status(404).json({ error: "Review not found." });
    return;
  }
  const review = await prisma.review.update({
    where: { id: found.id },
    data: parsed.data,
  });
  await prisma.auditLog.create({
    data: { actorId: request.user!.id, action: "REVIEW_MODERATED", entityType: "Review", entityId: found.id, changes: parsed.data },
  });
  response.json({ review });
});

const promotionSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,32}$/).optional(),
  discountType: z.enum(["PERCENT", "FIXED"]),
  discountValue: z.number().int().positive().max(1_000_000),
  minimumSubtotalCents: z.number().int().min(0).optional(),
  usageLimit: z.number().int().positive().optional(),
  startsAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().optional(),
  active: z.boolean().default(false),
  productIds: z.array(z.string().uuid()).max(500).default([]),
  categoryIds: z.array(z.string().uuid()).max(100).default([]),
}).refine((value) => value.discountType !== "PERCENT" || value.discountValue <= 100, {
  message: "A percentage discount cannot exceed 100.",
  path: ["discountValue"],
}).refine((value) => !value.startsAt || !value.expiresAt || value.expiresAt > value.startsAt, {
  message: "The end date must be after the start date.",
  path: ["expiresAt"],
});

const teamMemberSchema = z.object({
  email: z.string().trim().email().max(254),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(12).max(128),
});

router.get("/team", requireOwner, async (_request, response) => {
  const members = await prisma.user.findMany({
    where: { role: { in: ["SELLER", "STAFF"] } },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: { id: true, email: true, fullName: true, role: true, disabledAt: true, createdAt: true },
  });
  response.json({ members });
});

router.post("/team", requireOwner, async (request, response) => {
  const parsed = teamMemberSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a name, a valid email and a password of at least 12 characters." });
    return;
  }
  try {
    const member = await prisma.user.create({
      data: {
        email: parsed.data.email.toLowerCase(),
        fullName: parsed.data.fullName,
        passwordHash: await hashPassword(parsed.data.password),
        role: "STAFF",
      },
      select: { id: true, email: true, fullName: true, role: true, disabledAt: true, createdAt: true },
    });
    await prisma.auditLog.create({
      data: { actorId: request.user!.id, action: "STAFF_ADDED", entityType: "User", entityId: member.id },
    });
    response.status(201).json({ member });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      response.status(409).json({ error: "An account with that email already exists." });
      return;
    }
    throw error;
  }
});

router.patch("/team/:id", requireOwner, async (request, response) => {
  const parsed = z.object({ disabled: z.boolean() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Choose whether the account is disabled." });
    return;
  }
  const member = await prisma.user.findUnique({ where: { id: String(request.params.id) } });
  if (!member || member.role !== "STAFF") {
    response.status(404).json({ error: "Staff account not found." });
    return;
  }
  const updated = await prisma.user.update({
    where: { id: member.id },
    data: { disabledAt: parsed.data.disabled ? new Date() : null },
    select: { id: true, email: true, fullName: true, role: true, disabledAt: true, createdAt: true },
  });
  if (parsed.data.disabled) await prisma.session.deleteMany({ where: { userId: member.id } });
  await prisma.auditLog.create({
    data: {
      actorId: request.user!.id,
      action: parsed.data.disabled ? "STAFF_DISABLED" : "STAFF_ENABLED",
      entityType: "User",
      entityId: member.id,
    },
  });
  response.json({ member: updated });
});

router.get("/promotions", async (_request, response) => {
  const promotions = await prisma.promotion.findMany({ include: { products: { select: { productId: true } }, categories: { select: { categoryId: true } } }, orderBy: { createdAt: "desc" }, take: 200 });
  response.json({ promotions });
});

router.post("/promotions", requireOwner, async (request, response) => {
  const parsed = promotionSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: parsed.error.issues[0]?.message ?? "Check the promotion details." });
    return;
  }
  try {
    const { productIds, categoryIds, ...fields } = parsed.data;
    const promotion = await prisma.promotion.create({
      data: {
        ...fields,
        products: { create: productIds.map((productId) => ({ productId })) },
        categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
      },
      include: { products: true, categories: true },
    });
    await prisma.auditLog.create({
      data: { actorId: request.user!.id, action: "PROMOTION_CREATED", entityType: "Promotion", entityId: promotion.id },
    });
    response.status(201).json({ promotion });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      response.status(409).json({ error: "That promotion code is already in use." });
      return;
    }
    throw error;
  }
});

router.patch("/promotions/:id", requireOwner, async (request, response) => {
  const parsed = z.object({ active: z.boolean() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Choose whether the promotion is active." });
    return;
  }
  const existing = await prisma.promotion.findUnique({ where: { id: String(request.params.id) } });
  if (!existing) {
    response.status(404).json({ error: "Promotion not found." });
    return;
  }
  const promotion = await prisma.promotion.update({ where: { id: existing.id }, data: { active: parsed.data.active } });
  await prisma.auditLog.create({
    data: {
      actorId: request.user!.id,
      action: "PROMOTION_UPDATED",
      entityType: "Promotion",
      entityId: promotion.id,
      changes: { active: promotion.active },
    },
  });
  response.json({ promotion });
});

router.get("/reports", requireOwner, async (_request, response) => {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [paidOrders, items] = await Promise.all([
    prisma.order.findMany({
      where: { paymentStatus: "SUCCEEDED", createdAt: { gte: since } },
      select: { totalCents: true },
    }),
    prisma.orderItem.findMany({
      where: { order: { paymentStatus: "SUCCEEDED", createdAt: { gte: since } } },
      select: { productName: true, quantity: true },
    }),
  ]);
  const totals = new Map<string, number>();
  for (const item of items) totals.set(item.productName, (totals.get(item.productName) ?? 0) + item.quantity);
  const topProducts = [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, quantity]) => ({ name, quantity }));
  const grossCents = paidOrders.reduce((sum, order) => sum + order.totalCents, 0);
  response.json({
    periodDays: 30,
    paidOrders: paidOrders.length,
    grossCents,
    averageOrderCents: paidOrders.length ? Math.round(grossCents / paidOrders.length) : null,
    topProducts,
  });
});

router.get("/settings", async (_request, response) => {
  const settings = await prisma.storeSetting.findMany({ orderBy: { key: "asc" } });
  response.json({ settings: Object.fromEntries(settings.map(({ key, value }) => [key, value])) });
});

router.patch("/settings", requireOwner, async (request, response) => {
  const parsed = z.record(z.string().trim().min(1).max(100), z.unknown()).safeParse(request.body);
  if (!parsed.success || Object.keys(parsed.data).length > 100) {
    response.status(400).json({ error: "Provide at most 100 named store settings." });
    return;
  }

  const allowedKeys = new Set([
    "storeName",
    "storeDescription",
    "currency",
    "heroHeadline",
    "heroDescription",
    "heroImage",
    "heroImages",
    "logo",
    "brandColors",
    "contactPhone",
    "address",
    "settlementCurrency",
    "customerCurrencies",
    "emailNotifications",
    "lowStockAlerts",
    "bestSellerIds",
    "specialOfferIds",
    "categoryOrder",
    "promoBanners",
    "homepageSections",
    "contactEmail",
    "socialLinks",
    "shipping",
    "tax",
    "payment",
    "policies",
    "feeEstimateBasisPoints",
  ]);
  const invalid = Object.keys(parsed.data).find((key) => !allowedKeys.has(key));
  if (invalid) {
    response.status(400).json({ error: `Setting "${invalid}" cannot be changed through this endpoint.` });
    return;
  }

  await prisma.$transaction(
    Object.entries(parsed.data).map(([key, value]) =>
      prisma.storeSetting.upsert({
        where: { key },
        create: { key, value: value as never },
        update: { value: value as never },
      }),
    ),
  );
  await prisma.auditLog.create({
    data: {
      actorId: request.user!.id,
      action: "STORE_SETTINGS_UPDATED",
      entityType: "StoreSetting",
      changes: { keys: Object.keys(parsed.data) },
    },
  });
  response.json({ updated: Object.keys(parsed.data) });
});

router.use(merchandising);
router.use(sellerShopify);
router.use(mediaUploadRouter);
router.use(sellerOps);

export default router;
