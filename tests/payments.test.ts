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
