import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { createServer as createViteServer } from "vite";
import path from "node:path";
import { optionalAuth } from "./auth.js";
import { prisma } from "./db.js";
import { enforceSameOrigin } from "./security.js";
import authRoutes from "./routes/auth.js";
import cartRoutes from "./routes/cart.js";
import checkoutRoutes from "./routes/checkout.js";
import customerRoutes from "./routes/customer.js";
import sellerRoutes from "./routes/seller.js";
import storeRoutes from "./routes/store.js";

const root = path.resolve(process.cwd());
const port = Number(process.env.PORT ?? 3001);
const production = process.env.NODE_ENV === "production";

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
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use("/api", enforceSameOrigin);
  app.use("/api", optionalAuth);

  app.get("/api/health", async (_request, response) => {
    await prisma.$queryRaw`SELECT 1`;
    response.json({ status: "ok", database: "connected" });
  });
  app.use("/api/auth", authRoutes);
  app.use("/api", storeRoutes);
  app.use("/api/cart", cartRoutes);
  app.use("/api/checkout", checkoutRoutes);
  app.use("/api/customer", customerRoutes);
  app.use("/api/seller", sellerRoutes);

  app.use("/api", (_request, response) => {
    response.status(404).json({ error: "API endpoint not found." });
  });

  if (production) {
    const dist = path.resolve(root, "dist");
    app.use(express.static(dist, { index: false, maxAge: "1h" }));
    app.use((request, response, next) => {
      if (request.method !== "GET" || request.path.startsWith("/api/")) {
        next();
        return;
      }
      response.sendFile(path.join(dist, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      configFile: path.resolve(root, "vite.config.ts"),
      root,
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const errors: ErrorRequestHandler = (error, _request, response, _next) => {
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
  const app = await createApp();
  const server = app.listen(port, "127.0.0.1", () => {
    console.log(`Radiant Hope Store listening on http://127.0.0.1:${port}`);
  });

  const shutdown = () => {
    server.close(() => {
      void prisma.$disconnect().finally(() => process.exit(0));
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
