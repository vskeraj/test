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
    const isAdmin = session.user.role === "admin";
    if (isAdmin) {
      // Admins see every order, newest first, with the customer's contact info.
      const docs = await Order.find({})
        .sort({ createdAt: -1 })
        .populate<{ userId: { _id: unknown; email?: string; name?: string } | null }>(
          "userId",
          "email name"
        )
        .lean();
      const orders = docs.map((o) => {
        const customer =
          o.userId && typeof o.userId === "object"
            ? { email: o.userId.email ?? null, name: o.userId.name ?? null }
            : null;
        return {
          id: String(o._id),
          items: o.items,
          total_amount: o.total_amount,
          status: o.status,
          paymentStatus: o.paymentStatus,
          fulfilled: o.fulfilled ?? false,
          fulfilledAt: o.fulfilledAt ?? null,
          createdAt: o.createdAt,
          customer,
        };
      });
      return res.status(200).json(orders);
    }
    // Each user only sees their own orders.
    const orders = await Order.find({ userId: session.user.id }).sort({ createdAt: -1 });
    return res.status(200).json(orders);
  }

  // Orders may only be created via POST /api/checkout/create-payment-intent
  // so prices and Stripe payment intents are verified server-side.
  return methodNotAllowed(res, ["GET"]);
}
