import { Router } from "express";
import { prisma } from "../db.js";
import { getPaymentReadiness } from "../payments.js";

const router = Router();

async function unavailableRequirements() {
  const [currency, shipping] = await Promise.all([
    prisma.storeSetting.findUnique({ where: { key: "currency" }, select: { value: true } }),
    prisma.storeSetting.findUnique({ where: { key: "shipping" }, select: { value: true } }),
  ]);
  const requirements: string[] = [];

  if (!process.env.STORE_CURRENCY && !currency) {
    requirements.push("Store currency has not been configured.");
  }
  if (!shipping) {
    requirements.push("Shipping regions and rates have not been configured.");
  }
  requirements.push(...getPaymentReadiness().requirements);

  return requirements;
}

router.get("/status", async (_request, response) => {
  const requirements = await unavailableRequirements();
  response.json({
    available: false,
    requirements,
    message: "Checkout is not available until the store's market, delivery, and payment settings are confirmed.",
  });
});

router.post("/", async (_request, response) => {
  const requirements = await unavailableRequirements();
  response.status(503).json({
    error: "Checkout is currently unavailable.",
    requirements,
  });
});

export default router;
