import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { activeOverrides, newestFirst, publicProducts, resolveSpotlight, scopedEligibleWhere } from "../catalog.js";

/**
 * Seller merchandising: see and control the hero spotlight of the homepage and
 * each top-level category. Mounted under /api/seller (seller or staff session required).
 *
 * A scope is "home" or a top-level category id.
 */
const router = Router();

const HOME = "home";

async function resolveScope(scope: string): Promise<{ categoryId: string | null; label: string } | null> {
  if (scope === HOME) return { categoryId: null, label: "Homepage" };
  if (!z.string().uuid().safeParse(scope).success) return null;
  const category = await prisma.category.findFirst({
    where: { id: scope, parentId: null },
    select: { id: true, name: true },
  });
  return category ? { categoryId: category.id, label: category.name } : null;
}

function summary(product: { id: string; name: string; slug: string; publishedAt: Date | null; images: Array<{ url: string; alt: string }>; category: { name: string; slug: string } }) {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    publishedAt: product.publishedAt,
    image: product.images[0] ?? null,
    category: product.category,
  };
}

router.get("/merchandising", async (_request, response) => {
  const now = new Date();
  const categories = await prisma.category.findMany({
    where: { parentId: null, active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true },
  });
  const scopes = [{ scope: HOME, categoryId: null as string | null, label: "Homepage", slug: null as string | null }].concat(
    categories.map((category) => ({ scope: category.id, categoryId: category.id, label: category.name, slug: category.slug })),
  );
  const results = await Promise.all(
    scopes.map(async (scope) => {
      const [resolved, scheduled] = await Promise.all([
        resolveSpotlight(scope.categoryId, now),
        prisma.spotlightOverride.findMany({
          where: { categoryId: scope.categoryId, endedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            kind: true,
            headline: true,
            startsAt: true,
            endsAt: true,
            createdAt: true,
            product: { select: { id: true, name: true, status: true } },
          },
        }),
      ]);
      return {
        ...scope,
        current: resolved.spotlight
          ? {
              source: resolved.spotlight.source,
              headline: resolved.spotlight.headline,
              overrideId: resolved.spotlight.overrideId,
              endsAt: resolved.spotlight.endsAt,
              product: summary(resolved.spotlight.product),
            }
          : null,
        automatic: resolved.automatic ? summary(resolved.automatic) : null,
        overrides: scheduled.map((override) => ({
          ...override,
          // A pin whose product was archived or unpublished stays on record but is skipped.
          inEffect: override.product.status === "PUBLISHED" && (!override.startsAt || override.startsAt <= now),
        })),
      };
    }),
  );
  response.json({ scopes: results });
});

router.get("/merchandising/:scope/candidates", async (request, response) => {
  const scope = await resolveScope(request.params.scope);
  if (!scope) {
    response.status(404).json({ error: "Spotlight scope not found." });
    return;
  }
  const products = await publicProducts(scopedEligibleWhere(scope.categoryId), newestFirst, 60);
  response.json({ products: products.map(summary) });
});

const overrideSchema = z
  .object({
    scope: z.string().trim().min(1).max(64),
    productId: z.string().uuid(),
    kind: z.enum(["PINNED", "PROMOTION"]),
    headline: z.string().trim().max(140).optional(),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
  })
  .refine((value) => value.kind === "PINNED" || Boolean(value.endsAt), {
    message: "A campaign needs an end date.",
    path: ["endsAt"],
  })
  .refine((value) => !value.startsAt || !value.endsAt || value.startsAt < value.endsAt, {
    message: "The campaign must end after it starts.",
    path: ["endsAt"],
  });

router.post("/merchandising/overrides", async (request, response) => {
  const parsed = overrideSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: parsed.error.issues[0]?.message ?? "Check the spotlight details.", fields: parsed.error.flatten().fieldErrors });
    return;
  }
  const input = parsed.data;
  const scope = await resolveScope(input.scope);
  if (!scope) {
    response.status(404).json({ error: "Spotlight scope not found." });
    return;
  }
  if (input.endsAt && input.endsAt <= new Date()) {
    response.status(400).json({ error: "The campaign end date must be in the future." });
    return;
  }
  const eligible = await prisma.product.count({
    where: { AND: [scopedEligibleWhere(scope.categoryId), { id: input.productId }] },
  });
  if (!eligible) {
    response.status(400).json({
      error: scope.categoryId
        ? `Choose a published product with a photo from ${scope.label}.`
        : "Choose a published product with a photo.",
    });
    return;
  }

  const override = await prisma.$transaction(async (transaction) => {
    // One pin and one campaign per scope: a new one replaces the previous of the same kind.
    await transaction.spotlightOverride.updateMany({
      where: { categoryId: scope.categoryId, kind: input.kind, endedAt: null },
      data: { endedAt: new Date() },
    });
    const created = await transaction.spotlightOverride.create({
      data: {
        categoryId: scope.categoryId,
        productId: input.productId,
        kind: input.kind,
        headline: input.headline || null,
        startsAt: input.startsAt ?? null,
        endsAt: input.endsAt ?? null,
        createdById: request.user!.id,
      },
    });
    await transaction.auditLog.create({
      data: {
        actorId: request.user!.id,
        action: input.kind === "PINNED" ? "SPOTLIGHT_PINNED" : "SPOTLIGHT_CAMPAIGN_SCHEDULED",
        entityType: "SpotlightOverride",
        entityId: created.id,
        changes: { scope: input.scope, productId: input.productId, startsAt: input.startsAt, endsAt: input.endsAt },
      },
    });
    return created;
  });
  response.status(201).json({ override });
});

const restoreSchema = z.object({
  scope: z.string().trim().min(1).max(64),
  kind: z.enum(["PINNED", "PROMOTION"]).optional(),
});

/** Ends overrides for a scope so the newest published product takes the spotlight again. */
router.post("/merchandising/restore-automatic", async (request, response) => {
  const parsed = restoreSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Choose which spotlight to restore." });
    return;
  }
  const scope = await resolveScope(parsed.data.scope);
  if (!scope) {
    response.status(404).json({ error: "Spotlight scope not found." });
    return;
  }
  const ended = await prisma.spotlightOverride.updateMany({
    where: { categoryId: scope.categoryId, endedAt: null, ...(parsed.data.kind ? { kind: parsed.data.kind } : {}) },
    data: { endedAt: new Date() },
  });
  await prisma.auditLog.create({
    data: {
      actorId: request.user!.id,
      action: "SPOTLIGHT_RESTORED_AUTOMATIC",
      entityType: "SpotlightOverride",
      changes: { scope: parsed.data.scope, kind: parsed.data.kind ?? "ALL", ended: ended.count },
    },
  });
  const resolved = await resolveSpotlight(scope.categoryId);
  response.json({ ended: ended.count, current: resolved.spotlight ? { source: resolved.spotlight.source, productId: resolved.spotlight.product.id } : null });
});

router.get("/merchandising/:scope/active", async (request, response) => {
  const scope = await resolveScope(request.params.scope);
  if (!scope) {
    response.status(404).json({ error: "Spotlight scope not found." });
    return;
  }
  response.json({ overrides: await activeOverrides(scope.categoryId) });
});

export default router;
