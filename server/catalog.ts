import { Prisma, type SpotlightKind } from "@prisma/client";
import { prisma } from "./db.js";

/**
 * Shared storefront catalog rules.
 *
 * - Only PUBLISHED products with a publication date and at least one image, in an
 *   active category, are ever public or eligible for a spotlight. Drafts and archived
 *   products never appear.
 * - A top-level category's scope includes its active subcategories.
 * - "Newest" always means newest publication date (publishedAt), not creation date.
 */

export type SpotlightSource = "AUTOMATIC" | "PINNED" | "PROMOTION";

export const publicProductSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  brand: true,
  sku: true,
  status: true,
  priceCents: true,
  compareAtCents: true,
  currency: true,
  featured: true,
  pinnedNewArrival: true,
  publishedAt: true,
  specifications: true,
  tags: true,
  category: { select: { id: true, name: true, slug: true, parent: { select: { name: true, slug: true } } } },
  images: { orderBy: { sortOrder: "asc" as const }, select: { url: true, alt: true }, take: 4 },
  variants: {
    orderBy: [{ position: "asc" as const }, { createdAt: "asc" as const }, { id: "asc" as const }],
    select: { id: true, label: true, options: true, priceCents: true, stockQuantity: true, reservedQuantity: true },
  },
} satisfies Prisma.ProductSelect;

type PublicProductRow = Prisma.ProductGetPayload<{ select: typeof publicProductSelect }>;

export function availableStock(stockQuantity: number, reservedQuantity: number): number {
  return Math.max(0, stockQuantity - reservedQuantity);
}

/** Shapes a product for shoppers. Cost and other seller-only fields are never selected. */
export function toPublicProduct(product: PublicProductRow, rating?: { average: number; count: number }) {
  const variants = product.variants.map((variant) => ({
    ...variant,
    availableStock: availableStock(variant.stockQuantity, variant.reservedQuantity),
  }));
  return {
    ...product,
    variants,
    availableStock: variants.reduce((sum, variant) => sum + variant.availableStock, 0),
    rating: rating ?? null,
  };
}

export type PublicProduct = ReturnType<typeof toPublicProduct>;

export function eligibleProductWhere(now = new Date()): Prisma.ProductWhereInput {
  return {
    status: "PUBLISHED",
    publishedAt: { not: null, lte: now },
    images: { some: {} },
    category: { active: true },
  };
}

/** Products in a category or in one of its subcategories. */
export function categoryScopeWhere(categoryId: string): Prisma.ProductWhereInput {
  return { OR: [{ categoryId }, { category: { parentId: categoryId } }] };
}

export function scopedEligibleWhere(categoryId: string | null, now = new Date()): Prisma.ProductWhereInput {
  return categoryId ? { AND: [eligibleProductWhere(now), categoryScopeWhere(categoryId)] } : eligibleProductWhere(now);
}

export const newestFirst: Prisma.ProductOrderByWithRelationInput[] = [
  { publishedAt: "desc" },
  { createdAt: "desc" },
  { id: "asc" },
];

export async function ratingsFor(productIds: string[]): Promise<Map<string, { average: number; count: number }>> {
  if (!productIds.length) return new Map();
  const groups = await prisma.review.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds }, status: "APPROVED" },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return new Map(
    groups.map((group) => [
      group.productId,
      { average: Math.round((group._avg.rating ?? 0) * 10) / 10, count: group._count._all },
    ]),
  );
}

export async function publicProducts(
  where: Prisma.ProductWhereInput,
  orderBy: Prisma.ProductOrderByWithRelationInput[] = newestFirst,
  take = 12,
): Promise<PublicProduct[]> {
  const rows = await prisma.product.findMany({ where, orderBy, take, select: publicProductSelect });
  const ratings = await ratingsFor(rows.map((row) => row.id));
  return rows.map((row) => toPublicProduct(row, ratings.get(row.id)));
}

