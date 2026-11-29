import { createHash, randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "../db.js";

const router = Router();
const GUEST_CART_COOKIE = "rh_guest_cart";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function setGuestCookie(response: Response, token: string): void {
  response.cookie(GUEST_CART_COOKIE, token, {
    httpOnly: true,
    maxAge: 1000 * 60 * 60 * 24 * 30,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" || process.env.SESSION_COOKIE_SECURE === "true",
  });
}

export async function getCart(request: Request, response: Response) {
  const rawGuestToken = request.cookies?.[GUEST_CART_COOKIE];

  if (request.user) {
    const userCart = await prisma.cart.upsert({
      where: { userId: request.user.id },
      create: { userId: request.user.id },
      update: {},
    });

    if (typeof rawGuestToken === "string") {
      const guestCart = await prisma.cart.findUnique({
        where: { guestTokenHash: hashToken(rawGuestToken) },
        include: { items: true },
      });

      if (guestCart && guestCart.id !== userCart.id) {
        await prisma.$transaction(async (transaction) => {
          for (const item of guestCart.items) {
            await transaction.cartItem.upsert({
              where: { cartId_variantId: { cartId: userCart.id, variantId: item.variantId } },
              create: {
                cartId: userCart.id,
                productId: item.productId,
                variantId: item.variantId,
                quantity: item.quantity,
              },
              update: { quantity: { increment: item.quantity } },
            });
          }
          await transaction.cart.delete({ where: { id: guestCart.id } });
        });
      }

      response.clearCookie(GUEST_CART_COOKIE, { path: "/" });
    }

    return userCart;
  }

  if (typeof rawGuestToken === "string" && rawGuestToken.length >= 32) {
    const existing = await prisma.cart.findUnique({
      where: { guestTokenHash: hashToken(rawGuestToken) },
    });
    if (existing) return existing;
  }

  const token = randomBytes(32).toString("base64url");
  setGuestCookie(response, token);
  return prisma.cart.create({ data: { guestTokenHash: hashToken(token) } });
}

const itemSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
});

router.get("/", async (request, response) => {
  const cart = await getCart(request, response);
  const items = await prisma.cartItem.findMany({
    where: { cartId: cart.id },
    include: {
      // Never send seller-only fields (cost price) to shoppers.
      product: {
        omit: { costCents: true },
        include: { images: { orderBy: { sortOrder: "asc" }, take: 1 }, category: { select: { name: true, slug: true } } },
      },
      variant: true,
    },
    orderBy: { createdAt: "asc" },
  });
  const subtotalCents = items.reduce((sum, item) => {
    return sum + (item.variant.priceCents ?? item.product.priceCents) * item.quantity;
  }, 0);

  response.json({ items, subtotalCents, currency: items[0]?.product.currency ?? null });
});

router.post("/items", async (request, response) => {
  const parsed = itemSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Choose a valid product option and quantity." });
    return;
  }

  const cart = await getCart(request, response);
  const variant = await prisma.productVariant.findFirst({
    where: {
      id: parsed.data.variantId,
      product: { status: "PUBLISHED" },
    },
    include: { product: true },
  });
  if (!variant) {
    response.status(404).json({ error: "This product option is not available." });
    return;
  }

  const existing = await prisma.cartItem.findUnique({
    where: { cartId_variantId: { cartId: cart.id, variantId: variant.id } },
    select: { quantity: true },
  });
  const nextQuantity = (existing?.quantity ?? 0) + parsed.data.quantity;
  const available = Math.max(0, variant.stockQuantity - variant.reservedQuantity);
  if (nextQuantity > available) {
    response.status(409).json({ error: available ? `Only ${available} available.` : "This option is out of stock." });
    return;
  }

  const item = await prisma.cartItem.upsert({
    where: { cartId_variantId: { cartId: cart.id, variantId: variant.id } },
    create: {
      cartId: cart.id,
      productId: variant.productId,
      variantId: variant.id,
      quantity: parsed.data.quantity,
    },
    update: { quantity: { increment: parsed.data.quantity } },
  });
  response.status(201).json({ item });
});

router.patch("/items/:variantId", async (request, response) => {
  const parsed = z.object({ quantity: z.number().int().min(1).max(99) }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Quantity must be between 1 and 99." });
    return;
  }

  const cart = await getCart(request, response);
  const item = await prisma.cartItem.findFirst({
    where: { cartId: cart.id, variantId: request.params.variantId },
    include: { variant: true },
  });
  if (!item) {
    response.status(404).json({ error: "Cart item not found." });
    return;
  }

  const available = Math.max(0, item.variant.stockQuantity - item.variant.reservedQuantity);
  if (parsed.data.quantity > available) {
    response.status(409).json({ error: available ? `Only ${available} available.` : "This option is out of stock." });
    return;
  }

  const updated = await prisma.cartItem.update({
    where: { id: item.id },
    data: { quantity: parsed.data.quantity },
  });
  response.json({ item: updated });
});

router.delete("/items/:variantId", async (request, response) => {
  const cart = await getCart(request, response);
  await prisma.cartItem.deleteMany({
    where: { cartId: cart.id, variantId: request.params.variantId },
  });
  response.status(204).end();
});

export default router;
