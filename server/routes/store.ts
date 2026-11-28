import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db.js";

const router = Router();

const productQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  inStock: z.enum(["true", "false"]).optional(),
  featured: z.enum(["true", "false"]).optional(),
  newArrival: z.enum(["true", "false"]).optional(),
  sort: z.enum(["newest", "price-asc", "price-desc", "name"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(24),
});

function availableStock(stockQuantity: number, reservedQuantity: number): number {
  return Math.max(0, stockQuantity - reservedQuantity);
}

router.get("/categories", async (_request, response) => {
  const categories = await prisma.category.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true, description: true, imageUrl: true, parentId: true },
  });
  response.json({ categories });
});

router.get("/storefront", async (_request, response) => {
  const [settings, announcement] = await Promise.all([
    prisma.storeSetting.findMany({
      where: { key: { in: ["storeName", "currency", "heroHeadline", "heroDescription", "heroImage", "homepageSections", "logo", "brandColors", "contactEmail", "contactPhone", "socialLinks", "settlementCurrency"] } },
      select: { key: true, value: true },
    }),
    prisma.announcement.findFirst({
      where: {
        active: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
          { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        ],
      },
      orderBy: { createdAt: "desc" },
      select: { text: true, href: true },
    }),
  ]);
  response.json({
    settings: Object.fromEntries(settings.map(({ key, value }) => [key, value])),
    announcement,
    paymentsConfigured: false,
  });
});

router.get("/products", async (request, response) => {
  const parsed = productQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid product filters.", fields: parsed.error.flatten().fieldErrors });
    return;
  }

  const { search, category, minPrice, maxPrice, inStock, featured, newArrival, sort, page, pageSize } =
    parsed.data;
  const where: Prisma.ProductWhereInput = {
    status: "PUBLISHED",
    ...(category ? { category: { slug: category, active: true } } : {}),
    ...(featured === "true" ? { featured: true } : {}),
    ...(inStock === "true"
      ? {
          variants: {
            some: {
              stockQuantity: { gt: prisma.productVariant.fields.reservedQuantity },
            },
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
            { brand: { contains: search, mode: "insensitive" } },
            { tags: { has: search.toLowerCase() } },
            { category: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
    ...(minPrice !== undefined || maxPrice !== undefined
      ? {
          priceCents: {
            ...(minPrice !== undefined ? { gte: minPrice } : {}),
            ...(maxPrice !== undefined ? { lte: maxPrice } : {}),
          },
        }
      : {}),
  };
  // New arrivals are every published product, pinned first and then newest first.
  const orderBy: Prisma.ProductOrderByWithRelationInput[] =
    newArrival === "true" || sort === "newest"
      ? [{ pinnedNewArrival: "desc" }, { publishedAt: "desc" }, { createdAt: "desc" }]
      : sort === "price-asc"
      ? [{ priceCents: "asc" }]
      : sort === "price-desc"
        ? [{ priceCents: "desc" }]
        : sort === "name"
          ? [{ name: "asc" }]
          : [{ pinnedNewArrival: "desc" }, { publishedAt: "desc" }, { createdAt: "desc" }];

  const [rows, total] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        category: { select: { name: true, slug: true } },
        images: { orderBy: { sortOrder: "asc" }, take: 1 },
        variants: {
          select: {
            id: true,
            label: true,
            priceCents: true,
            stockQuantity: true,
            reservedQuantity: true,
          },
        },
      },
    }),
    prisma.product.count({ where }),
  ]);

  const products = rows.map(({ variants, ...product }) => ({
    ...product,
    variants: variants.map((variant) => ({
      ...variant,
      availableStock: availableStock(variant.stockQuantity, variant.reservedQuantity),
    })),
    availableStock: variants.reduce(
      (sum, variant) => sum + availableStock(variant.stockQuantity, variant.reservedQuantity),
      0,
    ),
  }));

  response.json({ products, page, pageSize, total, pageCount: Math.ceil(total / pageSize) });
});

router.get("/products/:slug", async (request, response) => {
  const product = await prisma.product.findFirst({
    where: { slug: request.params.slug, status: "PUBLISHED" },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      images: { orderBy: { sortOrder: "asc" } },
      variants: true,
      reviews: {
        where: { status: "APPROVED" },
        orderBy: { createdAt: "desc" },
        select: {
          rating: true,
          title: true,
          body: true,
          verifiedPurchase: true,
          createdAt: true,
          user: { select: { fullName: true } },
        },
      },
    },
  });
  if (!product) {
    response.status(404).json({ error: "Product not found." });
    return;
  }
  response.json({
    product: {
      ...product,
      variants: product.variants.map((variant) => ({
        ...variant,
        availableStock: availableStock(variant.stockQuantity, variant.reservedQuantity),
      })),
    },
  });
});

export default router;
