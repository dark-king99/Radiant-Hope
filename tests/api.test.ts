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
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  origin = `http://127.0.0.1:${(address as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  await prisma.$disconnect();
});

test("health and seeded categories are available from the API", async () => {
  const [healthResponse, categoriesResponse] = await Promise.all([
    fetch(`${origin}/api/health`),
    fetch(`${origin}/api/categories`),
  ]);
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), { status: "ok", database: "connected" });
  assert.equal(categoriesResponse.status, 200);
  const { categories } = (await categoriesResponse.json()) as {
    categories: Array<{ slug: string }>;
  };
  assert.ok(categories.some((category) => category.slug === "clothing"));
});

test("availability and new-arrival filters are applied before pagination", async () => {
  const category = await prisma.category.findUnique({ where: { slug: "clothing" } });
  assert.ok(category);

  const suffix = randomUUID();
  const unavailableSlug = `test-unavailable-${suffix}`;
  const availableSlug = `test-available-${suffix}`;
  const products = [
    {
      name: `A unavailable ${suffix}`,
      slug: unavailableSlug,
      sku: `test-product-a-${suffix}`,
      description: "Test-only inventory fixture.",
      priceCents: 500,
      currency: "USD",
      status: "PUBLISHED" as const,
      publishedAt: new Date(),
      pinnedNewArrival: true,
      categoryId: category.id,
      variants: {
        create: {
          sku: `test-variant-a-${suffix}`,
          label: "Default",
          options: {},
          stockQuantity: 2,
          reservedQuantity: 2,
        },
      },
    },
    {
      name: `Z available ${suffix}`,
      slug: availableSlug,
      sku: `test-product-z-${suffix}`,
      description: "Test-only inventory fixture.",
      priceCents: 500,
      currency: "USD",
      status: "PUBLISHED" as const,
      publishedAt: new Date(),
      pinnedNewArrival: true,
      categoryId: category.id,
      variants: {
        create: {
          sku: `test-variant-z-${suffix}`,
          label: "Default",
          options: {},
          stockQuantity: 3,
          reservedQuantity: 1,
        },
      },
    },
  ];

  try {
    await prisma.product.createMany({ data: products.map(({ variants: _variants, ...product }) => product) });
    const unavailableProduct = await prisma.product.findUniqueOrThrow({ where: { slug: unavailableSlug } });
    const availableProduct = await prisma.product.findUniqueOrThrow({ where: { slug: availableSlug } });
    await prisma.productVariant.createMany({
      data: [
        {
          productId: unavailableProduct.id,
          ...(products[0].variants.create),
        },
        {
          productId: availableProduct.id,
          ...(products[1].variants.create),
        },
      ],
    });
    const availableVariant = await prisma.productVariant.findFirstOrThrow({
      where: { productId: availableProduct.id },
    });

    const url = new URL("/api/products", origin);
    url.searchParams.set("category", "clothing");
    url.searchParams.set("inStock", "true");
    url.searchParams.set("newArrival", "true");
    url.searchParams.set("pageSize", "1");
    url.searchParams.set("sort", "name");
    // Test files share one database and run in parallel; scope to this test's fixtures.
    url.searchParams.set("search", suffix);
    const response = await fetch(url);
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      products: Array<{
        slug: string;
        availableStock: number;
        variants: Array<{ id: string; availableStock: number }>;
      }>;
      total: number;
      page: number;
      pageSize: number;
      pageCount: number;
    };
    assert.equal(body.total, 1);
    assert.equal(body.pageCount, 1);
    assert.equal(body.products.length, 1);
    assert.equal(body.products[0].slug, availableSlug);
    assert.equal(body.products[0].availableStock, 2);
    assert.equal(body.products[0].variants[0].id, availableVariant.id);
    assert.equal(body.products[0].variants[0].availableStock, 2);
  } finally {
    await prisma.product.deleteMany({ where: { slug: { in: [unavailableSlug, availableSlug] } } });
  }
});

test("checkout stays disabled and does not create an order", async () => {
  const orderCount = await prisma.order.count();
  const response = await fetch(`${origin}/api/checkout`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  const body = (await response.json()) as { error: string; requirements: string[] };
  assert.equal(response.status, 503);
  assert.equal(body.error, "Checkout is currently unavailable.");
  assert.ok(body.requirements.length > 0);
  assert.equal(await prisma.order.count(), orderCount);
});

test("selecting BanffPay does not enable checkout or accept payment", async () => {
  const previous = process.env.PAYMENT_PROVIDER;
  process.env.PAYMENT_PROVIDER = "banffpay";
  try {
    const orderCount = await prisma.order.count();
    const paymentCount = await prisma.payment.count();
    const status = await fetch(`${origin}/api/checkout/status`);
    const statusBody = (await status.json()) as { available: boolean; requirements: string[] };
    assert.equal(status.status, 200);
    assert.equal(statusBody.available, false);
    assert.ok(statusBody.requirements.some((requirement) => requirement.includes("BanffPay")));

    const checkout = await fetch(`${origin}/api/checkout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(checkout.status, 503);
    assert.equal(await prisma.order.count(), orderCount);
    assert.equal(await prisma.payment.count(), paymentCount);
  } finally {
    if (previous === undefined) delete process.env.PAYMENT_PROVIDER;
    else process.env.PAYMENT_PROVIDER = previous;
  }
});

