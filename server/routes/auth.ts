import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { endSession, hashPassword, optionalAuth, startSession, verifyPassword } from "../auth.js";
import { prisma } from "../db.js";

const router = Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
  fullName: z.string().trim().min(2).max(120),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

router.get("/me", optionalAuth, (request, response) => {
  if (!request.user) {
    response.json({ user: null });
    return;
  }
  response.json({ user: request.user });
});

router.post("/register", loginLimiter, async (request, response) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      error: "Check your name, email, and password. Passwords must be at least 12 characters.",
      fields: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const passwordHash = await hashPassword(parsed.data.password);
  try {
    const user = await prisma.user.create({
      data: {
        email,
        fullName: parsed.data.fullName,
        passwordHash,
        role: "CUSTOMER",
      },
      select: { id: true, email: true, fullName: true, role: true },
    });
    await startSession(user.id, response);
    response.status(201).json({ user });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      response.status(409).json({ error: "An account with that email already exists." });
      return;
    }
    throw error;
  }
});

router.post("/login", loginLimiter, async (request, response) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Enter a valid email address and password." });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email.toLowerCase() },
  });
  if (
    !user ||
    user.disabledAt ||
    !(await verifyPassword(parsed.data.password, user.passwordHash))
  ) {
    response.status(401).json({ error: "Email or password is incorrect." });
    return;
  }

  await startSession(user.id, response);
  response.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    },
  });
});

router.post("/logout", async (request, response) => {
  await endSession(request, response);
  response.status(204).end();
});

router.post("/password-reset", (_request, response) => {
  response.status(503).json({
    error: "Password recovery is unavailable until store email delivery is configured.",
  });
});

export default router;
