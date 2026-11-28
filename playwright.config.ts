import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests for the storefront, customer account and seller workspace.
 * Needs the database migrated and seeded (`npm run db:seed`, plus `npm run db:seed:demo`
 * for a catalogue) and OWNER_EMAIL / OWNER_PASSWORD in .env.
 * Run: npm run test:e2e
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3001",
    trace: "off",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:3001/api/health",
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 834, height: 1112 }, hasTouch: true }, testMatch: /responsive/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /responsive/ },
  ],
});
