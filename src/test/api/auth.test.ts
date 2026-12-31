import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/mongodb", () => ({ default: vi.fn().mockResolvedValue(undefined) }));

const userFindOne = vi.fn();
const userCreate = vi.fn();
vi.mock("@/models/User", () => ({
  default: {
    findOne: (...a: any[]) => userFindOne(...a),
    create: (...a: any[]) => userCreate(...a),
  },
}));

import signupHandler from "@/pages/api/auth/signup";

function mockRes() {
  const res: any = {};
  res.statusCode = 0;
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((d: any) => { res.body = d; return res; });
  res.setHeader = vi.fn();
  return res;
}

describe("/api/auth/signup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes email and enforces password length", async () => {
    const badReq: any = {
      method: "POST",
      headers: {},
      socket: { remoteAddress: "10.0.0.1" },
      body: { email: "User@Example.COM", password: "123" },
    };
    const badRes = mockRes();
    await signupHandler(badReq, badRes);
    expect(badRes.statusCode).toBe(400);

    userFindOne.mockResolvedValue(null);
    userCreate.mockResolvedValue({ _id: "u1", email: "user@example.com" });
    const okReq: any = {
      method: "POST",
      headers: {},
      socket: { remoteAddress: "10.0.0.2" },
      body: { email: "  User@Example.COM ", password: "password123", displayName: "Reader" },
    };
    const okRes = mockRes();
    await signupHandler(okReq, okRes);
    expect(okRes.statusCode).toBe(201);
    expect(userFindOne).toHaveBeenCalledWith({ email: "user@example.com" });
    expect(userCreate).toHaveBeenCalledWith(
      expect.objectContaining({ email: "user@example.com", name: "Reader" })
    );
  });
});
