import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import Order from "@/models/Order";
import { requireAuth } from "@/lib/auth";
import { orderStatusUpdateSchema } from "@/lib/validators";
import { methodNotAllowed } from "@/lib/apiResponse";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAuth(req, res);
  if (!session) return;

  const { id } = req.query;
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid order id" });
  }

  const userId = session.user.id;
  const isAdmin = session.user.role === "admin";

  await dbConnect();

  const order = await Order.findById(id);
  if (!order) {
    return res.status(404).json({ error: "Order not found" });
  }

  if (req.method === "GET") {
    // A user may only view their own orders; admins may view any.
    if (!isAdmin && order.userId.toString() !== userId) {
      return res.status(403).json({ error: "Forbidden" });
    }
    return res.status(200).json(order);
  }

  if (req.method === "PUT") {
    // Only admins may update order fulfillment status.
    if (!isAdmin) {
      return res.status(403).json({ error: "Forbidden" });
    }
    const parsed = orderStatusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid order status",
        issues: parsed.error.flatten().fieldErrors,
      });
    }
    order.status = parsed.data.status;
    await order.save();
    return res.status(200).json(order);
  }

  if (req.method === "DELETE") {
    // Only admins may delete orders.
    if (!isAdmin) {
      return res.status(403).json({ error: "Forbidden" });
    }
    await Order.findByIdAndDelete(id);
    return res.status(200).json({ success: true });
  }

  return methodNotAllowed(res, ["GET", "PUT", "DELETE"]);
}
