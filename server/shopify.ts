import { createStorefrontApiClient, type StorefrontApiClient } from "@shopify/storefront-api-client";

type CustomFetchApi = NonNullable<Parameters<typeof createStorefrontApiClient>[0]["customFetchApi"]>;

/**
 * Shopify Storefront API — configured from environment variables, used only on the server.
 *
 *   SHOPIFY_STORE_DOMAIN               your-store.myshopify.com (required)
 *   SHOPIFY_STOREFRONT_PRIVATE_TOKEN   private Storefront token (preferred on a server), or
 *   SHOPIFY_STOREFRONT_ACCESS_TOKEN    public Storefront access token
 *   SHOPIFY_API_VERSION                optional, defaults to DEFAULT_SHOPIFY_API_VERSION
 *
 * Calls are made by the server so the token never ships in the browser bundle and the
 * storefront's Content-Security-Policy (connect-src 'self') stays unchanged.
 * When the variables are absent the integration is simply off.
 */

/** Shopify releases quarterly and supports each version for ~12 months. */
export const DEFAULT_SHOPIFY_API_VERSION = "2026-10";

export type ShopifyConfig = {
  storeDomain: string;
  apiVersion: string;
  token: { kind: "private" | "public"; value: string };
};

/** Reads and validates the configuration; `problem` explains anything that is wrong. */
export function readShopifyConfig(env: NodeJS.ProcessEnv = process.env): { config: ShopifyConfig | null; problem: string | null } {
  const rawDomain = env.SHOPIFY_STORE_DOMAIN?.trim();
  const privateToken = env.SHOPIFY_STOREFRONT_PRIVATE_TOKEN?.trim();
  const publicToken = env.SHOPIFY_STOREFRONT_ACCESS_TOKEN?.trim();
  if (!rawDomain && !privateToken && !publicToken) {
    return { config: null, problem: "Shopify is not configured (set SHOPIFY_STORE_DOMAIN and a Storefront token)." };
  }
  if (!rawDomain) return { config: null, problem: "SHOPIFY_STORE_DOMAIN is not set (e.g. your-store.myshopify.com)." };

  // Accept "your-store.myshopify.com", "https://your-store.myshopify.com/" and similar.
  const storeDomain = rawDomain.replace(/^[a-z]*:?\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(storeDomain)) {
    return { config: null, problem: `SHOPIFY_STORE_DOMAIN "${rawDomain}" is not a valid domain (e.g. your-store.myshopify.com).` };
  }
  if (storeDomain === "myshopify.com") {
    return { config: null, problem: 'SHOPIFY_STORE_DOMAIN must include your shop name, e.g. "your-store.myshopify.com".' };
  }
  if (!privateToken && !publicToken) {
    return { config: null, problem: "Set SHOPIFY_STOREFRONT_PRIVATE_TOKEN (preferred) or SHOPIFY_STOREFRONT_ACCESS_TOKEN." };
  }
  const apiVersion = env.SHOPIFY_API_VERSION?.trim() || DEFAULT_SHOPIFY_API_VERSION;
  if (!/^(\d{4}-(01|04|07|10)|unstable)$/.test(apiVersion)) {
    return { config: null, problem: `SHOPIFY_API_VERSION "${apiVersion}" is not a Shopify API version (YYYY-01/04/07/10).` };
  }
  return {
    config: {
      storeDomain,
      apiVersion,
      token: privateToken ? { kind: "private", value: privateToken } : { kind: "public", value: publicToken! },
    },
    problem: null,
  };
}

export function createShopifyClient(config: ShopifyConfig, customFetchApi?: CustomFetchApi): StorefrontApiClient {
  return createStorefrontApiClient({
    storeDomain: config.storeDomain,
    apiVersion: config.apiVersion,
    ...(config.token.kind === "private" ? { privateAccessToken: config.token.value } : { publicAccessToken: config.token.value }),
    clientName: "radiant-hope-store",
    retries: 1,
    customFetchApi,
    logger: (log) => {
      if (log.type === "Unsupported_Api_Version") {
        console.warn(
          `[shopify] API version ${config.apiVersion} is not currently supported by Shopify; ` +
            `set SHOPIFY_API_VERSION to one of: ${(log.content as { supportedApiVersions: string[] }).supportedApiVersions.join(", ")}`,
        );
      }
    },
  });
}

let cached: { key: string; client: StorefrontApiClient } | null = null;

/** The configured client, or null when Shopify is not configured. */
export function getShopifyClient(): StorefrontApiClient | null {
  const { config } = readShopifyConfig();
  if (!config) return null;
  const key = `${config.storeDomain}|${config.apiVersion}|${config.token.kind}|${config.token.value}`;
  if (cached?.key !== key) cached = { key, client: createShopifyClient(config) };
  return cached.client;
}

/* ---------------------------------------------------------------------------------- */

export const PRODUCTS_QUERY = `#graphql
  query getProducts($first: Int!) {
    products(first: $first, sortKey: UPDATED_AT, reverse: true) {
      edges {
        node {
          id
          handle
          title
          description
          availableForSale
          onlineStoreUrl
          priceRange { minVariantPrice { amount currencyCode } }
          images(first: 1) { edges { node { url altText width height } } }
        }
      }
    }
  }
`;

type ProductsResponse = {
  products: {
    edges: Array<{
      node: {
        id: string;
        handle: string;
        title: string;
        description: string;
        availableForSale: boolean;
        onlineStoreUrl: string | null;
        priceRange: { minVariantPrice: { amount: string; currencyCode: string } };
        images: { edges: Array<{ node: { url: string; altText: string | null; width: number | null; height: number | null } }> };
      };
    }>;
  };
};

export type ShopifyProduct = {
  id: string;
  handle: string;
  title: string;
  description: string;
  availableForSale: boolean;
  url: string | null;
  price: { amount: string; currencyCode: string };
  image: { url: string; alt: string; width: number | null; height: number | null } | null;
};

export class ShopifyRequestError extends Error {
  constructor(message: string, readonly details?: unknown) {
    super(message);
    this.name = "ShopifyRequestError";
  }
}

/** Runs the products query and returns a flat, storefront-friendly shape. */
export async function fetchShopifyProducts(client: StorefrontApiClient, first = 10): Promise<ShopifyProduct[]> {
  const { data, errors } = await client.request<ProductsResponse>(PRODUCTS_QUERY, { variables: { first } });
  if (errors) {
    throw new ShopifyRequestError(errors.message ?? "The Shopify Storefront API request failed.", {
      status: errors.networkStatusCode,
      graphQLErrors: errors.graphQLErrors,
    });
  }
  return (data?.products.edges ?? []).map(({ node }) => {
    const image = node.images.edges[0]?.node;
    return {
      id: node.id,
      handle: node.handle,
      title: node.title,
      description: node.description,
      availableForSale: node.availableForSale,
      url: node.onlineStoreUrl,
      price: node.priceRange.minVariantPrice,
      image: image ? { url: image.url, alt: image.altText ?? node.title, width: image.width, height: image.height } : null,
    };
  });
}
