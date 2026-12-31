import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/mongodb", () => ({ default: vi.fn().mockResolvedValue(undefined) }));

const messageCreate = vi.fn();
vi.mock("@/models/Message", () => ({
  default: {
    create: (...a: any[]) => messageCreate(...a),
    find: vi.fn(),
  },
}));

const sendMail = vi.fn();
vi.mock("@/lib/mailer", () => ({ sendMail: (...a: any[]) => sendMail(...a) }));

import contactHandler from "@/pages/api/contact/index";

function mockRes() {
  const res: any = {};
  res.statusCode = 0;
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((d: any) => { res.body = d; return res; });
  res.setHeader = vi.fn();
  return res;
}

describe("/api/contact", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("HTML-escapes user content and strips header newlines in admin notification emails", async () => {
    process.env.CONTACT_RECIPIENT = "admin@firefly.test";
    messageCreate.mockResolvedValue({ _id: { toString: () => "msg1" } });
    sendMail.mockResolvedValue({ delivered: true });

    const req: any = {
      method: "POST",
      headers: {},
      socket: { remoteAddress: "10.0.0.3" },
      body: {
        name: "Eve <script>",
        email: "eve@example.com",
        subject: "Hello\r\nBcc: victim@example.com",
        message: "<a href='https://evil.test'>Click here now</a> please.",
      },
    };
    const res = mockRes();
    await contactHandler(req, res);

    expect(res.statusCode).toBe(201);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mailCall = sendMail.mock.calls[0][0];
    expect(mailCall.html).not.toContain("<script>");
    expect(mailCall.html).not.toContain("<a href=");
    expect(mailCall.html).toContain("&lt;script&gt;");
    expect(mailCall.subject).not.toContain("\r");
    expect(mailCall.subject).not.toContain("\n");
    expect(mailCall.replyTo).toEqual({ name: "Eve <script>", address: "eve@example.com" });
  });
});
