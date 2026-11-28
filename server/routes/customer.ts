import { Router } from "express";
import { z } from "zod";
import { hashPassword, requireAuth, verifyPassword } from "../auth.js";
import { prisma } from "../db.js";

const router = Router();
router.use(requireAuth);

router.get("/orders", async (request, response) => {
  const orders = await prisma.order.findMany({
    where: { userId: request.user!.id },
    include: {
      items: {
        select: {
          productName: true,
          variantLabel: true,
          imageUrl: true,
          quantity: true,
          unitPriceCents: true,
          lineTotalCents: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  response.json({ orders });
});

router.get("/orders/:orderNumber", async (request, response) => {
  const order = await prisma.order.findFirst({
    where: { orderNumber: request.params.orderNumber, userId: request.user!.id },
    include: {
      items: true,
      events: { orderBy: { createdAt: "asc" }, select: { status: true, note: true, createdAt: true } },
      payment: { select: { status: true, amountCents: true, currency: true, verifiedAt: true } },
    },
  });
  if (!order) {
    response.status(404).json({ error: "Order not found." });
    return;
  }
  response.json({ order });
});

router.get("/wishlist", async (request, response) => {
  const wishlist = await prisma.wishlist.findUnique({
    where: { userId: request.user!.id },
    include: {
      items: {
        include: {
          product: {
            include: {
              category: { select: { name: true, slug: true } },
              images: { orderBy: { sortOrder: "asc" }, take: 1 },
              variants: { select: { stockQuantity: true, reservedQuantity: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  response.json({ wishlist: wishlist?.items ?? [] });
});

router.post("/wishlist/:productId", async (request, response) => {
  const product = await prisma.product.findFirst({
    where: { id: request.params.productId, status: "PUBLISHED" },
    select: { id: true },
  });
  if (!product) {
    response.status(404).json({ error: "Product not found." });
    return;
  }

  const wishlist = await prisma.wishlist.upsert({
    where: { userId: request.user!.id },
    create: { userId: request.user!.id },
    update: {},
  });
  const item = await prisma.wishlistItem.upsert({
    where: { wishlistId_productId: { wishlistId: wishlist.id, productId: product.id } },
    create: { wishlistId: wishlist.id, productId: product.id },
    update: {},
  });
  response.status(201).json({ item });
});

router.delete("/wishlist/:productId", async (request, response) => {
  const wishlist = await prisma.wishlist.findUnique({ where: { userId: request.user!.id } });
  if (wishlist) {
    await prisma.wishlistItem.deleteMany({
      where: { wishlistId: wishlist.id, productId: request.params.productId },
    });
  }
  response.status(204).end();
});

const reviewSchema = z.object({
  productId: z.string().uuid(),
  orderNumber: z.string().trim().min(4).max(40),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  body: z.string().trim().min(10).max(3000),
});

router.get("/reviews", async (request, response) => {
  const reviews = await prisma.review.findMany({
    where: { userId: request.user!.id },
    include: {
      product: { select: { name: true, slug: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  response.json({ reviews });
});

router.post("/reviews", async (request, response) => {
  const parsed = reviewSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a rating and a review of at least 10 characters." });
    return;
  }

  const orderItem = await prisma.orderItem.findFirst({
    where: {
      productId: parsed.data.productId,
      order: {
        orderNumber: parsed.data.orderNumber,
        userId: request.user!.id,
        paymentStatus: "SUCCEEDED",
        status: { notIn: ["CANCELLED", "REFUNDED"] },
      },
    },
    select: { orderId: true },
  });
  if (!orderItem) {
    response.status(403).json({ error: "Reviews are available only for products in a paid order on your account." });
    return;
  }

  const review = await prisma.review.create({
    data: {
      productId: parsed.data.productId,
      userId: request.user!.id,
      orderId: orderItem.orderId,
      rating: parsed.data.rating,
      title: parsed.data.title,
      body: parsed.data.body,
      verifiedPurchase: true,
      status: "PENDING",
    },
  });
  response.status(201).json({ review });
});

router.get("/notifications", async (request, response) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: request.user!.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  response.json({ notifications });
});

router.patch("/notifications/:id/read", async (request, response) => {
  const result = await prisma.notification.updateMany({
    where: { id: request.params.id, userId: request.user!.id },
    data: { readAt: new Date() },
  });
  if (!result.count) {
    response.status(404).json({ error: "Notification not found." });
    return;
  }
  response.status(204).end();
});

const addressSchema = z.object({
  label: z.string().trim().max(60).optional(),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional(),
  countryCode: z.string().trim().length(2),
  country: z.string().trim().min(2).max(100),
  city: z.string().trim().min(1).max(100),
  addressLine1: z.string().trim().min(2).max(200),
  addressLine2: z.string().trim().max(200).optional(),
  postalCode: z.string().trim().max(24).optional(),
  deliveryInstructions: z.string().trim().max(500).optional(),
  isDefault: z.boolean().optional(),
});

router.get("/addresses", async (request, response) => {
  const addresses = await prisma.address.findMany({
    where: { userId: request.user!.id },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
  response.json({ addresses });
});

router.post("/addresses", async (request, response) => {
  const parsed = addressSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Check the required delivery address fields.", fields: parsed.error.flatten().fieldErrors });
    return;
  }

  const address = await prisma.$transaction(async (transaction) => {
    if (parsed.data.isDefault) {
      await transaction.address.updateMany({
        where: { userId: request.user!.id },
        data: { isDefault: false },
      });
    }
    return transaction.address.create({
      data: { ...parsed.data, userId: request.user!.id },
    });
  });
  response.status(201).json({ address });
});

router.delete("/addresses/:id", async (request, response) => {
  const result = await prisma.address.deleteMany({
    where: { id: request.params.id, userId: request.user!.id },
  });
  if (!result.count) {
    response.status(404).json({ error: "Address not found." });
    return;
  }
  response.status(204).end();
});

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional(),
});

router.get("/profile", async (request, response) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: request.user!.id },
    select: { email: true, fullName: true, phone: true, createdAt: true },
  });
  response.json({ profile: user });
});

router.patch("/profile", async (request, response) => {
  const parsed = profileSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter your name (2–120 characters) and a valid phone number." });
    return;
  }
  const user = await prisma.user.update({
    where: { id: request.user!.id },
    data: { fullName: parsed.data.fullName, phone: parsed.data.phone || null },
    select: { email: true, fullName: true, phone: true, createdAt: true },
  });
  response.json({ profile: user });
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
});

/** Changes the password and signs out every other session for this account. */
router.post("/password", async (request, response) => {
  const parsed = passwordSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "New passwords must be 12–128 characters." });
    return;
  }
  const user = await prisma.user.findUniqueOrThrow({ where: { id: request.user!.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
    response.status(400).json({ error: "Your current password is not correct." });
    return;
  }
  const currentSessionId = String(request.cookies?.rh_session ?? "").split(".")[0];
  await prisma.$transaction([
    prisma.user.update({ where: { id: request.user!.id }, data: { passwordHash: await hashPassword(parsed.data.newPassword) } }),
    prisma.session.deleteMany({ where: { userId: request.user!.id, id: { not: currentSessionId } } }),
  ]);
  response.json({ updated: true });
});

export default router;
