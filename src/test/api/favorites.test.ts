import { describe, it, expect, vi, beforeEach } from "vitest";

const getServerSession = vi.fn();
vi.mock("next-auth/next", () => ({ getServerSession: (...a: any[]) => getServerSession(...a) }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn().mockResolvedValue(undefined) }));

const favFind = vi.fn();
const favBulkWrite = vi.fn();
const favFindOneAndUpdate = vi.fn();
const favDeleteOne = vi.fn();
vi.mock("@/models/Favorite", () => ({
  default: {
    find: (...a: any[]) => favFind(...a),
    bulkWrite: (...a: any[]) => favBulkWrite(...a),
    findOneAndUpdate: (...a: any[]) => favFindOneAndUpdate(...a),
    deleteOne: (...a: any[]) => favDeleteOne(...a),
  },
}));

const productFind = vi.fn();
const productExists = vi.fn();
vi.mock("@/models/Product", () => ({
  default: {
    find: (...a: any[]) => productFind(...a),
    exists: (...a: any[]) => productExists(...a),
  },
}));

import favoritesHandler from "@/pages/api/favorites/index";

function mockRes() {
  const res: any = {};
  res.statusCode = 0;
  res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
  res.json = vi.fn((d: any) => { res.body = d; return res; });
  res.setHeader = vi.fn();
  return res;
}

describe("/api/favorites", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("batch-syncs valid existing guest productIds and ignores invalid ones", async () => {
    const validBookId = "507f1f77bcf86cd799439011";
    getServerSession.mockResolvedValue({ user: { id: "user1", role: "user" } });
    productFind.mockResolvedValue([{ _id: { toString: () => validBookId } }]);
    favBulkWrite.mockResolvedValue({});
    favFind.mockReturnValue({
      populate: vi.fn().mockResolvedValue([{ productId: { _id: { toString: () => validBookId } } }]),
    });

    const req: any = {
      method: "POST",
      body: { productIds: [validBookId, validBookId, "invalid-id"] },
    };
    const res = mockRes();
    await favoritesHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(favBulkWrite).toHaveBeenCalledTimes(1);
    expect(res.body).toEqual([validBookId]);
  });
});
