import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { prisma } from "../server/db.js";

/**
 * The dynamic newest-product spotlight, end to end through the HTTP API.
 * Each run creates its own five top-level categories (one per storefront
 * category) so other test files publishing products in parallel cannot interfere.
 */

let server: Server;
let origin: string;
const suffix = randomUUID().slice(0, 8);
const sellerId = randomUUID();
const sessionId = randomUUID();
const token = randomUUID();
const cookie = `rh_session=${sessionId}.${token}`;
const kinds = ["clothing", "food", "bodycare", "household", "footwear"] as const;
const categories: Record<string, { id: string; slug: string }> = {};

type Landing = {
  spotlight: { source: string; product: { id: string; name: string } } | null;
  newArrivals: Array<{ id: string }>;
  total: number;
};

before(async () => {
  process.env.NODE_ENV = "production";
  const { createApp } = await import("../server/index.js");
  const app = await createApp();
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  await prisma.user.create({
    data: { id: sellerId, email: `spotlight-${suffix}@example.test`, fullName: "Spotlight Seller", passwordHash: "test-only", role: "SELLER" },
  });
  await prisma.session.create({
    data: { id: sessionId, tokenHash: createHash("sha256").update(token).digest("hex"), userId: sellerId, expiresAt: new Date(Date.now() + 600_000) },
  });
  for (const [index, kind] of kinds.entries()) {
    const category = await prisma.category.create({
      data: { name: `Spotlight ${kind} ${suffix}`, slug: `spotlight-${kind}-${suffix}`, sortOrder: 9000 + index },
    });
    categories[kind] = { id: category.id, slug: category.slug };
  }
});

after(async () => {
  const ids = Object.values(categories).map((category) => category.id);
  const products = await prisma.product.findMany({ where: { categoryId: { in: ids } }, select: { id: true, variants: { select: { id: true } } } });
  await prisma.spotlightOverride.deleteMany({ where: { OR: [{ categoryId: { in: ids } }, { createdById: sellerId }] } });
  await prisma.inventoryMovement.deleteMany({ where: { variantId: { in: products.flatMap((product) => product.variants.map((variant) => variant.id)) } } });
  await prisma.product.deleteMany({ where: { id: { in: products.map((product) => product.id) } } });
  await prisma.category.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: sellerId } });
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  await prisma.$disconnect();
});

