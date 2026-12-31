import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import Product from "@/models/Product";
import Favorite from "@/models/Favorite";
import { requireAdmin } from "@/lib/auth";
import { productUpdateSchema } from "@/lib/validators";
import { methodNotAllowed } from "@/lib/apiResponse";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid product id" });
  }

  if (req.method === "GET") {
    await dbConnect();
    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({ error: "Product not found" });
    }
    return res.status(200).json(product);
  }

  if (req.method === "PUT") {
    const adminSession = await requireAdmin(req, res);
    if (!adminSession) return;

    const parsed = productUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid product update data",
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    await dbConnect();
    const updated = await Product.findByIdAndUpdate(
      id,
      { $set: parsed.data },
      { new: true, runValidators: true }
    );
    if (!updated) {
      return res.status(404).json({ error: "Product not found" });
    }
    return res.status(200).json(updated);
  }

  if (req.method === "DELETE") {
    const adminSession = await requireAdmin(req, res);
    if (!adminSession) return;

    await dbConnect();
    const deleted = await Product.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: "Product not found" });
    }
    // Remove orphaned favorites pointing to the deleted product.
    await Favorite.deleteMany({ productId: id });
    return res.status(200).json({ success: true });
  }

  return methodNotAllowed(res, ["GET", "PUT", "DELETE"]);
}
