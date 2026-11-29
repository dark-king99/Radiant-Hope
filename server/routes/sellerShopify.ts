import { Router } from "express";
import { z } from "zod";
import { requireOwner } from "../auth.js";
import { prisma } from "../db.js";
import { getPaymentReadiness } from "../payments.js";
import { readShopifyConfig } from "../shopify.js";
import { getShopifyAdmin, readAdminConfig, registerWebhooks, ShopifyAdminError, syncProductToShopify } from "../shopifyAdmin.js";

/** Seller controls for the Shopify connection (mounted under /api/seller). */
const router = Router();

router.get("/shopify", async (_request, response) => {
  const storefront = readShopifyConfig();
  const admin = readAdminConfig();
  const syncable = { NOT: { tags: { has: "demo" } } };
  const [total, synced, failed, failures] = await Promise.all([
    prisma.product.count({ where: syncable }),
    prisma.product.count({ where: { ...syncable, shopifyProductId: { not: null }, shopifySyncError: null } }),
    prisma.product.count({ where: { ...syncable, shopifySyncError: { not: null } } }),
    prisma.product.findMany({
      where: { ...syncable, shopifySyncError: { not: null } },
      select: { id: true, name: true, shopifySyncError: true },
      orderBy: { updatedAt: "desc" },
      take: 20,
    }),
  ]);
  const payment = getPaymentReadiness();
  response.json({
    storefront: { configured: Boolean(storefront.config), problem: storefront.problem },
    admin: {
      configured: Boolean(admin.config),
      problem: admin.problem,
      shop: admin.config?.shop ?? null,
      auth: admin.config?.auth.kind === "client" ? "Dev Dashboard app (client credentials)" : admin.config ? "Admin access token" : null,
      publicUrl: admin.config?.publicUrl ?? null,
      webhooksSigned: Boolean(admin.config?.webhookSecret),
    },
    checkout: { provider: payment.selectedProvider, available: payment.available, requirements: payment.requirements },
    products: { total, synced, failed, pending: total - synced - failed },
    failures,
    webhookUrl: admin.config?.publicUrl ? `${admin.config.publicUrl}/api/shopify/webhooks` : null,
  });
});

/** Checks the Admin connection end to end: credentials, stock location, Headless channel. */
router.post("/shopify/test", async (_request, response) => {
  const admin = getShopifyAdmin();
  if (!admin) {
    response.status(400).json({ error: readAdminConfig().problem });
    return;
  }
  try {
    const shop = await admin.graphql<{ shop: { name: string; currencyCode: string } }>("query { shop { name currencyCode } }");
    const [locationId, publications] = await Promise.all([admin.location(), admin.publications()]);
    response.json({ ok: true, shop: shop.shop.name, currency: shop.shop.currencyCode, locationId, publications });
  } catch (error) {
    response.status(502).json({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});

router.post("/shopify/sync", async (request, response) => {
  const parsed = z.object({ productId: z.string().uuid().optional() }).safeParse(request.body ?? {});
  if (!parsed.success) {
    response.status(400).json({ error: "Choose a valid product." });
    return;
  }
  const admin = getShopifyAdmin();
  if (!admin) {
    response.status(400).json({ error: readAdminConfig().problem });
    return;
  }
  const ids = parsed.data.productId
    ? [parsed.data.productId]
    : (
        await prisma.product.findMany({
          // Everything live or drafted, plus archived products Shopify already has (to archive them there too).
          where: { NOT: { tags: { has: "demo" } }, OR: [{ status: { not: "ARCHIVED" } }, { shopifyProductId: { not: null } }] },
          select: { id: true },
          orderBy: { createdAt: "asc" },
        })
      ).map((product) => product.id);
  const results = [];
  for (const id of ids) results.push(await syncProductToShopify(id, admin));
  response.json({
    synced: results.filter((result) => result.ok).length,
    failed: results.filter((result) => !result.ok).length,
    results,
  });
});

router.post("/shopify/webhooks", requireOwner, async (_request, response) => {
  const admin = getShopifyAdmin();
  if (!admin) {
    response.status(400).json({ error: readAdminConfig().problem });
    return;
  }
  try {
    response.json({ webhooks: await registerWebhooks(admin) });
  } catch (error) {
    response.status(error instanceof ShopifyAdminError ? 400 : 502).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

export default router;
