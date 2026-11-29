import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import compression from "compression";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import path from "node:path";
import { optionalAuth } from "./auth.js";
import { databaseTarget, explainDatabaseError, isDatabaseUnavailable, prisma, schemaIsReady, waitForDatabase } from "./db.js";
import { enforceSameOrigin } from "./security.js";
import authRoutes from "./routes/auth.js";
import cartRoutes from "./routes/cart.js";
import checkoutRoutes from "./routes/checkout.js";
import customerRoutes from "./routes/customer.js";
import sellerRoutes from "./routes/seller.js";
import shopifyRoutes from "./routes/shopify.js";
import { shopifyWebhookHandler } from "./routes/shopifyWebhooks.js";
import storeRoutes from "./routes/store.js";
import { serveMedia } from "./media.js";

const root = path.resolve(process.cwd());
const port = Number(process.env.PORT ?? 3001);
const production = process.env.NODE_ENV === "production";
// Hosted platforms (Railway) route traffic to the container, so production listens on
// every interface; local development stays on loopback.
const host = process.env.HOST ?? (production ? "0.0.0.0" : "127.0.0.1");

export async function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", production ? 1 : false);
  app.use(
    helmet({
      contentSecurityPolicy: production
        ? {
            directives: {
              defaultSrc: ["'self'"],
              baseUri: ["'self'"],
              connectSrc: ["'self'"],
              fontSrc: ["'self'", "data:"],
              formAction: ["'self'"],
              frameAncestors: ["'none'"],
              imgSrc: ["'self'", "https:", "data:"],
              objectSrc: ["'none'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              upgradeInsecureRequests: [],
            },
          }
        : false,
      hsts: production ? undefined : false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(compression());
  // Shopify webhooks are signed over the raw body, so they are read before JSON parsing.
  app.post("/api/shopify/webhooks", express.raw({ type: () => true, limit: "5mb" }), (request, response, next) => {
    shopifyWebhookHandler(request, response).catch(next);
  });
  // Uploaded product photos (stored in the database; see server/media.ts).
  app.get("/media/:file", (request, response, next) => {
    serveMedia(request, response).catch(next);
  });
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use("/api", enforceSameOrigin);
  app.use("/api", optionalAuth);

  app.get("/api/health", async (_request, response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      response.json({ status: "ok", database: "connected" });
    } catch (error) {
      console.error(`[health] ${explainDatabaseError(error)}`);
      response.status(503).json({ status: "unavailable", database: "unreachable" });
    }
  });
  app.use("/api/auth", authRoutes);
  app.use("/api", storeRoutes);
  app.use("/api/cart", cartRoutes);
  app.use("/api/checkout", checkoutRoutes);
  app.use("/api/customer", customerRoutes);
  app.use("/api/seller", sellerRoutes);
  app.use("/api/shopify", shopifyRoutes);

  app.use("/api", (_request, response) => {
    response.status(404).json({ error: "API endpoint not found." });
  });

  if (production) {
    const dist = path.resolve(root, "dist");
    // Vite's hashed bundles never change, so they can be cached for a year; photographs
    // for a day; the HTML shell is always revalidated so a deploy is picked up at once.
    app.use("/assets", express.static(path.join(dist, "assets"), { index: false, immutable: true, maxAge: "1y" }));
    app.use(express.static(dist, { index: false, maxAge: "1d" }));
    app.use((request, response, next) => {
      if ((request.method !== "GET" && request.method !== "HEAD") || request.path.startsWith("/api/")) {
        next();
        return;
      }
      response.setHeader("Cache-Control", "no-cache");
      response.sendFile(path.join(dist, "index.html"));
    });
  } else {
    // Loaded only in development: Vite is a dev dependency and is absent from the production image.
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: path.resolve(root, "vite.config.ts"),
      root,
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const errors: ErrorRequestHandler = (error, _request, response, _next) => {
    if (isDatabaseUnavailable(error)) {
      console.error(`Request failed: ${explainDatabaseError(error)}`);
      if (!response.headersSent) {
        response.status(503).json({ error: "The store is briefly unavailable. Please try again in a moment." });
      }
      return;
    }
    if (error?.type === "entity.too.large") {
      if (!response.headersSent) response.status(413).json({ error: "That file is too large. Photos can be up to 10 MB." });
      return;
    }
    console.error("Request failed:", error);
    if (response.headersSent) return;
    response.status(500).json({ error: "The request could not be completed." });
  };
  app.use(errors);
  return app;
}

const entrypoint = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (
  entrypoint === path.resolve(root, "server/index.ts") ||
  entrypoint === path.resolve(root, "dist-server/server/index.js")
) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid TCP port.");
  }
  // Fail the deploy loudly (Railway keeps the previous version live) instead of serving
  // every request with a 500 when the database is unreachable.
  console.log(`[database] connecting to ${databaseTarget().label}`);
  if (!(await waitForDatabase())) {
    console.error("[database] giving up: the server will not start without its database.");
    process.exit(1);
  }
  if (!(await schemaIsReady())) {
    console.error(
      "[database] connected, but the tables do not exist: migrations have not been applied to this database.\n" +
        "  Start the app with `npm start` (it applies migrations first) rather than running dist-server/server/index.js directly; or run `npm run db:release` against this DATABASE_URL.",
    );
    process.exit(1);
  }
  console.log("[database] connected; schema is up to date");
  const app = await createApp();
  const server = app.listen(port, host, () => {
    console.log(`Radiant Hope Store listening on http://${host}:${port}${production ? " (production)" : ""}`);
  });

  const shutdown = () => {
    server.close(() => {
      void prisma.$disconnect().finally(() => process.exit(0));
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
