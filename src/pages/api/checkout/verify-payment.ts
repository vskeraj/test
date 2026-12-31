import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/mongodb";
import Order from "@/models/Order";
import { stripe, stripeConfigured } from "@/lib/stripe";
import { requireAuth } from "@/lib/auth";
import { finalizePaidOrder } from "@/lib/checkout";
import { methodNotAllowed } from "@/lib/apiResponse";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return methodNotAllowed(res, ["GET"]);
  }

  const session = await requireAuth(req, res);
  if (!session) return;

  const paymentIntentId = req.query.payment_intent;
  if (typeof paymentIntentId !== "string" || !paymentIntentId.startsWith("pi_")) {
    return res.status(400).json({ error: "A valid payment_intent is required" });
  }

  await dbConnect();

  const order = await Order.findOne({
    userId: session.user.id,
    stripePaymentIntentId: paymentIntentId,
  });

  if (!order) {
    return res.status(404).json({ error: "Order not found" });
  }

  if (order.paymentStatus === "paid") {
    return res.status(200).json({
      verified: true,
      status: "paid",
      orderId: order._id.toString(),
    });
  }

  if (!stripeConfigured) {
    return res.status(500).json({ error: "Payments are not configured." });
  }

  const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (pi.metadata?.userId && pi.metadata.userId !== session.user.id) {
    return res.status(403).json({ error: "Forbidden" });
  }

  if (pi.status === "succeeded") {
    const result = await finalizePaidOrder(pi);
    if (result.paid) {
      return res.status(200).json({
        verified: true,
        status: "paid",
        orderId: result.orderId,
      });
    }
    return res.status(400).json({ verified: false, status: "amount_mismatch" });
  }

  return res.status(200).json({
    verified: false,
    status: pi.status,
    orderId: order._id.toString(),
  });
}
