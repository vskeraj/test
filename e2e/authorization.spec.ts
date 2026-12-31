import { test, expect } from "@playwright/test";

// Authorization: guests keep access to cart/favorites, while account and admin
// areas are gated by middleware. Redirect behavior is database-independent.

test.describe("authorization — guest access", () => {
  test("guests can open the cart", async ({ page }) => {
    await page.goto("/cart");
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByRole("heading", { name: /your (cart is empty|satchel)/i })).toBeVisible();
  });

  test("guests can open favorites", async ({ page }) => {
    await page.goto("/favorites");
    await expect(page).toHaveURL(/\/favorites$/);
    await expect(page.getByRole("heading", { name: "Your Favorites" })).toBeVisible();
  });
});

test.describe("authorization — protected routes", () => {
  for (const path of ["/profile", "/dashboard"]) {
    test(`unauthenticated ${path} redirects to login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    });
  }

  test("unauthenticated admin access redirects to login", async ({ page }) => {
    await page.goto("/admin");
    // Unauthenticated users are sent to sign-in; the admin-role gate only
    // applies once a non-admin token is present.
    await expect(page).toHaveURL(/\/login/);
  });
});
