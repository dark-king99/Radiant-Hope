import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { DEFAULT_SHOPIFY_API_VERSION } from "./shopify.js";

/**
 * Shopify Admin API — the web app owns the catalogue and pushes it to Shopify, so that
 * Shopify checkout (and Shopify Payments) can sell it.
 *
 * Authentication, either:
 *   SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET   Dev Dashboard app, client credentials grant
 *                                               (tokens last 24 h and are refreshed here)
 *   SHOPIFY_ADMIN_ACCESS_TOKEN                  a legacy custom app's shpat_ token
 * Required scopes: write_products, write_inventory, read_locations, write_publications,
 * read_publications, read_orders.
 *
 * Optional: SHOPIFY_LOCATION_ID (stock location; default: the first active location),
 * SHOPIFY_PUBLICATION_IDS (comma list; default: the "Headless" channel),
 * SHOPIFY_WEBHOOK_SECRET (default: SHOPIFY_CLIENT_SECRET), PUBLIC_URL (default on Railway:
 * https://$RAILWAY_PUBLIC_DOMAIN) for turning /images/… paths into URLs Shopify can fetch.
 */

type FetchApi = typeof fetch;

export type AdminConfig = {
  shop: string; // your-store.myshopify.com
  apiVersion: string;
  auth: { kind: "token"; token: string } | { kind: "client"; clientId: string; clientSecret: string };
  webhookSecret: string | null;
  locationId: string | null;
  publicationIds: string[] | null;
  publicUrl: string | null;
};

export function readAdminConfig(env: NodeJS.ProcessEnv = process.env): { config: AdminConfig | null; problem: string | null } {
  const shop = env.SHOPIFY_STORE_DOMAIN?.trim().replace(/^[a-z]*:?\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  const token = env.SHOPIFY_ADMIN_ACCESS_TOKEN?.trim();
  const clientId = env.SHOPIFY_CLIENT_ID?.trim();
  const clientSecret = env.SHOPIFY_CLIENT_SECRET?.trim();
  if (!shop) return { config: null, problem: "SHOPIFY_STORE_DOMAIN is not set." };
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    return { config: null, problem: `SHOPIFY_STORE_DOMAIN must be your store's myshopify.com address (e.g. your-store.myshopify.com), not "${shop}".` };
  }
  if (!token && !(clientId && clientSecret)) {
    return {
      config: null,
      problem: "Product sync needs Admin API access: set SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET (Dev Dashboard app), or SHOPIFY_ADMIN_ACCESS_TOKEN.",
    };
  }
  const railway = env.RAILWAY_PUBLIC_DOMAIN?.trim();
  const publicUrl = (env.PUBLIC_URL?.trim() || (railway ? `https://${railway}` : "")).replace(/\/+$/, "") || null;
  return {
    config: {
      shop,
      apiVersion: env.SHOPIFY_API_VERSION?.trim() || DEFAULT_SHOPIFY_API_VERSION,
      auth: clientId && clientSecret ? { kind: "client", clientId, clientSecret } : { kind: "token", token: token! },
      webhookSecret: env.SHOPIFY_WEBHOOK_SECRET?.trim() || clientSecret || null,
      locationId: env.SHOPIFY_LOCATION_ID?.trim() || null,
      publicationIds: env.SHOPIFY_PUBLICATION_IDS?.split(",").map((id) => id.trim()).filter(Boolean) || null,
      publicUrl,
    },
    problem: null,
  };
}

export class ShopifyAdminError extends Error {
  constructor(message: string, readonly details?: unknown) {
    super(message);
    this.name = "ShopifyAdminError";
  }
}