test("customer registration creates a session and logout revokes it", async () => {
  const email = `api-test-${randomUUID()}@example.test`;
  try {
    const registration = await fetch(`${origin}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        fullName: "API Test Customer",
        password: "A-long-test-password-2026",
      }),
    });
    assert.equal(registration.status, 201);
    const cookie = registration.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie?.startsWith("rh_session="));

    const identity = await fetch(`${origin}/api/auth/me`, { headers: { cookie } });
    const identityBody = (await identity.json()) as { user: { email: string; role: string } };
    assert.equal(identityBody.user.email, email);
    assert.equal(identityBody.user.role, "CUSTOMER");
    const sellerResponse = await fetch(`${origin}/api/seller/overview`, { headers: { cookie } });
    assert.equal(sellerResponse.status, 403);

    const logout = await fetch(`${origin}/api/auth/logout`, {
      method: "POST",
      headers: { cookie },
    });
    assert.equal(logout.status, 204);
    const anonymous = await fetch(`${origin}/api/auth/me`, { headers: { cookie } });
    assert.deepEqual(await anonymous.json(), { user: null });
  } finally {
    await prisma.user.deleteMany({ where: { email } });
  }
});

test("seller product creation records opening stock and audit data", async () => {
  const category = await prisma.category.findUnique({ where: { slug: "clothing" } });
  assert.ok(category);
  const suffix = randomUUID();
  const userId = randomUUID();
  const sessionId = randomUUID();
  const token = randomUUID();
  const email = `seller-api-${suffix}@example.test`;
  const slug = `api-seller-product-${suffix}`;
  const cookie = `rh_session=${sessionId}.${token}`;

  await prisma.user.create({
    data: {
      id: userId,
      email,
      fullName: "API Seller",
      passwordHash: "test-only",
      role: "SELLER",
    },
  });
  await prisma.session.create({
    data: {
      id: sessionId,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      userId,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });

  try {
    const response = await fetch(`${origin}/api/seller/products`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        name: `API Seller Product ${suffix}`,
        categoryId: category.id,
        description: "Test-only seller product.",
        priceCents: 1250,
        currency: "USD",
        status: "DRAFT",
        images: [{ url: "/images/test-product.jpg", alt: "Test product image" }],
        variants: [{ label: "Default", options: {}, stockQuantity: 4 }],
      }),
    });
    assert.equal(response.status, 201);
    const { product } = (await response.json()) as {
      product: {
        id: string;
        slug: string;
        images: Array<{ url: string; alt: string }>;
        variants: Array<{ id: string; stockQuantity: number }>;
      };
    };
    assert.equal(product.slug, slug);
    assert.equal(product.images.length, 1);
    assert.equal(product.images[0].url, "/images/test-product.jpg");
    assert.equal(product.images[0].alt, "Test product image");
    assert.equal(product.variants[0].stockQuantity, 4);
    assert.equal(
      await prisma.inventoryMovement.count({
        where: { variantId: product.variants[0].id, actorId: userId, quantity: 4 },
      }),
      1,
    );
    assert.equal(
      await prisma.auditLog.count({ where: { actorId: userId, entityId: product.id, action: "PRODUCT_CREATED" } }),
      1,
    );
  } finally {
    const product = await prisma.product.findUnique({ where: { slug }, select: { variants: { select: { id: true } } } });
    if (product) {
      await prisma.inventoryMovement.deleteMany({ where: { variantId: { in: product.variants.map(({ id }) => id) } } });
      await prisma.product.delete({ where: { slug } });
    }
    await prisma.user.deleteMany({ where: { id: userId } });
  }
});

test("seller promotions are validated, created paused and toggled; customers are refused", async () => {
  const suffix = randomUUID();
  const sellerId = randomUUID();
  const customerId = randomUUID();
  const cookies: Record<string, string> = {};
  for (const [id, role] of [[sellerId, "SELLER"], [customerId, "CUSTOMER"]] as const) {
    const sessionId = randomUUID();
    const token = randomUUID();
    await prisma.user.create({
      data: { id, email: `promo-${role}-${suffix}@example.test`, fullName: `Promo ${role}`, passwordHash: "test-only", role },
    });
    await prisma.session.create({
      data: {
        id: sessionId,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        userId: id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    cookies[role] = `rh_session=${sessionId}.${token}`;
  }
  const headers = (role: string) => ({ "content-type": "application/json", cookie: cookies[role] });
  const code = `T${suffix.slice(0, 8).toUpperCase()}`;

  try {
    const denied = await fetch(`${origin}/api/seller/promotions`, { headers: headers("CUSTOMER") });
    assert.equal(denied.status, 403);

    const invalid = await fetch(`${origin}/api/seller/promotions`, {
      method: "POST",
      headers: headers("SELLER"),
      body: JSON.stringify({ name: "Too big", discountType: "PERCENT", discountValue: 150 }),
    });
    assert.equal(invalid.status, 400);

    const created = await fetch(`${origin}/api/seller/promotions`, {
      method: "POST",
      headers: headers("SELLER"),
      body: JSON.stringify({ name: "Test promo", code, discountType: "PERCENT", discountValue: 10 }),
    });
    assert.equal(created.status, 201);
    const { promotion } = (await created.json()) as { promotion: { id: string; active: boolean } };
    assert.equal(promotion.active, false);

    const duplicate = await fetch(`${origin}/api/seller/promotions`, {
      method: "POST",
      headers: headers("SELLER"),
      body: JSON.stringify({ name: "Again", code, discountType: "PERCENT", discountValue: 5 }),
    });
    assert.equal(duplicate.status, 409);

    const toggled = await fetch(`${origin}/api/seller/promotions/${promotion.id}`, {
      method: "PATCH",
      headers: headers("SELLER"),
      body: JSON.stringify({ active: true }),
    });
    assert.equal(toggled.status, 200);

    const reports = await fetch(`${origin}/api/seller/reports`, { headers: headers("SELLER") });
    assert.equal(reports.status, 200);
    const body = (await reports.json()) as { paidOrders: number; topProducts: unknown[] };
    assert.equal(typeof body.paidOrders, "number");
    assert.ok(Array.isArray(body.topProducts));
  } finally {
    await prisma.promotion.deleteMany({ where: { code } });
    await prisma.auditLog.deleteMany({ where: { actorId: sellerId } });
    await prisma.user.deleteMany({ where: { id: { in: [sellerId, customerId] } } });
  }
});

test("the owner adds staff; staff work the store but not revenue, settings or team; disabling locks them out", async () => {
  const suffix = randomUUID();
  const ownerId = randomUUID();
  const cookieFor = async (id: string) => {
    const sessionId = randomUUID();
    const token = randomUUID();
    await prisma.session.create({
      data: { id: sessionId, tokenHash: createHash("sha256").update(token).digest("hex"), userId: id, expiresAt: new Date(Date.now() + 60_000) },
    });
    return `rh_session=${sessionId}.${token}`;
  };
  await prisma.user.create({
    data: { id: ownerId, email: `owner-${suffix}@example.test`, fullName: "Owner", passwordHash: "test-only", role: "SELLER" },
  });
  const ownerHeaders = { "content-type": "application/json", cookie: await cookieFor(ownerId) };
  const staffEmail = `staff-${suffix}@example.test`;
  let staffId: string | undefined;

  try {
    const added = await fetch(`${origin}/api/seller/team`, {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({ fullName: "Staff Person", email: staffEmail, password: "a-long-temporary-password" }),
    });
    assert.equal(added.status, 201);
    staffId = ((await added.json()) as { member: { id: string; role: string } }).member.id;

    const login = await fetch(`${origin}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: staffEmail, password: "a-long-temporary-password" }),
    });
    assert.equal(login.status, 200);
    assert.equal(((await login.json()) as { user: { role: string } }).user.role, "STAFF");
    const staffHeaders = { "content-type": "application/json", cookie: await cookieFor(staffId) };

    assert.equal((await fetch(`${origin}/api/seller/products`, { headers: staffHeaders })).status, 200);
    const overview = await fetch(`${origin}/api/seller/overview`, { headers: staffHeaders });
    assert.equal(overview.status, 200);
    assert.equal(((await overview.json()) as { finance: unknown }).finance, null);
    for (const path of ["/api/seller/reports", "/api/seller/team"]) {
      assert.equal((await fetch(`${origin}${path}`, { headers: staffHeaders })).status, 403, path);
    }
    assert.equal(
      (await fetch(`${origin}/api/seller/settings`, { method: "PATCH", headers: staffHeaders, body: JSON.stringify({ storeName: "x" }) })).status,
      403,
    );

    const disabled = await fetch(`${origin}/api/seller/team/${staffId}`, {
      method: "PATCH",
      headers: ownerHeaders,
      body: JSON.stringify({ disabled: true }),
    });
    assert.equal(disabled.status, 200);
    assert.equal((await fetch(`${origin}/api/seller/products`, { headers: staffHeaders })).status, 401);
  } finally {
    await prisma.auditLog.deleteMany({ where: { actorId: ownerId } });
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, ...(staffId ? [staffId] : [])] } } });
  }
});

