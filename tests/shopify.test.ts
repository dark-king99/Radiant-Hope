import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createShopifyClient,
  DEFAULT_SHOPIFY_API_VERSION,
  fetchShopifyProducts,
  readShopifyConfig,
  ShopifyRequestError,
} from "../server/shopify.js";

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;

test("Shopify is off when nothing is configured", () => {
  const { config, problem } = readShopifyConfig(env({}));
  assert.equal(config, null);
  assert.match(problem ?? "", /not configured/);
});

test("the store domain is normalised and validated", () => {
  const token = { SHOPIFY_STOREFRONT_ACCESS_TOKEN: "public-token" };
  for (const raw of ["radiant-hope.myshopify.com", "https://radiant-hope.myshopify.com/", "Radiant-Hope.myshopify.com/admin"]) {
    assert.equal(readShopifyConfig(env({ SHOPIFY_STORE_DOMAIN: raw, ...token })).config?.storeDomain, "radiant-hope.myshopify.com");
  }
  // The placeholder from the example snippet is rejected with a clear message.
  assert.match(readShopifyConfig(env({ SHOPIFY_STORE_DOMAIN: "://myshopify.com", ...token })).problem ?? "", /include your shop name/);
  assert.match(readShopifyConfig(env({ SHOPIFY_STORE_DOMAIN: "not a domain", ...token })).problem ?? "", /not a valid domain/);
  assert.match(readShopifyConfig(env({ SHOPIFY_STORE_DOMAIN: "radiant-hope.myshopify.com" })).problem ?? "", /Storefront token|SHOPIFY_STOREFRONT/);
});

test("the API version defaults to a current release and rejects malformed values", () => {
  const base = { SHOPIFY_STORE_DOMAIN: "radiant-hope.myshopify.com", SHOPIFY_STOREFRONT_ACCESS_TOKEN: "t" };
  assert.equal(readShopifyConfig(env(base)).config?.apiVersion, DEFAULT_SHOPIFY_API_VERSION);
  assert.equal(readShopifyConfig(env({ ...base, SHOPIFY_API_VERSION: "2026-07" })).config?.apiVersion, "2026-07");
  assert.match(readShopifyConfig(env({ ...base, SHOPIFY_API_VERSION: "2026-05" })).problem ?? "", /not a Shopify API version/);
});

test("a private token is preferred over a public one", () => {
  const { config } = readShopifyConfig(
    env({ SHOPIFY_STORE_DOMAIN: "radiant-hope.myshopify.com", SHOPIFY_STOREFRONT_ACCESS_TOKEN: "pub", SHOPIFY_STOREFRONT_PRIVATE_TOKEN: "priv" }),
  );
  assert.deepEqual(config?.token, { kind: "private", value: "priv" });
});

function fakeFetch(body: unknown, status = 200) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: { query: string; variables: unknown } }> = [];
  const fetchApi = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  };
  return { calls, fetchApi };
}

test("products are requested from the configured shop and mapped", async () => {
  const { calls, fetchApi } = fakeFetch({
    data: {
      products: {
        edges: [
          {
            node: {
              id: "gid://shopify/Product/1",
              handle: "linen-wrap-dress",
              title: "Linen wrap dress",
              description: "Washed linen.",
              availableForSale: true,
              onlineStoreUrl: "https://radiant-hope.myshopify.com/products/linen-wrap-dress",
              priceRange: { minVariantPrice: { amount: "48.0", currencyCode: "USD" } },
              images: { edges: [{ node: { url: "https://cdn.shopify.com/dress.jpg", altText: null, width: 1200, height: 1500 } }] },
            },
          },
        ],
      },
    },
  });
  const client = createShopifyClient(
    { storeDomain: "radiant-hope.myshopify.com", apiVersion: "2026-10", token: { kind: "public", value: "public-token" } },
    fetchApi,
  );
  const products = await fetchShopifyProducts(client, 5);
  assert.equal(calls[0].url, "https://radiant-hope.myshopify.com/api/2026-10/graphql.json");
  assert.equal(calls[0].headers["X-Shopify-Storefront-Access-Token"], "public-token");
  assert.deepEqual(calls[0].body.variables, { first: 5 });
  assert.match(calls[0].body.query, /products\(first: \$first/);
  assert.deepEqual(products, [
    {
      id: "gid://shopify/Product/1",
      handle: "linen-wrap-dress",
      title: "Linen wrap dress",
      description: "Washed linen.",
      availableForSale: true,
      url: "https://radiant-hope.myshopify.com/products/linen-wrap-dress",
      price: { amount: "48.0", currencyCode: "USD" },
      image: { url: "https://cdn.shopify.com/dress.jpg", alt: "Linen wrap dress", width: 1200, height: 1500 },
    },
  ]);
});

test("a private token is sent in Shopify's private header", async () => {
  const { calls, fetchApi } = fakeFetch({ data: { products: { edges: [] } } });
  const client = createShopifyClient(
    { storeDomain: "radiant-hope.myshopify.com", apiVersion: "2026-10", token: { kind: "private", value: "private-token" } },
    fetchApi,
  );
  assert.deepEqual(await fetchShopifyProducts(client), []);
  assert.equal(calls[0].headers["Shopify-Storefront-Private-Token"], "private-token");
  assert.equal(calls[0].headers["X-Shopify-Storefront-Access-Token"], undefined);
});

test("Shopify errors surface as ShopifyRequestError", async () => {
  const { fetchApi } = fakeFetch({ errors: [{ message: "Access denied" }] }, 401);
  const client = createShopifyClient(
    { storeDomain: "radiant-hope.myshopify.com", apiVersion: "2026-10", token: { kind: "public", value: "bad" } },
    fetchApi,
  );
  await assert.rejects(fetchShopifyProducts(client), ShopifyRequestError);
});
