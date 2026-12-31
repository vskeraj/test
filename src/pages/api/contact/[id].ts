import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import Message from "@/models/Message";
import { requireAdmin } from "@/lib/auth";
import { methodNotAllowed } from "@/lib/apiResponse";

// Admin-only operations on a single contact message.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { id } = req.query;
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid message id" });
  }

  await dbConnect();

  if (req.method === "PATCH") {
    // Toggle/set the read flag (defaults to marking read).
    const read = typeof req.body?.read === "boolean" ? req.body.read : true;
    const updated = await Message.findByIdAndUpdate(id, { read }, { new: true });
    if (!updated) return res.status(404).json({ error: "Message not found" });
    return res.status(200).json({ success: true, read: updated.read });
  }

  if (req.method === "DELETE") {
    const deleted = await Message.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ error: "Message not found" });
    return res.status(200).json({ success: true });
  }

  return methodNotAllowed(res, ["PATCH", "DELETE"]);
}