async function seller(path: string, init: { method?: string; body?: unknown } = {}) {
  const response = await fetch(`${origin}/api/seller${path}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: { "content-type": "application/json", cookie },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> };
}

let counter = 0;
async function createProduct(kind: string, status: "DRAFT" | "PUBLISHED" = "PUBLISHED"): Promise<{ id: string; name: string }> {
  counter += 1;
  // Distinct publication timestamps, so "newest" is unambiguous.
  await new Promise((resolve) => setTimeout(resolve, 15));
  const name = `Spotlight ${kind} item ${counter} ${suffix}`;
  const { status: code, body } = await seller("/products", {
    body: {
      name,
      categoryId: categories[kind].id,
      description: "Test-only spotlight product.",
      priceCents: 1000 + counter,
      currency: "USD",
      status,
      images: [{ url: "/images/clothing.jpg", alt: "Test image" }],
      variants: [{ label: "Default", options: {}, stockQuantity: 3 }],
    },
  });
  assert.equal(code, 201, JSON.stringify(body));
  return { id: (body.product as { id: string }).id, name };
}

async function landing(kind: string): Promise<Landing> {
  const response = await fetch(`${origin}/api/categories/${categories[kind].slug}/landing`);
  assert.equal(response.status, 200);
  return (await response.json()) as Landing;
}

async function spotlightOf(kind: string) {
  return (await landing(kind)).spotlight;
}

test("customers cannot use merchandising controls", async () => {
  const anonymous = await fetch(`${origin}/api/seller/merchandising`);
  assert.equal(anonymous.status, 401);
});

for (const kind of kinds) {
  test(`${kind}: newest published product takes the spotlight; pins override and restore`, async () => {
    const others = kinds.filter((other) => other !== kind);
    const startingTotal = (await landing(kind)).total;
    const before = Object.fromEntries(await Promise.all(others.map(async (other) => [other, (await spotlightOf(other))?.product.id ?? null])));

    // 1–3. Publishing a product makes it this category's automatic spotlight.
    const first = await createProduct(kind);
    let spotlight = await spotlightOf(kind);
    assert.equal(spotlight?.source, "AUTOMATIC");
    assert.equal(spotlight?.product.id, first.id);

    // Other categories are unaffected.
    for (const other of others) assert.equal((await spotlightOf(other))?.product.id ?? null, before[other]);

    // Drafts are never public, even when newer.
    await createProduct(kind, "DRAFT");
    assert.equal((await spotlightOf(kind))?.product.id, first.id);

    // 4–6. A newer published product replaces it; the previous one stays in the catalogue.
    const second = await createProduct(kind);
    const page = await landing(kind);
    assert.equal(page.spotlight?.source, "AUTOMATIC");
    assert.equal(page.spotlight?.product.id, second.id);
    assert.ok(page.newArrivals.some((product) => product.id === first.id), "previous spotlight remains in new arrivals");
    assert.equal(page.total, startingTotal + 2);
    const firstPublic = await fetch(`${origin}/api/products?category=${categories[kind].slug}`);
    const firstList = (await firstPublic.json()) as { products: Array<{ id: string; costCents?: number }> };
    assert.deepEqual(firstList.products.map((product) => product.id).slice(0, 2), [second.id, first.id]);
    assert.ok(firstList.products.every((product) => !("costCents" in product)), "cost price is never public");

    // 7–8. Pinning the older product gives it priority over the newest.
    const pin = await seller("/merchandising/overrides", { body: { scope: categories[kind].id, productId: first.id, kind: "PINNED" } });
    assert.equal(pin.status, 201);
    spotlight = await spotlightOf(kind);
    assert.equal(spotlight?.source, "PINNED");
    assert.equal(spotlight?.product.id, first.id);

    // A product from another category cannot be pinned here.
    const foreign = await createProduct(others[0]);
    const refused = await seller("/merchandising/overrides", { body: { scope: categories[kind].id, productId: foreign.id, kind: "PINNED" } });
    assert.equal(refused.status, 400);

    // A running campaign outranks the pin; a campaign must have an end date.
    const noEnd = await seller("/merchandising/overrides", { body: { scope: categories[kind].id, productId: second.id, kind: "PROMOTION" } });
    assert.equal(noEnd.status, 400);
    const campaign = await seller("/merchandising/overrides", {
      body: { scope: categories[kind].id, productId: second.id, kind: "PROMOTION", headline: "Weekend edit", endsAt: new Date(Date.now() + 86_400_000).toISOString() },
    });
    assert.equal(campaign.status, 201);
    assert.equal((await spotlightOf(kind))?.source, "PROMOTION");
    // Ending only the campaign falls back to the pin.
    await seller("/merchandising/restore-automatic", { body: { scope: categories[kind].id, kind: "PROMOTION" } });
    assert.equal((await spotlightOf(kind))?.source, "PINNED");

    // 9–10. Restoring automatic mode returns the newest published product.
    const third = await createProduct(kind);
    assert.equal((await spotlightOf(kind))?.product.id, first.id, "pin still wins over a newer product");
    const restore = await seller("/merchandising/restore-automatic", { body: { scope: categories[kind].id } });
    assert.equal(restore.status, 200);
    spotlight = await spotlightOf(kind);
    assert.equal(spotlight?.source, "AUTOMATIC");
    assert.equal(spotlight?.product.id, third.id);
    // Nothing was overwritten or deleted.
    assert.equal(
      await prisma.product.count({ where: { id: { in: [first.id, second.id, third.id] }, status: "PUBLISHED" } }),
      3,
    );
  });
}

test("an archived pinned product falls back to the newest published product", async () => {
  const kind = "footwear";
  const pinned = await createProduct(kind);
  const newest = await createProduct(kind);
  await seller("/merchandising/overrides", { body: { scope: categories[kind].id, productId: pinned.id, kind: "PINNED" } });
  assert.equal((await spotlightOf(kind))?.product.id, pinned.id);
  const archive = await seller(`/products/${pinned.id}/archive`, { method: "POST" });
  assert.equal(archive.status, 204);
  const spotlight = await spotlightOf(kind);
  assert.equal(spotlight?.source, "AUTOMATIC");
  assert.equal(spotlight?.product.id, newest.id);
  // Unpublishing (back to draft) also removes a product from the spotlight.
  await seller(`/products/${newest.id}`, { method: "PATCH", body: { status: "DRAFT" } });
  assert.notEqual((await spotlightOf(kind))?.product.id, newest.id);
});

test("subcategory products count toward the parent category and its subcollections", async () => {
  const kind = "clothing";
  const child = await prisma.category.create({
    data: { name: `Spotlight women ${suffix}`, slug: `spotlight-women-${suffix}`, parentId: categories[kind].id },
  });
  try {
    const { status, body } = await seller("/products", {
      body: {
        name: `Spotlight child item ${suffix}`,
        categoryId: child.id,
        description: "Test-only subcategory product.",
        priceCents: 2500,
        currency: "USD",
        status: "PUBLISHED",
        images: [{ url: "/images/clothing.jpg", alt: "Test image" }],
        variants: [{ label: "M", options: { size: "M" }, stockQuantity: 2 }],
        specifications: { Material: "Linen" },
      },
    });
    assert.equal(status, 201);
    const childProduct = body.product as { id: string; slug: string };
    const response = await fetch(`${origin}/api/categories/${categories[kind].slug}/landing`);
    const page = (await response.json()) as Landing & { subcategories: Array<{ slug: string; productCount: number }> };
    assert.equal(page.spotlight?.product.id, childProduct.id);
    assert.deepEqual(page.subcategories.map((sub) => [sub.slug, sub.productCount]), [[child.slug, 1]]);
    const detail = await fetch(`${origin}/api/products/${childProduct.slug}`);
    const detailBody = (await detail.json()) as { product: { specifications: Record<string, string>; costCents?: number } };
    assert.equal(detailBody.product.specifications.Material, "Linen");
    assert.ok(!("costCents" in detailBody.product));
    await prisma.inventoryMovement.deleteMany({ where: { variant: { productId: childProduct.id } } });
    await prisma.product.delete({ where: { id: childProduct.id } });
  } finally {
    await prisma.category.delete({ where: { id: child.id } });
  }
});

test("seller merchandising overview reports source and automatic candidate per scope", async () => {
  const { status, body } = await seller("/merchandising");
  assert.equal(status, 200);
  const scopes = body.scopes as Array<{ scope: string; label: string; current: { source: string } | null; automatic: { id: string } | null }>;
  assert.equal(scopes[0].scope, "home");
  const clothing = scopes.find((scope) => scope.scope === categories.clothing.id);
  assert.ok(clothing);
  assert.equal(clothing.current?.source, "AUTOMATIC");
  assert.ok(clothing.automatic);
});
