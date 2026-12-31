import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Controllable transport.sendMail — hoisted so the nodemailer mock factory
// (which is hoisted above imports) can safely close over it.
const { sendMailMock } = vi.hoisted(() => ({ sendMailMock: vi.fn() }));

vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail: sendMailMock, verify: vi.fn() }) },
}));

const RESET_LINK = "http://localhost:3000/reset-password?token=secret-token-123&email=user%40example.com";
const mailOpts = {
  to: "user@example.com",
  subject: "Reset your Firefly password",
  text: `Reset your password using this link (valid for 1 hour): ${RESET_LINK}`,
  html: `<a href="${RESET_LINK}">reset</a>`,
};

// mailer.ts decides whether a transport exists at import time, so SMTP creds
// must be set before the dynamic import; NODE_ENV is read per-call.
async function importFreshMailer(env: Record<string, string>) {
  vi.resetModules();
  Object.assign(process.env, { SMTP_USER: "u@example.com", SMTP_PASS: "app-password", ...env });
  return import("@/lib/mailer");
}

describe("mailer sendMail — delivery-failure fallback", () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    sendMailMock.mockReset();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.restoreAllMocks();
  });

  it("development: logs a reset-link preview and returns delivered:false when delivery fails", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    sendMailMock.mockRejectedValue(new Error("535 EAUTH"));

    const { sendMail } = await importFreshMailer({ NODE_ENV: "development" });
    const result = await sendMail(mailOpts);

    expect(result).toEqual({ delivered: false });
    const logged = logSpy.mock.calls.flat().join("\n");
    expect(logged).toContain("SMTP delivery failed");
    expect(logged).toContain(RESET_LINK); // the clearly-labelled preview URL
  });

  it("production: re-throws and never logs the reset URL or token when delivery fails", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    sendMailMock.mockRejectedValue(new Error("535 EAUTH"));

    const { sendMail } = await importFreshMailer({ NODE_ENV: "production" });

    await expect(sendMail(mailOpts)).rejects.toThrow("535 EAUTH");

    const allConsole = [...logSpy.mock.calls, ...warnSpy.mock.calls].flat().join("\n");
    expect(allConsole).not.toContain(RESET_LINK);
    expect(allConsole).not.toContain("secret-token-123");
  });

  it("returns delivered:true when SMTP delivery succeeds", async () => {
    sendMailMock.mockResolvedValue({ messageId: "abc" });

    const { sendMail } = await importFreshMailer({ NODE_ENV: "development" });
    const result = await sendMail(mailOpts);

    expect(result).toEqual({ delivered: true });
    expect(sendMailMock).toHaveBeenCalledOnce();
  });
});
