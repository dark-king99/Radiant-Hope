import type { Request } from "express";
import { readShopifyConfig } from "./shopify.js";
import { readAdminConfig } from "./shopifyAdmin.js";

export type PaymentStartInput = {
  orderId: string;
  amountCents: number;
  currency: string;
  customerEmail: string;
  returnUrl: string;
};

export type PaymentStartResult = {
  providerReference: string;
  redirectUrl: string;
};

export interface PaymentProvider {
  readonly id: string;
  start(input: PaymentStartInput): Promise<PaymentStartResult>;
  verifyWebhook(request: Request): Promise<{
    eventId: string;
    orderId: string;
    status: "SUCCEEDED" | "FAILED" | "REFUNDED";
    amountCents: number;
    currency: string;
  }>;
}

export class PaymentConfigurationError extends Error {
  constructor(message = "Online payments are not configured.") {
    super(message);
    this.name = "PaymentConfigurationError";
  }
}

export type PaymentReadiness = {
  selectedProvider: "unconfigured" | "banffpay" | "shopify";
  available: boolean;
  requirements: string[];
};

export function getPaymentReadiness(provider = process.env.PAYMENT_PROVIDER, env: NodeJS.ProcessEnv = process.env): PaymentReadiness {
  const selected = provider?.trim().toLowerCase() || "unconfigured";
  if (selected === "shopify") {
    // Shopify checkout: the Storefront API creates the cart, the Admin API keeps the
    // catalogue in Shopify, and Shopify (Shopify Payments) takes the payment.
    const requirements = [readShopifyConfig(env).problem, readAdminConfig(env).problem].filter((problem): problem is string => Boolean(problem));
    return { selectedProvider: "shopify", available: requirements.length === 0, requirements };
  }
  if (selected === "unconfigured") {
    return {
      selectedProvider: "unconfigured",
      available: false,
      requirements: ["A physical-goods-capable payment provider has not been configured and verified."],
    };
  }
  if (selected === "banffpay") {
    return {
      selectedProvider: "banffpay",
      available: false,
      requirements: [
        "BanffPay merchant eligibility, payment methods, and settlement arrangements must be confirmed.",
        "BanffPay's official merchant API and payment verification integration are not configured.",
      ],
    };
  }
  throw new PaymentConfigurationError("Unsupported PAYMENT_PROVIDER configuration.");
}

export function getPaymentProvider(): PaymentProvider {
  const readiness = getPaymentReadiness();
  throw new PaymentConfigurationError(readiness.requirements.join(" "));
}
