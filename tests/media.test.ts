import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, test } from "node:test";

process.env.NODE_ENV = "production";
const { prisma } = await import("../server/db.js");
const { absoluteImageUrl } = await import("../server/shopifyAdmin.js");

// Smallest valid PNG (1×1, transparent).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

let server: Server;
let origin = "";
const cookies: Record<string, string> = {};
const users: string[] = [];
const uploaded: string[] = [];

before(async () => {
  const { createApp } = await import("../server/index.js");
  server = (await createApp()).listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const role of ["SELLER", "CUSTOMER"] as const) {
    const id = randomUUID();
    const token = randomUUID();
    users.push(id);
    await prisma.user.create({ data: { id, email: `media-${role}-${id}@example.test`, fullName: `Media ${role}`, passwordHash: "test-only", role } });
    const sessionId = randomUUID();
    await prisma.session.create({
      data: { id: sessionId, tokenHash: createHash("sha256").update(token).digest("hex"), userId: id, expiresAt: new Date(Date.now() + 60_000) },
    });
    cookies[role] = `rh_session=${sessionId}.${token}`;
  }
});

after(async () => {
  await prisma.mediaFile.deleteMany({ where: { OR: [{ id: { in: uploaded } }, { uploadedById: { in: users } }] } });
  await prisma.session.deleteMany({ where: { userId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

const upload = (body: BodyInit, role?: string, type = "image/png") =>
  fetch(`${origin}/api/seller/media`, { method: "POST", headers: { "content-type": type, ...(role ? { cookie: cookies[role] } : {}) }, body });

test("sellers upload a photo from their device and it is served from the site", async () => {
  const response = await upload(PNG, "SELLER");
  assert.equal(response.status, 201);
  const { url } = await response.json();
  assert.match(url, /^\/media\/[a-z0-9]+\.png$/);
  uploaded.push(url.slice(7, -4));

  const image = await fetch(`${origin}${url}`);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/png");
  assert.match(image.headers.get("cache-control") ?? "", /immutable/);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), PNG);

  assert.equal(absoluteImageUrl(url, "https://radiant-hope.up.railway.app"), `https://radiant-hope.up.railway.app${url}`, "Shopify gets a full address");
  assert.equal((await fetch(`${origin}${url.replace(".png", ".jpg")}`)).status, 404, "the extension must match");
  assert.equal((await fetch(`${origin}/media/nothere12345.png`)).status, 404);
});

test("only sellers can upload, and only real images are accepted", async () => {
  assert.equal((await upload(PNG)).status, 401);
  assert.equal((await upload(PNG, "CUSTOMER")).status, 403);
  const fake = await upload(Buffer.from("<html><script>alert(1)</script></html>"), "SELLER");
  assert.equal(fake.status, 415, "content is checked by its bytes, not the declared type");
  assert.equal((await upload(Buffer.alloc(0), "SELLER")).status, 400);
  const tooBig = await upload(Buffer.concat([PNG, Buffer.alloc(11 * 1024 * 1024)]), "SELLER");
  assert.equal(tooBig.status, 413);
});