/** Keeps the order of `ids`, dropping any that are not eligible. */
export async function publicProductsByIds(ids: string[], where: Prisma.ProductWhereInput): Promise<PublicProduct[]> {
  if (!ids.length) return [];
  const products = await publicProducts({ AND: [where, { id: { in: ids } }] }, newestFirst, ids.length);
  const byId = new Map(products.map((product) => [product.id, product]));
  return ids.map((id) => byId.get(id)).filter((product): product is PublicProduct => Boolean(product));
}

export type ActiveOverride = {
  id: string;
  kind: SpotlightKind;
  productId: string;
  headline: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  createdAt: Date;
};

/** Overrides currently in force for a scope (ended or out-of-window ones excluded). */
export async function activeOverrides(categoryId: string | null, now = new Date()): Promise<ActiveOverride[]> {
  return prisma.spotlightOverride.findMany({
    where: {
      categoryId,
      endedAt: null,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, kind: true, productId: true, headline: true, startsAt: true, endsAt: true, createdAt: true },
  });
}

export type ResolvedSpotlight = {
  source: SpotlightSource;
  headline: string | null;
  overrideId: string | null;
  endsAt: Date | null;
  product: PublicProduct;
};

/**
 * Picks the hero product for the homepage (categoryId = null) or a category.
 * Priority: an active promotion, then a seller pin, then the newest published product.
 * An override whose product is no longer eligible (archived, unpublished, moved to
 * another category) is skipped, so the page falls back instead of breaking.
 */
export async function resolveSpotlight(categoryId: string | null, now = new Date()): Promise<{
  spotlight: ResolvedSpotlight | null;
  automatic: PublicProduct | null;
}> {
  const scope = scopedEligibleWhere(categoryId, now);
  const [overrides, [automatic]] = await Promise.all([
    activeOverrides(categoryId, now),
    publicProducts(scope, newestFirst, 1),
  ]);
  const ranked = [
    ...overrides.filter((override) => override.kind === "PROMOTION"),
    ...overrides.filter((override) => override.kind === "PINNED"),
  ];
  if (ranked.length) {
    const eligible = await publicProductsByIds([...new Set(ranked.map((override) => override.productId))], scope);
    const byId = new Map(eligible.map((product) => [product.id, product]));
    for (const override of ranked) {
      const product = byId.get(override.productId);
      if (product) {
        return {
          spotlight: {
            source: override.kind === "PROMOTION" ? "PROMOTION" : "PINNED",
            headline: override.headline,
            overrideId: override.id,
            endsAt: override.endsAt,
            product,
          },
          automatic: automatic ?? null,
        };
      }
    }
  }
  return {
    spotlight: automatic
      ? { source: "AUTOMATIC", headline: null, overrideId: null, endsAt: null, product: automatic }
      : null,
    automatic: automatic ?? null,
  };
}

/** Best sellers by units on paid orders; a seller-curated list (setting) takes precedence. */
export async function bestSellers(categoryId: string | null, curatedIds: string[], take = 8): Promise<PublicProduct[]> {
  const scope = scopedEligibleWhere(categoryId);
  if (curatedIds.length) {
    const curated = await publicProductsByIds(curatedIds, scope);
    if (curated.length) return curated.slice(0, take);
  }
  const groups = await prisma.orderItem.groupBy({
    by: ["productId"],
    where: {
      productId: { not: null },
      order: { paymentStatus: "SUCCEEDED" },
      product: scope,
    },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: "desc" } },
    take,
  });
  return publicProductsByIds(
    groups.map((group) => group.productId).filter((id): id is string => Boolean(id)),
    scope,
  );
}

export async function settingIds(key: string): Promise<string[]> {
  const setting = await prisma.storeSetting.findUnique({ where: { key } });
  return Array.isArray(setting?.value) ? setting.value.filter((value): value is string => typeof value === "string") : [];
}
