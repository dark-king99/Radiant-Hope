import express, { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";

/**
 * Product photos uploaded from the seller's device.
 *
 * Railway (and most container hosts) replace the disk on every deploy, so photos are
 * stored in Postgres and served from /media/<id>.<ext>. That address is on the site's
 * own domain, so the storefront shows it and Shopify can download it during sync.
 */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const kinds = [
  { type: "image/jpeg", extension: "jpg", matches: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: "image/png", extension: "png", matches: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { type: "image/webp", extension: "webp", matches: (b: Buffer) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
  { type: "image/gif", extension: "gif", matches: (b: Buffer) => /^GIF8[79]a$/.test(b.subarray(0, 6).toString("latin1")) },
];

/** Identifies the image from its bytes, never from the name or header the browser sent. */
export function detectImage(bytes: Buffer) {
  return kinds.find((kind) => bytes.length > 12 && kind.matches(bytes)) ?? null;
}

/** POST (seller only): raw image bytes in the body → { url }. */
export const mediaUploadRouter = Router();

mediaUploadRouter.post(
  "/media",
  express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
  async (request: Request, response: Response) => {
    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    if (!bytes.length) {
      response.status(400).json({ error: "Choose a photo to upload." });
      return;
    }
    const kind = detectImage(bytes);
    if (!kind) {
      response.status(415).json({
        error: "That file isn't a JPEG, PNG, WebP or GIF photo. iPhone HEIC photos: export or share them as JPEG first.",
      });
      return;
    }
    const file = await prisma.mediaFile.create({
      data: { contentType: kind.type, extension: kind.extension, size: bytes.length, bytes, uploadedById: request.user?.id ?? null },
      select: { id: true, extension: true },
    });
    response.status(201).json({ url: `/media/${file.id}.${file.extension}` });
  },
);

/** GET /media/<id>.<ext> — public, cached for a year (a new upload always gets a new address). */
export async function serveMedia(request: Request, response: Response): Promise<void> {
  const match = /^([a-z0-9]{10,40})\.(jpg|png|webp|gif)$/.exec(String(request.params.file ?? ""));
  const file = match
    ? await prisma.mediaFile.findUnique({ where: { id: match[1] }, select: { contentType: true, extension: true, bytes: true } })
    : null;
  if (!file || file.extension !== match?.[2]) {
    response.status(404).type("text/plain").send("Not found");
    return;
  }
  response.setHeader("Content-Type", file.contentType);
  response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  response.setHeader("Content-Disposition", "inline");
  // Shopify downloads these during sync; allow other origins to load them too.
  response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  response.end(Buffer.from(file.bytes));
}
