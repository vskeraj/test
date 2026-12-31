import { defineConfig, configDefaults } from "vitest/config";
import { fileURLToPath } from "url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    // Don't scan Next.js build output or Playwright E2E specs (run via `playwright test`).
    exclude: [...configDefaults.exclude, ".next/**", "e2e/**"],
  },
});
