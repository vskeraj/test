import { describe, it, expect, vi, beforeEach } from "vitest";

const getServerSession = vi.fn();
vi.mock("next-auth/next", () => ({ getServerSession: (...a: any[]) => getServerSession(...a) }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn().mockResolvedValue(undefined) }));

const find = vi.fn();
const findById = vi.fn();
const findByIdAndDelete = vi.fn();
vi.mock("@/models/Order", () => ({
  default: {
    find: (...a: any[]) => find(...a),
    findById: (...a: any[]) => findById(...a),
    findByIdAndDelete: (...a: any[]) => findByIdAndDelete(...a),
  },
}));

import indexHandler from "@/pages/api/orders/index";
import idHandler from "@/pages/api/orders/[id]";

function mockRes() {
  const res: any = {};
  res.statusCode = 0;
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((d: any) => { res.body = d; return res; });
  res.setHeader = vi.fn();
  return res;
}

const VALID_ORDER_ID = "507f1f77bcf86cd799439012";

describe("/api/orders", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    find.mockReset();
  });

  it("GET returns the authenticated user's orders (200)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    const orders = [{ id: VALID_ORDER_ID, total_amount: 14.99 }];
    const sort = vi.fn().mockResolvedValue(orders);
    find.mockReturnValue({ sort });

    const req: any = { method: "GET" };
    const res = mockRes();
    await indexHandler(req, res);

    expect(find).toHaveBeenCalledWith({ userId: "user1" });
    expect(res.statusCode).toBe(200);
    expect(res.json).toHaveBeenCalledWith(orders);
  });

  it("rejects unauthenticated requests with 401", async () => {
    getServerSession.mockResolvedValue(null);
    const req: any = { method: "GET" };
    const res = mockRes();
    await indexHandler(req, res);
    expect(res.statusCode).toBe(401);
  });

  it("blocks direct POST /api/orders payment bypass with 405", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    const req: any = {
      method: "POST",
      body: { items: [{ title: "Book A", price: 0, quantity: 1 }], total_amount: 0 },
    };
    const res = mockRes();
    await indexHandler(req, res);
    expect(res.statusCode).toBe(405);
  });
});

describe("/api/orders/[id]", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    findById.mockReset();
    findByIdAndDelete.mockReset();
  });

  it("rejects invalid order ObjectIds with 400", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    const req: any = { method: "GET", query: { id: "bad-id" } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("prevents a non-admin order owner from updating order status (403)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    const save = vi.fn();
    findById.mockResolvedValue({
      _id: VALID_ORDER_ID,
      userId: { toString: () => "user1" },
      status: "pending",
      save,
    });

    const req: any = { method: "PUT", query: { id: VALID_ORDER_ID }, body: { status: "delivered" } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(403);
    expect(save).not.toHaveBeenCalled();
  });

  it("prevents a non-admin order owner from deleting their order (403)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    findById.mockResolvedValue({
      _id: VALID_ORDER_ID,
      userId: { toString: () => "user1" },
      status: "pending",
    });

    const req: any = { method: "DELETE", query: { id: VALID_ORDER_ID } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(403);
    expect(findByIdAndDelete).not.toHaveBeenCalled();
  });

  it("allows admins to update fulfillment status with valid enum (200)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "admin1", role: "admin" } });
    const save = vi.fn().mockResolvedValue(undefined);
    const order = {
      _id: VALID_ORDER_ID,
      userId: { toString: () => "user1" },
      status: "pending",
      save,
    };
    findById.mockResolvedValue(order);

    const req: any = { method: "PUT", query: { id: VALID_ORDER_ID }, body: { status: "shipped" } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(200);
    expect(order.status).toBe("shipped");
    expect(save).toHaveBeenCalled();
  });

  it("rejects invalid order status values with 400", async () => {
    getServerSession.mockResolvedValue({ user: { id: "admin1", role: "admin" } });
    findById.mockResolvedValue({ _id: VALID_ORDER_ID, userId: { toString: () => "user1" }, status: "pending" });

    const req: any = { method: "PUT", query: { id: VALID_ORDER_ID }, body: { status: "free" } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(400);
  });
});
