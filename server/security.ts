import type { NextFunction, Request, Response } from "express";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function enforceSameOrigin(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (SAFE_METHODS.has(request.method)) {
    next();
    return;
  }

  const origin = request.get("origin");
  if (!origin) {
    next();
    return;
  }

  try {
    const originUrl = new URL(origin);
    const requestHost = request.get("host");
    const forwardedProto = request.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const requestProto = forwardedProto ?? (request.secure ? "https" : "http");

    if (originUrl.host !== requestHost || originUrl.protocol !== `${requestProto}:`) {
      response.status(403).json({ error: "Cross-origin request rejected." });
      return;
    }
  } catch {
    response.status(403).json({ error: "Invalid request origin." });
    return;
  }

  next();
}
