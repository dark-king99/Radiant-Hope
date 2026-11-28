import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db.js";
import {
  bestSellers,
  newestFirst,
  publicProductSelect,
  publicProducts,
  publicProductsByIds,
  ratingsFor,
  resolveSpotlight,
  scopedEligibleWhere,
  settingIds,
  toPublicProduct,
} from "../catalog.js";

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
    category: category
      ? { active: true, OR: [{ slug: category }, { parent: { slug: category, active: true } }] }
      : { active: true },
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
      select: publicProductSelect,
    }),
    prisma.product.count({ where }),
  ]);
  const ratings = await ratingsFor(rows.map((row) => row.id));
  const products = rows.map((row) => toPublicProduct(row, ratings.get(row.id)));

  response.json({ products, page, pageSize, total, pageCount: Math.ceil(total / pageSize) });
});

router.get("/products/:slug", async (request, response) => {
  const row = await prisma.product.findFirst({
    where: { slug: request.params.slug, status: "PUBLISHED", category: { active: true } },
    select: {
      ...publicProductSelect,
      images: { orderBy: { sortOrder: "asc" }, select: { url: true, alt: true } },
      reviews: {
        where: { status: "APPROVED" },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          rating: true,
          title: true,
          body: true,
          verifiedPurchase: true,
          sellerResponse: true,
          createdAt: true,
          user: { select: { fullName: true } },
        },
      },
    },
  });
  if (!row) {
    response.status(404).json({ error: "Product not found." });
    return;
  }
  const { reviews, ...productRow } = row;
  const ratings = await ratingsFor([row.id]);
  const topCategoryId = await prisma.category
    .findUnique({ where: { id: row.category.id }, select: { id: true, parentId: true } })
    .then((category) => category?.parentId ?? category?.id ?? null);
  const related = topCategoryId
    ? await publicProducts(
        { AND: [scopedEligibleWhere(topCategoryId), { id: { not: row.id } }] },
        newestFirst,
        4,
      )
    : [];
  response.json({
    product: {
      ...toPublicProduct(productRow, ratings.get(row.id)),
      // Reviewers are shown by first name only.
      reviews: reviews.map(({ user, ...review }) => ({ ...review, author: user.fullName.split(/\s+/)[0] })),
    },
    related,
  });
});

async function topLevelCategories() {
  return prisma.category.findMany({
    where: { active: true, parentId: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true, description: true, imageUrl: true },
  });
}

const newsletterSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

const newsletterLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false });

router.post("/newsletter", newsletterLimiter, async (request, response) => {
  const parsed = newsletterSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a valid email address." });
    return;
  }
  await prisma.newsletterSubscriber.upsert({
    where: { email: parsed.data.email },
    create: { email: parsed.data.email },
    update: { unsubscribedAt: null },
  });
  // The same reply whether or not the address was already subscribed.
  response.status(201).json({ subscribed: true });
});

router.get("/home", async (_request, response) => {
  const now = new Date();
  const everywhere = scopedEligibleWhere(null, now);
  const [home, categories, curatedBest, offerIds] = await Promise.all([
    resolveSpotlight(null, now),
    topLevelCategories(),
    settingIds("bestSellerIds"),
    settingIds("specialOfferIds"),
  ]);
  const spotlightId = home.spotlight?.product.id;
  const [newArrivals, featured, best, offersCurated, offersOnSale, reviews, categorySpotlights] = await Promise.all([
    publicProducts(everywhere, [{ pinnedNewArrival: "desc" }, ...newestFirst], 12),
    publicProducts({ AND: [everywhere, { featured: true }] }, newestFirst, 8),
    bestSellers(null, curatedBest, 8),
    publicProductsByIds(offerIds, everywhere),
    publicProducts(
      { AND: [everywhere, { compareAtCents: { gt: prisma.product.fields.priceCents } }] },
      newestFirst,
      8,
    ),
    prisma.review.findMany({
      where: { status: "APPROVED", rating: { gte: 4 }, product: everywhere },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        rating: true,
        title: true,
        body: true,
        verifiedPurchase: true,
        user: { select: { fullName: true } },
        product: { select: { name: true, slug: true } },
      },
    }),
    Promise.all(
      categories.map(async (category) => {
        const resolved = await resolveSpotlight(category.id, now);
        return { categoryId: category.id, spotlight: resolved.spotlight };
      }),
    ),
  ]);
  response.json({
    spotlight: home.spotlight,
    // The homepage hero product is shown in the hero, so it is not repeated first in the list.
    newArrivals: newArrivals.filter((product) => product.id !== spotlightId).slice(0, 10),
    featured,
    bestSellers: best,
    specialOffers: offersCurated.length ? offersCurated : offersOnSale,
    testimonials: reviews.map(({ user, ...review }) => ({ ...review, author: user.fullName.split(/\s+/)[0] })),
    categories: categories.map((category) => ({
      ...category,
      spotlight: categorySpotlights.find((item) => item.categoryId === category.id)?.spotlight ?? null,
    })),
  });
});

router.get("/categories/:slug/landing", async (request, response) => {
  const category = await prisma.category.findFirst({
    where: { slug: request.params.slug, active: true, parentId: null },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      imageUrl: true,
      children: {
        where: { active: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true, slug: true },
      },
    },
  });
  if (!category) {
    response.status(404).json({ error: "Category not found." });
    return;
  }
  const now = new Date();
  const scope = scopedEligibleWhere(category.id, now);
  const [resolved, curatedBest, childCounts, total] = await Promise.all([
    resolveSpotlight(category.id, now),
    settingIds("bestSellerIds"),
    prisma.product.groupBy({
      by: ["categoryId"],
      where: { AND: [scope, { categoryId: { in: category.children.map((child) => child.id) } }] },
      _count: { _all: true },
    }),
    prisma.product.count({ where: scope }),
  ]);
  const spotlightId = resolved.spotlight?.product.id;
  const notSpotlight = spotlightId ? { AND: [scope, { id: { not: spotlightId } }] } : scope;
  const [newArrivals, featured, best] = await Promise.all([
    publicProducts(notSpotlight, [{ pinnedNewArrival: "desc" }, ...newestFirst], 8),
    publicProducts({ AND: [notSpotlight, { featured: true }] }, newestFirst, 8),
    bestSellers(category.id, curatedBest, 8),
  ]);
  const counts = new Map(childCounts.map((group) => [group.categoryId, group._count._all]));
  response.json({
    category: { id: category.id, name: category.name, slug: category.slug, description: category.description, imageUrl: category.imageUrl },
    // Only subcollections that currently hold products are offered to shoppers.
    subcategories: category.children
      .map((child) => ({ ...child, productCount: counts.get(child.id) ?? 0 }))
      .filter((child) => child.productCount > 0),
    spotlight: resolved.spotlight,
    newArrivals,
    featured,
    bestSellers: best,
    total,
  });
});

export default router;
