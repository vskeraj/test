import { test, expect } from "@playwright/test";

// Reset-password page frontend guard. These specs only verify client-side
// rendering/readiness behaviour — they never submit, so no real password
// reset occurs and no database write is performed.

test.describe("reset-password page", () => {
  test("shows an invalid-link message when token/email are missing", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByRole("heading", { name: /invalid reset link/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /request a new link/i })).toBeVisible();
    await expect(page.getByPlaceholder("New password", { exact: true })).toHaveCount(0);
  });

  test("renders the password form once token and email are present", async ({ page }) => {
    // Dummy, non-functional params — the form renders but is never submitted.
    await page.goto("/reset-password?token=dummy-token&email=example%40example.com");
    await expect(page.getByPlaceholder("New password", { exact: true })).toBeVisible();
    await expect(page.getByPlaceholder("Confirm new password")).toBeVisible();
    await expect(page.getByRole("button", { name: /reset password/i })).toBeEnabled();
  });
});