/** A small Admin GraphQL client with token caching (client credentials tokens expire daily). */
/** Turns a refused client-credentials request into advice the seller can act on. */
export function tokenErrorMessage(
  status: number,
  body: { error?: string; error_description?: string; errors?: unknown },
  text: string,
  shop: string,
): string {
  const plain = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const reason = [body.error, body.error_description, typeof body.errors === "string" ? body.errors : null]
    .filter(Boolean)
    .join(": ") || plain.slice(0, 200);
  const said = `Shopify refused the app credentials (${status}${reason ? `: ${reason}` : ""}).`;
  const all = `${reason} ${plain}`.toLowerCase();
  if (all.includes("shop_not_permitted")) {
    return `${said} The Dev Dashboard app and ${shop} must belong to the same Shopify organization: in dev.shopify.com, ` +
      "open the organization that lists this app and check the store appears there. If the store is in another organization, " +
      "create the app inside that one (or ask its owner to), install it on the store, and use that app's Client ID and secret.";
  }
  if (all.includes("invalid_client") || all.includes("client") && all.includes("invalid") || status === 401) {
    return `${said} The Client ID or Client secret is wrong. Copy both again from the app's Settings page in dev.shopify.com ` +
      "(no spaces or quotes), save them in Railway, and redeploy.";
  }
  if (all.includes("not installed") || all.includes("installation")) {
    return `${said} Install the app on ${shop} from the Dev Dashboard (app → Home → Install app), then try again.`;
  }
  return `${said} Check SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET, that a version with the Admin API scopes is released, ` +
    `and that the app is installed on ${shop} and belongs to the same Shopify organization as the store.`;
}

export class ShopifyAdmin {
  private token: { value: string; expiresAt: number } | null = null;
  private locationId: string | null;
  private publicationIds: string[] | null;

  constructor(readonly config: AdminConfig, private readonly fetchApi: FetchApi = fetch) {
    this.locationId = config.locationId;
    this.publicationIds = config.publicationIds;
  }

  private async accessToken(force = false): Promise<string> {
    if (this.config.auth.kind === "token") return this.config.auth.token;
    if (!force && this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const response = await this.fetchApi(`https://${this.config.shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: this.config.auth.clientId,
        client_secret: this.config.auth.clientSecret,
      }),
    });
    const text = await response.text().catch(() => "");
    let body: { access_token?: string; expires_in?: number; error?: string; error_description?: string; errors?: unknown } = {};
    try {
      body = JSON.parse(text);
    } catch {
      /* Shopify sometimes answers with plain text or HTML */
    }
    if (!response.ok || !body.access_token) {
      throw new ShopifyAdminError(tokenErrorMessage(response.status, body, text, this.config.shop), body);
    }
    this.token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 86_399) * 1000 };
    return this.token.value;
  }

  async graphql<T>(query: string, variables: Record<string, unknown> = {}, retried = false): Promise<T> {
    const response = await this.fetchApi(`https://${this.config.shop}/admin/api/${this.config.apiVersion}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await this.accessToken(retried) },
      body: JSON.stringify({ query, variables }),
    });
    if (response.status === 401 && !retried && this.config.auth.kind === "client") return this.graphql<T>(query, variables, true);
    const body = (await response.json().catch(() => ({}))) as { data?: T; errors?: Array<{ message: string }> | string };
    if (!response.ok || body.errors) {
      const message = Array.isArray(body.errors) ? body.errors.map((error) => error.message).join("; ") : body.errors ?? `HTTP ${response.status}`;
      throw new ShopifyAdminError(`Shopify Admin API error: ${message}`, body.errors);
    }
    return body.data as T;
  }

  /** Where stock is kept in Shopify: SHOPIFY_LOCATION_ID, or the first active location. */
  async location(): Promise<string> {
    if (this.locationId) return this.locationId;
    const data = await this.graphql<{ locations: { nodes: Array<{ id: string; isActive: boolean }> } }>(
      "query { locations(first: 20) { nodes { id isActive } } }",
    );
    const location = data.locations.nodes.find((node) => node.isActive) ?? data.locations.nodes[0];
    if (!location) throw new ShopifyAdminError("The Shopify store has no locations to hold stock.");
    this.locationId = location.id;
    return location.id;
  }

