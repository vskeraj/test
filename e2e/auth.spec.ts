import { test, expect } from "@playwright/test";

// Authentication: the public auth pages render and unauthenticated users are
// sent to the sign-in page when they request an authenticated-only route.
// These specs exercise NextAuth middleware and do not require a database.

test.describe("authentication", () => {
  test("login page renders the sign-in form", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByPlaceholder("Email")).toBeVisible();
    await expect(page.getByPlaceholder("Password")).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
  });

  test("register page renders the account-creation form", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "Create an account" })).toBeVisible();
    await expect(page.getByRole("button", { name: /create account/i })).toBeVisible();
  });

  test("unauthenticated dashboard access redirects to login with callbackUrl", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?callbackUrl=.*dashboard/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });

  test("submitting invalid credentials keeps the user on the login page", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("Email").fill("nobody@example.com");
    await page.getByPlaceholder("Password").fill("wrong-password");
    await page.getByRole("button", { name: /sign in/i }).click();
    // NextAuth rejects the credentials; the app surfaces an error and stays on /login.
    await expect(page).toHaveURL(/\/login/);
  });
});
