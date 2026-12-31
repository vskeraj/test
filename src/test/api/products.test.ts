import { describe, it, expect, vi, beforeEach } from "vitest";

const getServerSession = vi.fn();
vi.mock("next-auth/next", () => ({ getServerSession: (...a: any[]) => getServerSession(...a) }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn().mockResolvedValue(undefined) }));

const find = vi.fn();
const create = vi.fn();
const findById = vi.fn();
const findByIdAndUpdate = vi.fn();
const findByIdAndDelete = vi.fn();
const countDocuments = vi.fn();
const bulkWrite = vi.fn();
vi.mock("@/models/Product", () => ({
  default: {
    find: (...a: any[]) => find(...a),
    create: (...a: any[]) => create(...a),
    findById: (...a: any[]) => findById(...a),
    findByIdAndUpdate: (...a: any[]) => findByIdAndUpdate(...a),
    findByIdAndDelete: (...a: any[]) => findByIdAndDelete(...a),
    countDocuments: (...a: any[]) => countDocuments(...a),
    bulkWrite: (...a: any[]) => bulkWrite(...a),
  },
}));
const deleteManyFavorites = vi.fn();
vi.mock("@/models/Favorite", () => ({
  default: {
    deleteMany: (...a: any[]) => deleteManyFavorites(...a),
  },
}));
vi.mock("@/data/books", () => ({ books: [] }));

import indexHandler from "@/pages/api/products/index";
import idHandler from "@/pages/api/products/[id]";

function mockRes() {
  const res: any = {};
  res.statusCode = 0;
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((d: any) => { res.body = d; return res; });
  res.setHeader = vi.fn();
  return res;
}

const VALID_ID = "507f1f77bcf86cd799439011";

describe("/api/products", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    find.mockReset();
    create.mockReset();
  });

  it("GET returns the list of products with status 200", async () => {
    const products = [{ id: "1", title: "Book A" }, { id: "2", title: "Book B" }];
    find.mockResolvedValue(products);

    const req: any = { method: "GET" };
    const res = mockRes();
    await indexHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toHaveBeenCalledWith(products);
  });

  it("POST rejects unauthenticated requests with 401", async () => {
    getServerSession.mockResolvedValue(null);
    const req: any = { method: "POST", body: { title: "Book", author: "A", price: 10, category: "Fiction" } };
    const res = mockRes();
    await indexHandler(req, res);
    expect(res.statusCode).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it("POST rejects non-admin users with 403", async () => {
    getServerSession.mockResolvedValue({ user: { id: "u1", role: "user" } });
    const req: any = { method: "POST", body: { title: "Book", author: "A", price: 10, category: "Fiction" } };
    const res = mockRes();
    await indexHandler(req, res);
    expect(res.statusCode).toBe(403);
    expect(create).not.toHaveBeenCalled();
  });

  it("POST rejects negative price or extra operator keys with 400", async () => {
    getServerSession.mockResolvedValue({ user: { id: "a1", role: "admin" } });
    const req: any = {
      method: "POST",
      body: { title: "Book", author: "A", price: -5, category: "Fiction", $set: { role: "admin" } },
    };
    const res = mockRes();
    await indexHandler(req, res);
    expect(res.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("POST allows admins with valid payload (201)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "a1", role: "admin" } });
    const created = { id: VALID_ID, title: "Book", author: "A", price: 10, category: "Fiction", stock: 0 };
    create.mockResolvedValue(created);

    const req: any = {
      method: "POST",
      body: { title: "Book", author: "A", price: 10, category: "Fiction" },
    };
    const res = mockRes();
    await indexHandler(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.json).toHaveBeenCalledWith(created);
  });
});

describe("/api/products/[id]", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    findById.mockReset();
    findByIdAndUpdate.mockReset();
    findByIdAndDelete.mockReset();
    deleteManyFavorites.mockReset();
  });

  it("rejects invalid ObjectIds with 400", async () => {
    const req: any = { method: "GET", query: { id: "not-an-id" } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("PUT rejects non-admin users with 403", async () => {
    getServerSession.mockResolvedValue({ user: { id: "u1", role: "user" } });
    const req: any = { method: "PUT", query: { id: VALID_ID }, body: { price: 0 } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(403);
    expect(findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it("DELETE rejects unauthenticated requests with 401", async () => {
    getServerSession.mockResolvedValue(null);
    const req: any = { method: "DELETE", query: { id: VALID_ID } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(401);
    expect(findByIdAndDelete).not.toHaveBeenCalled();
  });

  it("PUT allows admin with whitelisted fields (200)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "a1", role: "admin" } });
    findByIdAndUpdate.mockResolvedValue({ id: VALID_ID, price: 19.99 });

    const req: any = { method: "PUT", query: { id: VALID_ID }, body: { price: 19.99 } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(200);
    expect(findByIdAndUpdate).toHaveBeenCalledWith(
      VALID_ID,
      { $set: { price: 19.99 } },
      { new: true, runValidators: true }
    );
  });

  it("DELETE removes orphaned favorites for the deleted product (200)", async () => {
    getServerSession.mockResolvedValue({ user: { id: "a1", role: "admin" } });
    findByIdAndDelete.mockResolvedValue({ id: VALID_ID });
    deleteManyFavorites.mockResolvedValue({ deletedCount: 2 });

    const req: any = { method: "DELETE", query: { id: VALID_ID } };
    const res = mockRes();
    await idHandler(req, res);
    expect(res.statusCode).toBe(200);
    expect(deleteManyFavorites).toHaveBeenCalledWith({ productId: VALID_ID });
  });
});
