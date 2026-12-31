import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import Favorite from "@/models/Favorite";
import Product from "@/models/Product";
import { requireAuth } from "@/lib/auth";
import { methodNotAllowed } from "@/lib/apiResponse";

type FavProductRef = { _id: mongoose.Types.ObjectId } | null;

// Return the user's favorite product ids as plain strings, ignoring stale orphans
// (favorites whose product has since been deleted populate to null).
async function listFavoriteIds(userId: string): Promise<string[]> {
  const favs = await Favorite.find({ userId }).populate<{ productId: FavProductRef }>({
    path: "productId",
    select: "_id",
  });
  return favs
    .filter(
      (f): f is typeof f & { productId: { _id: mongoose.Types.ObjectId } } =>
        f.productId != null
    )
    .map((f) => f.productId._id.toString());
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAuth(req, res);
  if (!session) return;
  const userId = session.user.id;

  await dbConnect();

  if (req.method === "GET") {
    return res.status(200).json(await listFavoriteIds(userId));
  }

  // Batch guest-favorites sync on login: POST { productIds: string[] }
  if (req.method === "POST" && Array.isArray(req.body?.productIds)) {
    const rawIds: unknown[] = req.body.productIds;
    const validIds = Array.from(
      new Set(
        rawIds.filter(
          (id): id is string => typeof id === "string" && mongoose.isValidObjectId(id)
        )
      )
    ).slice(0, 100);

    if (validIds.length > 0) {
      const existingProducts = await Product.find({ _id: { $in: validIds } }, "_id");
      const existingIds = existingProducts.map((p) => p._id.toString());
      if (existingIds.length > 0) {
        // Mongoose casts these string ids to ObjectId at write time; the cast
        // just bridges the string literals to the typed bulk-write signature.
        const ops = existingIds.map((pid) => ({
          updateOne: {
            filter: { userId, productId: pid },
            update: { $setOnInsert: { userId, productId: pid } },
            upsert: true,
          },
        })) as unknown as Parameters<typeof Favorite.bulkWrite>[0];
        await Favorite.bulkWrite(ops, { ordered: false });
      }
    }

    return res.status(200).json(await listFavoriteIds(userId));
  }

  // POST and DELETE both operate on a single productId from the body.
  const { productId } = req.body || {};
  if (!productId || typeof productId !== "string" || !mongoose.isValidObjectId(productId)) {
    return res.status(400).json({ error: "A valid productId is required" });
  }

  if (req.method === "POST") {
    const productExists = await Product.exists({ _id: productId });
    if (!productExists) {
      return res.status(404).json({ error: "Product not found" });
    }
    // Idempotent add — avoids duplicates if the user double-clicks.
    try {
      await Favorite.findOneAndUpdate(
        { userId, productId },
        { $setOnInsert: { userId, productId } },
        { upsert: true }
      );
    } catch (err) {
      if ((err as { code?: number })?.code !== 11000) throw err;
    }
    return res.status(201).json({ success: true });
  } else if (req.method === "DELETE") {
    await Favorite.deleteOne({ userId, productId });
    return res.status(200).json({ success: true });
  }

  return methodNotAllowed(res, ["GET", "POST", "DELETE"]);
}
