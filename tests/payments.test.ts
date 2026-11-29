import assert from "node:assert/strict";
import { test } from "node:test";
import { getPaymentReadiness, PaymentConfigurationError } from "../server/payments.js";

test("payment readiness fails closed for unconfigured and selected BanffPay", () => {
  for (const provider of ["", "unconfigured", "banffpay", "BANFFPAY"]) {
    const result = getPaymentReadiness(provider);
    assert.equal(result.available, false);
    assert.ok(result.requirements.length > 0);
    assert.equal(result.selectedProvider, provider.toLowerCase() === "banffpay" ? "banffpay" : "unconfigured");
  }
});

test("unknown provider configuration is an explicit error", () => {
  assert.throws(() => getPaymentReadiness("unknown"), PaymentConfigurationError);
});

test("Shopify checkout opens only when both Shopify connections are configured", () => {
  const unconfigured = getPaymentReadiness("shopify", {} as NodeJS.ProcessEnv);
  assert.equal(unconfigured.selectedProvider, "shopify");
  assert.equal(unconfigured.available, false);
  assert.ok(unconfigured.requirements.length >= 2);

  const storefrontOnly = getPaymentReadiness("shopify", {
    SHOPIFY_STORE_DOMAIN: "radiant-hope.myshopify.com",
    SHOPIFY_STOREFRONT_ACCESS_TOKEN: "public-token",
  } as unknown as NodeJS.ProcessEnv);
  assert.equal(storefrontOnly.available, false, "without Admin API access the catalogue cannot be synced");

  const ready = getPaymentReadiness("shopify", {
    SHOPIFY_STORE_DOMAIN: "radiant-hope.myshopify.com",
    SHOPIFY_STOREFRONT_ACCESS_TOKEN: "public-token",
    SHOPIFY_CLIENT_ID: "id",
    SHOPIFY_CLIENT_SECRET: "secret",
  } as unknown as NodeJS.ProcessEnv);
  assert.equal(ready.available, true);
  assert.deepEqual(ready.requirements, []);
});