  /** Sales channels to publish to: SHOPIFY_PUBLICATION_IDS, or the "Headless" channel. */
  async publications(): Promise<string[]> {
    if (this.publicationIds) return this.publicationIds;
    const data = await this.graphql<{
      publications: { nodes: Array<{ id: string; catalog: { title: string } | null; channels: { nodes: Array<{ name: string }> } }> };
    }>("query { publications(first: 50) { nodes { id catalog { title } channels(first: 5) { nodes { name } } } } }");
    const headless = data.publications.nodes.filter(
      (node) => /headless/i.test(node.catalog?.title ?? "") || node.channels.nodes.some((channel) => /headless/i.test(channel.name)),
    );
    if (!headless.length) {
      throw new ShopifyAdminError(
        'No "Headless" sales channel was found. Install the Headless channel in Shopify, or set SHOPIFY_PUBLICATION_IDS.',
      );
    }
    this.publicationIds = headless.map((node) => node.id);
    return this.publicationIds;
  }
}

let shared: { key: string; admin: ShopifyAdmin } | null = null;
export function getShopifyAdmin(): ShopifyAdmin | null {
  const { config } = readAdminConfig();
  if (!config) return null;
  const key = JSON.stringify(config);
  if (shared?.key !== key) shared = { key, admin: new ShopifyAdmin(config) };
  return shared.admin;
}

/* ------------------------------------------------------------------------------------ */
/* Product → Shopify                                                                    */
/* ------------------------------------------------------------------------------------ */

export const productForSyncInclude = {
  category: { select: { name: true, parent: { select: { name: true } } } },
  images: { orderBy: { sortOrder: "asc" as const } },
  variants: { orderBy: [{ position: "asc" as const }, { createdAt: "asc" as const }, { id: "asc" as const }] },
} satisfies Prisma.ProductInclude;

export type ProductForSync = Prisma.ProductGetPayload<{ include: typeof productForSyncInclude }>;

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const money = (cents: number) => (cents / 100).toFixed(2);

/** Stable key for a variant's option combination, used to match Shopify variants back. */
export function optionKey(values: Array<{ name: string; value: string }>): string {
  return values.map(({ name, value }) => `${name.toLowerCase()}=${value.toLowerCase()}`).sort().join("|");
}

/** The option values Shopify will see for each local variant. */
export function variantOptions(product: Pick<ProductForSync, "variants">): Array<Array<{ name: string; value: string }>> {
  const label = (key: string) => (key === "color" ? "Colour" : key.charAt(0).toUpperCase() + key.slice(1));
  const keys: string[] = [];
  for (const variant of product.variants) {
    for (const key of Object.keys((variant.options ?? {}) as Record<string, string>)) if (!keys.includes(key)) keys.push(key);
  }
  const structured =
    keys.length > 0 &&
    keys.length <= 3 &&
    product.variants.every((variant) => keys.every((key) => ((variant.options ?? {}) as Record<string, string>)[key]));
  if (structured) {
    return product.variants.map((variant) => keys.map((key) => ({ name: label(key), value: String((variant.options as Record<string, string>)[key]) })));
  }
  if (product.variants.length === 1) return [[{ name: "Title", value: "Default Title" }]];
  return product.variants.map((variant) => [{ name: "Option", value: variant.label }]);
}

export function imagesHash(images: Array<{ url: string; alt: string }>): string {
  return createHash("sha256").update(JSON.stringify(images.map(({ url, alt }) => [url, alt]))).digest("hex").slice(0, 32);
}

