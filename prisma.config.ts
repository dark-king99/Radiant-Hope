import { defineConfig } from "prisma/config";

const localDevelopmentUrl =
  "postgresql://radiant:local-only-change-me@127.0.0.1:5433/radiant_hope?schema=public";

// Only local development may fall back to the docker-compose database. In production a
// missing DATABASE_URL must fail loudly, never silently target localhost.
const url = process.env.DATABASE_URL ?? (process.env.NODE_ENV === "production" ? undefined : localDevelopmentUrl);
if (!url) {
  throw new Error("DATABASE_URL is not set. On Railway set it on the app service to ${{Postgres.DATABASE_URL}}.");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url,
  },
});
