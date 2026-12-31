import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/mongodb";
import Order from "@/models/Order";
import { requireAuth } from "@/lib/auth";
import { methodNotAllowed } from "@/lib/apiResponse";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAuth(req, res);
  if (!session) return;

  if (req.method === "GET") {
    await dbConnect();
    // Each user only sees their own orders.
    const orders = await Order.find({ userId: session.user.id }).sort({ createdAt: -1 });
    return res.status(200).json(orders);
  }

  // Orders may only be created via POST /api/checkout/create-payment-intent
  // so prices and Stripe payment intents are verified server-side.
  return methodNotAllowed(res, ["GET"]);
}
