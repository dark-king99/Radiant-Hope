import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The storefront reads no environment variables. Keeping Vite away from the
  // server's .env means its NODE_ENV=development can never put React's development
  // build into production, and no server setting can leak into the browser bundle.
  envDir: fileURLToPath(new URL("./src/env", import.meta.url)),
});