test("guest cart validates stock and persists item quantity", async () => {
  const category = await prisma.category.findUnique({ where: { slug: "clothing" } });
  assert.ok(category);
  const suffix = randomUUID();
  const slug = `api-cart-${suffix}`;
  let guestCookie: string | undefined;

  try {
    const product = await prisma.product.create({
      data: {
        name: `Cart test ${suffix}`,
        slug,
        description: "Test-only cart fixture.",
        priceCents: 725,
        currency: "USD",
        status: "PUBLISHED",
        publishedAt: new Date(),
        categoryId: category.id,
        images: { create: { url: "/images/clothing.jpg", alt: "Test fixture image" } },
        variants: {
          create: {
            label: "Default",
            options: {},
            stockQuantity: 3,
          },
        },
      },
      include: { variants: true },
    });
    const variantId = product.variants[0].id;

    const addResponse = await fetch(`${origin}/api/cart/items`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ variantId, quantity: 1 }),
    });
    assert.equal(addResponse.status, 201);
    guestCookie = addResponse.headers.get("set-cookie")?.split(";")[0];
    assert.ok(guestCookie?.startsWith("rh_guest_cart="));

    const cartResponse = await fetch(`${origin}/api/cart`, { headers: { cookie: guestCookie } });
    const cartBody = (await cartResponse.json()) as {
      items: Array<{ quantity: number; variant: { id: string } }>;
      subtotalCents: number;
      currency: string;
    };
    assert.equal(cartBody.items.length, 1);
    assert.equal(cartBody.items[0].variant.id, variantId);
    assert.equal(cartBody.items[0].quantity, 1);
    assert.equal(cartBody.subtotalCents, 725);
    assert.equal(cartBody.currency, "USD");

    const overAddResponse = await fetch(`${origin}/api/cart/items`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: guestCookie },
      body: JSON.stringify({ variantId, quantity: 3 }),
    });
    assert.equal(overAddResponse.status, 409);

    const updateResponse = await fetch(`${origin}/api/cart/items/${variantId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: guestCookie },
      body: JSON.stringify({ quantity: 2 }),
    });
    assert.equal(updateResponse.status, 200);
    const updatedCart = (await (await fetch(`${origin}/api/cart`, { headers: { cookie: guestCookie } })).json()) as {
      items: Array<{ quantity: number }>;
      subtotalCents: number;
    };
    assert.equal(updatedCart.items[0].quantity, 2);
    assert.equal(updatedCart.subtotalCents, 1450);

    const removeResponse = await fetch(`${origin}/api/cart/items/${variantId}`, {
      method: "DELETE",
      headers: { cookie: guestCookie },
    });
    assert.equal(removeResponse.status, 204);
    const emptyCart = (await (await fetch(`${origin}/api/cart`, { headers: { cookie: guestCookie } })).json()) as {
      items: Array<{ quantity: number }>;
    };
    assert.equal(emptyCart.items.length, 0);
  } finally {
    if (guestCookie) {
      const token = guestCookie.slice("rh_guest_cart=".length);
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await prisma.cart.deleteMany({ where: { guestTokenHash: tokenHash } });
    }
    await prisma.product.deleteMany({ where: { slug } });
  }
});
