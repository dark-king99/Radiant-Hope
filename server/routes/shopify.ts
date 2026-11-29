import { Router } from "express";
import { z } from "zod";
import { fetchShopifyProducts, getShopifyClient, readShopifyConfig, ShopifyRequestError, type ShopifyProduct } from "../shopify.js";

/**
 * Public Shopify Storefront endpoints (mounted at /api/shopify).
 *   GET /status    is the integration configured? (never reveals the token)
 *   GET /products  latest products from the Shopify store, cached briefly
 */
const router = Router();

const CACHE_MS = 60_000;
const cache = new Map<number, { at: number; products: ShopifyProduct[] }>();

router.get("/status", (_request, response) => {
  const { config, problem } = readShopifyConfig();
  response.json({
    configured: Boolean(config),
    storeDomain: config?.storeDomain ?? null,
    apiVersion: config?.apiVersion ?? null,
    tokenType: config?.token.kind ?? null,
    problem,
  });
});

router.get("/products", async (request, response) => {
  const parsed = z.object({ first: z.coerce.number().int().min(1).max(50).default(10) }).safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({ error: "`first` must be a number from 1 to 50." });
    return;
  }
  const client = getShopifyClient();
  if (!client) {
    response.status(503).json({ error: "The Shopify integration is not configured.", problem: readShopifyConfig().problem });
    return;
  }
  const { first } = parsed.data;
  const hit = cache.get(first);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    response.setHeader("Cache-Control", "public, max-age=60");
    response.json({ products: hit.products, cached: true });
    return;
  }
  try {
    const products = await fetchShopifyProducts(client, first);
    cache.set(first, { at: Date.now(), products });
    response.setHeader("Cache-Control", "public, max-age=60");
    response.json({ products, cached: false });
  } catch (error) {
    if (error instanceof ShopifyRequestError) {
      console.error("[shopify] products request failed:", error.message, JSON.stringify(error.details));
      response.status(502).json({ error: "Products could not be loaded from Shopify." });
      return;
    }
    throw error;
  }
});

export default router;
