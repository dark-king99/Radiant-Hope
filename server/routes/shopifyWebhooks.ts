import type { Request, Response } from "express";
import { prisma } from "../db.js";
import { readAdminConfig, verifyWebhookHmac } from "../shopifyAdmin.js";
import { handleOrderCancelled, handleOrderPaid, handleRefundCreated, type ShopifyOrderPayload, type ShopifyRefundPayload } from "../shopifyOrders.js";

/**
 * POST /api/shopify/webhooks — mounted with express.raw() *before* the JSON parser,
 * because the signature is computed over the exact bytes Shopify sent.
 */
export async function shopifyWebhookHandler(request: Request, response: Response): Promise<void> {
  const { config } = readAdminConfig();
  if (!config?.webhookSecret) {
    response.status(503).json({ error: "Shopify webhooks are not configured." });
    return;
  }
  const raw = Buffer.isBuffer(request.body) ? request.body : Buffer.from("");
  if (!verifyWebhookHmac(raw, request.get("x-shopify-hmac-sha256"), config.webhookSecret)) {
    response.status(401).json({ error: "Invalid webhook signature." });
    return;
  }
  const shop = request.get("x-shopify-shop-domain")?.toLowerCase();
  if (shop && shop !== config.shop) {
    response.status(401).json({ error: "Webhook from an unexpected shop." });
    return;
  }
  const topic = request.get("x-shopify-topic") ?? "";
  const deliveryId = request.get("x-shopify-webhook-id");
  if (deliveryId) {
    try {
      await prisma.shopifyWebhookDelivery.create({ data: { id: deliveryId, topic } });
    } catch {
      response.json({ status: "duplicate" });
      return;
    }
  }
  try {
    const payload = JSON.parse(raw.toString("utf8"));
    let result: unknown = { status: "ignored" };
    if (topic === "orders/paid") result = await handleOrderPaid(payload as ShopifyOrderPayload);
    else if (topic === "orders/cancelled") result = await handleOrderCancelled(payload as ShopifyOrderPayload);
    else if (topic === "refunds/create") result = await handleRefundCreated(payload as ShopifyRefundPayload);
    console.log(`[shopify] webhook ${topic}: ${JSON.stringify(result)}`);
    response.json(result);
  } catch (error) {
    // Forget the delivery so Shopify's retry is processed, and ask Shopify to retry.
    if (deliveryId) await prisma.shopifyWebhookDelivery.delete({ where: { id: deliveryId } }).catch(() => undefined);
    console.error(`[shopify] webhook ${topic} failed:`, error);
    response.status(500).json({ error: "Webhook processing failed." });
  }
}