export function absoluteImageUrl(url: string, publicUrl: string | null): string | null {
  if (/^https:\/\//i.test(url)) return url;
  if (url.startsWith("/") && publicUrl) return `${publicUrl}${url}`;
  return null;
}

/**
 * Builds the productSet input. Variants that already exist in Shopify are sent with their
 * IDs so they are updated in place (keeping carts valid); stock is set as "available" at
 * the store's location. Files are only sent when the images changed, so unchanged photos
 * are not re-uploaded.
 */
export function buildProductSetInput(
  product: ProductForSync,
  context: { locationId: string; publicUrl: string | null; includeFiles: boolean; vendor: string },
): { input: Record<string, unknown>; skippedImages: string[] } {
  const options = variantOptions(product);
  const optionNames = options[0]?.map((option) => option.name) ?? [];
  const productOptions = optionNames.map((name) => ({
    name,
    values: [...new Set(options.map((values) => values.find((option) => option.name === name)!.value))].map((value) => ({ name: value })),
  }));
  const variants = product.variants.map((variant, index) => {
    const price = variant.priceCents ?? product.priceCents;
    return {
      ...(variant.shopifyVariantId ? { id: variant.shopifyVariantId } : {}),
      optionValues: options[index].map(({ name, value }) => ({ optionName: name, name: value })),
      price: money(price),
      ...(product.compareAtCents && product.compareAtCents > price ? { compareAtPrice: money(product.compareAtCents) } : {}),
      ...(variant.sku ? { sku: variant.sku } : {}),
      inventoryPolicy: "DENY",
      inventoryItem: { tracked: true, ...(variant.sku ? { sku: variant.sku } : {}) },
      inventoryQuantities: [
        { locationId: context.locationId, name: "available", quantity: Math.max(0, variant.stockQuantity - variant.reservedQuantity) },
      ],
    };
  });
  const skippedImages: string[] = [];
  const files = context.includeFiles
    ? product.images.flatMap((image) => {
        const source = absoluteImageUrl(image.url, context.publicUrl);
        if (!source) {
          skippedImages.push(image.url);
          return [];
        }
        return [{ originalSource: source, alt: image.alt, contentType: "IMAGE" }];
      })
    : null;
  const topCategory = product.category.parent?.name ?? product.category.name;
  const description = product.description
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return {
    input: {
      title: product.name,
      handle: product.slug,
      descriptionHtml: description,
      status: product.status === "PUBLISHED" ? "ACTIVE" : product.status === "ARCHIVED" ? "ARCHIVED" : "DRAFT",
      vendor: product.brand || context.vendor,
      productType: topCategory,
      tags: [...new Set([...product.tags.filter((tag) => tag !== "demo"), product.category.name])],
      productOptions,
      variants,
      ...(files ? { files } : {}),
      ...(product.seoTitle || product.seoDescription
        ? { seo: { ...(product.seoTitle ? { title: product.seoTitle } : {}), ...(product.seoDescription ? { description: product.seoDescription } : {}) } }
        : {}),
    },
    skippedImages,
  };
}

const PRODUCT_SET = `#graphql
  mutation RadiantHopeProductSet($identifier: ProductSetIdentifiers, $input: ProductSetInput!) {
    productSet(identifier: $identifier, input: $input, synchronous: true) {
      product {
        id
        status
        variants(first: 250) { nodes { id selectedOptions { name value } } }
      }
      userErrors { code field message }
    }
  }
`;

const PUBLISH = `#graphql
  mutation RadiantHopePublish($id: ID!, $input: [PublicationInput!]!) {
    publishablePublish(id: $id, input: $input) { userErrors { field message } }
  }
`;

type ProductSetResult = {
  productSet: {
    product: { id: string; status: string; variants: { nodes: Array<{ id: string; selectedOptions: Array<{ name: string; value: string }> }> } } | null;
    userErrors: Array<{ code: string | null; field: string[] | null; message: string }>;
  };
};

export type SyncOutcome = { productId: string; ok: boolean; shopifyProductId?: string; error?: string; skippedImages?: string[] };

/** Pushes one product to Shopify and records the result on the product. */
/**
 * Shopify downloads product photos itself and only says "File URL is invalid" when it
 * can't. Checking each address first lets us skip a broken photo (the product still
 * syncs) and tell the seller exactly which one is wrong and why.
 */
export async function checkImageSource(url: string, fetchApi: FetchApi = fetch): Promise<string | null> {
  try {
    const response = await fetchApi(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(15_000), headers: { accept: "image/*" } });
    const type = response.headers.get("content-type") ?? "";
    await response.body?.cancel().catch(() => undefined);
    if (!response.ok) return `the address answered ${response.status} (not found or not public)`;
    if (type.startsWith("text/html")) return "this address shows a web page, not a photo — use a link that opens only the image";
    if (!type.startsWith("image/")) return `this address isn't an image (${type || "unknown type"})`;
    return null;
  } catch {
    // Not a definite answer (network hiccup): let Shopify try; its error names the photo.
    return null;
  }
}

