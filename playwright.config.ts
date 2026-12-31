import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3000);
const baseURL = `http://localhost:${PORT}`;

// E2E tests drive the real Next.js app. The webServer below boots `next dev`
// with the minimum env required for NextAuth to initialize. Auth/authorization
// specs exercise middleware redirects, which do not touch MongoDB; specs that
// need a database or Stripe are guarded and skip automatically when the
// corresponding env is absent.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      // Allow NextAuth to initialize; real secrets are provided via the
      // environment in CI/local runs and must never be committed.
      NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET ?? "e2e-test-secret-not-for-production",
      NEXTAUTH_URL: baseURL,
      MONGODB_URI: process.env.MONGODB_URI ?? "mongodb://localhost:27017/firefly-e2e",
    },
  },
});
