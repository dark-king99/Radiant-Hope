import { defineConfig } from "prisma/config";

const localDevelopmentUrl =
  "postgresql://radiant:local-only-change-me@127.0.0.1:5433/radiant_hope?schema=public";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? localDevelopmentUrl,
  },
});
