import { test, expect } from "@playwright/test";

// Checkout & payment. The auth gate is database-independent and always runs.
// The full authenticated payment flow needs a seeded database, a test user,
// and Stripe test keys; it is skipped automatically when that env is absent so
// the suite stays green in environments without live infrastructure.

test.describe("checkout — authentication gate", () => {
  test("unauthenticated checkout redirects to login", async ({ page }) => {
    await page.goto("/checkout");
    await expect(page).toHaveURL(/\/login\?callbackUrl=.*checkout/);
  });

  test("unauthenticated checkout success page redirects to login", async ({ page }) => {
    await page.goto("/checkout/success");
    await expect(page).toHaveURL(/\/login/);
  });
});

const hasPaymentEnv =
  !!process.env.E2E_USER_EMAIL &&
  !!process.env.E2E_USER_PASSWORD &&
  !!process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

test.describe("checkout — authenticated payment flow", () => {
  test.skip(
    !hasPaymentEnv,
    "Requires E2E_USER_EMAIL, E2E_USER_PASSWORD, a seeded DB, and Stripe test keys."
  );

  test("a signed-in user can reach the Stripe payment step", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("Email").fill(process.env.E2E_USER_EMAIL!);
    await page.getByPlaceholder("Password").fill(process.env.E2E_USER_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/(dashboard|products|)$/);

    // Add the first catalogue item and proceed to checkout.
    await page.goto("/products");
    await page.getByRole("button", { name: /add to (cart|satchel)/i }).first().click();
    await page.goto("/checkout");

    // The Stripe Payment Element renders inside an iframe once the
    // PaymentIntent client secret is created server-side.
    const stripeFrame = page.frameLocator('iframe[name^="__privateStripeFrame"]').first();
    await expect(stripeFrame.locator("body")).toBeVisible({ timeout: 30_000 });
  });
});
