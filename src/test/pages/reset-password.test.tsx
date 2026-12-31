import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// Mutable router stub driven per-test.
const mockRouter = { isReady: false, query: {} as Record<string, string> };
vi.mock("next/router", () => ({ useRouter: () => mockRouter }));

// Keep the test focused on the page logic — stub layout + links.
vi.mock("@/components/Header", () => ({ default: () => <header /> }));
vi.mock("@/components/Footer", () => ({ default: () => <footer /> }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import ResetPassword from "@/pages/reset-password";

const VALID_QUERY = { token: "a-valid-token", email: "user@example.com" };

function fillForm(password: string, confirm: string) {
  fireEvent.change(screen.getByPlaceholderText("New password"), { target: { value: password } });
  fireEvent.change(screen.getByPlaceholderText("Confirm new password"), { target: { value: confirm } });
}

describe("ResetPassword page", () => {
  beforeEach(() => {
    mockRouter.isReady = false;
    mockRouter.query = {};
    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a loading state and no form while the router is not ready", () => {
    mockRouter.isReady = false;
    mockRouter.query = VALID_QUERY;
    render(<ResetPassword />);

    expect(screen.getByText(/preparing your reset link/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("New password")).not.toBeInTheDocument();
  });

  it("shows an invalid-link message (no form) when token/email are missing", () => {
    mockRouter.isReady = true;
    mockRouter.query = {}; // ready, but params absent
    render(<ResetPassword />);

    expect(screen.getByText(/invalid reset link/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /request a new link/i })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByPlaceholderText("New password")).not.toBeInTheDocument();
  });

  it("blocks submission and does not call the API when validation fails", async () => {
    mockRouter.isReady = true;
    mockRouter.query = VALID_QUERY;
    render(<ResetPassword />);

    // Too short + mismatched.
    fillForm("123", "456");
    fireEvent.click(screen.getByRole("button", { name: /reset password/i }));

    expect(await screen.findByText(/at least 6 characters/i)).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("submits the correct token, email and password on a valid submission and shows confirmation", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ message: "Your password has been reset. You can now sign in." }),
    });
    mockRouter.isReady = true;
    mockRouter.query = VALID_QUERY;
    render(<ResetPassword />);

    fillForm("newpassword123", "newpassword123");
    fireEvent.click(screen.getByRole("button", { name: /reset password/i }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("/api/auth/reset-password");
    expect(init).toMatchObject({ method: "POST" });
    expect(JSON.parse(init.body)).toEqual({
      token: "a-valid-token",
      email: "user@example.com",
      password: "newpassword123",
    });

    expect(await screen.findByText(/password updated/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /go to sign in/i })).toHaveAttribute("href", "/login");
  });

  it("surfaces the API error message (generic) when the server rejects the reset", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "This reset link is invalid or has expired." }),
    });
    mockRouter.isReady = true;
    mockRouter.query = VALID_QUERY;
    render(<ResetPassword />);

    fillForm("newpassword123", "newpassword123");
    fireEvent.click(screen.getByRole("button", { name: /reset password/i }));

    expect(await screen.findByText(/invalid or has expired/i)).toBeInTheDocument();
    // Did not falsely show success.
    expect(screen.queryByText(/password updated/i)).not.toBeInTheDocument();
  });
});