export async function syncProductToShopify(productId: string, admin: ShopifyAdmin | null = getShopifyAdmin()): Promise<SyncOutcome> {
  if (!admin) return { productId, ok: false, error: readAdminConfig().problem ?? "Shopify is not configured." };
  const product = await prisma.product.findUnique({ where: { id: productId }, include: productForSyncInclude });
  if (!product) return { productId, ok: false, error: "Product not found." };
  if (product.tags.includes("demo")) {
    // The local demo catalogue (prisma/demo-seed.ts) must never reach a real Shopify store.
    return { productId, ok: false, error: "Demo products are not synced to Shopify." };
  }
  try {
    const hash = imagesHash(product.images);
    const vendor = await prisma.storeSetting
      .findUnique({ where: { key: "storeName" } })
      .then((setting) => (typeof setting?.value === "string" ? setting.value : "Radiant Hope Store"));
    const { input, skippedImages } = buildProductSetInput(product, {
      locationId: await admin.location(),
      publicUrl: admin.config.publicUrl,
      includeFiles: !product.shopifyProductId || product.shopifyImagesHash !== hash,
      vendor,
    });
    const files = input.files as Array<{ originalSource: string }> | undefined;
    const badImages: string[] = [];
    if (files?.length) {
      const verdicts = await Promise.all(files.map((file) => checkImageSource(file.originalSource)));
      input.files = files.filter((file, index) => {
        if (verdicts[index]) badImages.push(`${file.originalSource} — ${verdicts[index]}`);
        return !verdicts[index];
      });
    }
    const sentFiles = (input.files as Array<{ originalSource: string }> | undefined) ?? [];
    const result = await admin.graphql<ProductSetResult>(PRODUCT_SET, {
      identifier: product.shopifyProductId ? { id: product.shopifyProductId } : { handle: product.slug },
      input,
    });
    const { product: saved, userErrors } = result.productSet;
    if (userErrors.length || !saved) {
      throw new ShopifyAdminError(
        userErrors
          .map((error) => {
            const field = error.field ?? [];
            const file = field[1] === "files" || field[0] === "files" ? sentFiles[Number(field[field.indexOf("files") + 1])] : undefined;
            return file
              ? `Shopify could not download the photo ${file.originalSource} (${error.message}). Open that address in a private browser window: it must show only the image.`
              : `${field.join(".") || "product"}: ${error.message}`;
          })
          .join("; ") || "Shopify did not return the product.",
        userErrors,
      );
    }
    // Match Shopify's variants back to ours by their option values.
    const byKey = new Map(saved.variants.nodes.map((node) => [optionKey(node.selectedOptions), node.id]));
    const options = variantOptions(product);
    if (saved.status === "ACTIVE") {
      const publications = await admin.publications();
      const published = await admin.graphql<{ publishablePublish: { userErrors: Array<{ message: string }> } }>(PUBLISH, {
        id: saved.id,
        input: publications.map((publicationId) => ({ publicationId })),
      });
      if (published.publishablePublish.userErrors.length) {
        throw new ShopifyAdminError(`Publishing failed: ${published.publishablePublish.userErrors.map((error) => error.message).join("; ")}`);
      }
    }
    await prisma.$transaction([
      prisma.product.update({
        where: { id: product.id },
        data: {
          shopifyProductId: saved.id,
          shopifySyncedAt: new Date(),
          shopifySyncError: [
            skippedImages.length ? `Some images were not sent (set PUBLIC_URL): ${skippedImages.join(", ")}` : "",
            badImages.length ? `Synced without ${badImages.length === 1 ? "this photo" : "these photos"}: ${badImages.join("; ")}. Replace it with the Photos button.` : "",
          ].filter(Boolean).join(" ").slice(0, 1000) || null,
          // Only remember the photos as sent when all of them were, so a fix is retried.
          ...(input.files ? { shopifyImagesHash: badImages.length || skippedImages.length ? null : hash } : {}),
        },
      }),
      ...product.variants.map((variant, index) =>
        prisma.productVariant.update({ where: { id: variant.id }, data: { shopifyVariantId: byKey.get(optionKey(options[index])) ?? null } }),
      ),
    ]);
    return { productId, ok: true, shopifyProductId: saved.id, skippedImages };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[shopify] sync failed for "${product.name}": ${message}`);
    await prisma.product.update({ where: { id: product.id }, data: { shopifySyncError: message.slice(0, 1000) } }).catch(() => undefined);
    return { productId, ok: false, error: message };
  }
}

/* Debounced background sync after seller edits: several quick edits → one push. */
const pending = new Map<string, NodeJS.Timeout>();
let queue: Promise<unknown> = Promise.resolve();

export function queueShopifySync(productId: string, delayMs = 800): void {
  if (!readAdminConfig().config) return;
  clearTimeout(pending.get(productId));
  pending.set(
    productId,
    setTimeout(() => {
      pending.delete(productId);
      queue = queue.then(() => syncProductToShopify(productId)).catch(() => undefined);
    }, delayMs),
  );
}

/* ------------------------------------------------------------------------------------ */
/* Webhooks                                                                             */
/* ------------------------------------------------------------------------------------ */

export const WEBHOOK_TOPICS = ["ORDERS_PAID", "ORDERS_CANCELLED", "REFUNDS_CREATE"] as const;

/** Constant-time check of X-Shopify-Hmac-Sha256 against the raw request body. */
export function verifyWebhookHmac(rawBody: Buffer, header: string | undefined, secret: string): boolean {
  if (!header) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(header, "base64");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** Subscribes the store's order webhooks to this app (skipping ones that already exist). */
export async function registerWebhooks(admin: ShopifyAdmin): Promise<Array<{ topic: string; status: "created" | "exists" | "error"; message?: string }>> {
  if (!admin.config.publicUrl) throw new ShopifyAdminError("Set PUBLIC_URL (e.g. https://radiant-hope.up.railway.app) so Shopify knows where to send webhooks.");
  const uri = `${admin.config.publicUrl}/api/shopify/webhooks`;
  const existing = await admin.graphql<{ webhookSubscriptions: { nodes: Array<{ topic: string; uri: string }> } }>(
    "query { webhookSubscriptions(first: 100) { nodes { topic uri } } }",
  );
  const results: Array<{ topic: string; status: "created" | "exists" | "error"; message?: string }> = [];
  for (const topic of WEBHOOK_TOPICS) {
    if (existing.webhookSubscriptions.nodes.some((node) => node.topic === topic && node.uri === uri)) {
      results.push({ topic, status: "exists" });
      continue;
    }
    const created = await admin.graphql<{ webhookSubscriptionCreate: { userErrors: Array<{ message: string }> } }>(
      `#graphql
      mutation RadiantHopeWebhook($topic: WebhookSubscriptionTopic!, $webhookSubscription: WebhookSubscriptionInput!) {
        webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhookSubscription) {
          webhookSubscription { id }
          userErrors { field message }
        }
      }`,
      { topic, webhookSubscription: { uri, format: "JSON" } },
    );
    const errors = created.webhookSubscriptionCreate.userErrors;
    results.push(errors.length ? { topic, status: "error", message: errors.map((error) => error.message).join("; ") } : { topic, status: "created" });
  }
  return results;
}
