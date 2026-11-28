import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "./db.js";

const scrypt = promisify(scryptCallback);
const SESSION_COOKIE = "rh_session";
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 30;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions() {
  return {
    httpOnly: true,
    maxAge: SESSION_DURATION_MS,
    path: "/",
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production" || process.env.SESSION_COOKIE_SECURE === "true",
  };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt.toString("hex")}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [saltHex, keyHex] = storedHash.split(":");
  if (!saltHex || !keyHex) return false;

  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(keyHex, "hex");
  if (salt.length !== 16 || expected.length !== 64) return false;

  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return timingSafeEqual(actual, expected);
}

export async function startSession(userId: string, response: Response): Promise<void> {
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.session.create({
    data: {
      id,
      tokenHash: hashToken(token),
      userId,
      expiresAt,
    },
  });

  response.cookie(SESSION_COOKIE, `${id}.${token}`, cookieOptions());
}

export async function endSession(request: Request, response: Response): Promise<void> {
  const value = request.cookies?.[SESSION_COOKIE];
  const [id] = typeof value === "string" ? value.split(".", 1) : [];

  if (id) {
    await prisma.session.deleteMany({ where: { id } });
  }

  response.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: undefined });
}

export async function optionalAuth(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const value = request.cookies?.[SESSION_COOKIE];
    if (typeof value !== "string") {
      next();
      return;
    }

    const separator = value.indexOf(".");
    if (separator <= 0) {
      response.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: undefined });
      next();
      return;
    }

    const id = value.slice(0, separator);
    const token = value.slice(separator + 1);
    const session = await prisma.session.findUnique({
      where: { id },
      include: { user: true },
    });

    if (
      !session ||
      session.expiresAt <= new Date() ||
      session.user.disabledAt ||
      !/^[a-f0-9]{64}$/.test(session.tokenHash)
    ) {
      if (session) await prisma.session.delete({ where: { id } });
      response.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: undefined });
      next();
      return;
    }

    const expected = Buffer.from(session.tokenHash, "hex");
    const actual = Buffer.from(hashToken(token), "hex");
    if (!timingSafeEqual(actual, expected)) {
      response.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: undefined });
      next();
      return;
    }

    request.user = {
      id: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      role: session.user.role,
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(request: Request, response: Response, next: NextFunction): void {
  if (!request.user) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  next();
}

export function requireSeller(request: Request, response: Response, next: NextFunction): void {
  if (!request.user) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  if (request.user.role !== "SELLER" && request.user.role !== "STAFF") {
    response.status(403).json({ error: "Seller access is required." });
    return;
  }
  next();
}

// SELLER is the business owner; STAFF are employees the owner has added.
export function requireOwner(request: Request, response: Response, next: NextFunction): void {
  if (!request.user) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  if (request.user.role !== "SELLER") {
    response.status(403).json({ error: "Only the store owner can do this." });
    return;
  }
  next();
}
