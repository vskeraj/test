import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import Product from "@/models/Product";
import Order from "@/models/Order";
import User from "@/models/User";
import { stripe, stripeConfigured } from "@/lib/stripe";
import { requireAuth } from "@/lib/auth";
import { finalizePaidOrder } from "@/lib/checkout";
import { applyRateLimit } from "@/lib/rateLimit";
import { methodNotAllowed } from "@/lib/apiResponse";

const bodySchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().positive().max(99),
      })
    )
    .min(1),
  orderId: z.string().optional(),
});

// Shipping rule mirrored from the cart UI.
const shippingFor = (subtotal: number) => (subtotal > 30 ? 0 : 4.99);

const UPDATABLE_PI_STATUSES = new Set([
  "requires_payment_method",
  "requires_confirmation",
  "requires_action",
]);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return methodNotAllowed(res, ["POST"]);
  }
  if (!stripeConfigured) {
    return res.status(500).json({ error: "Payments are not configured." });
  }

  const session = await requireAuth(req, res);
  if (!session) return;
  if (session.user.role === "admin") {
    return res.status(403).json({ error: "Admins cannot place orders." });
  }
  if (!applyRateLimit(req, res, `checkout:${session.user.id}`, { limit: 20, windowMs: 10 * 60 * 1000 })) {
    return;
  }
  const userId = session.user.id;

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid cart" });

  // Merge duplicate productIds so stock checks cannot be split across lines.
  const qtyByProduct = new Map<string, number>();
  for (const { productId, quantity } of parsed.data.items) {
    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({ error: `Invalid product: ${productId}` });
    }
    const nextQty = (qtyByProduct.get(productId) || 0) + quantity;
    if (nextQty > 99) {
      return res.status(400).json({ error: "Maximum quantity per book is 99" });
    }
    qtyByProduct.set(productId, nextQty);
  }

  await dbConnect();

  // A complete delivery address and phone number are required before ordering.
  const customer = await User.findById(userId).select("address phone");
  const addr = customer?.address;
  if (!addr?.city?.trim() || !addr?.road?.trim() || !addr?.houseNumber?.trim()) {
    return res.status(400).json({
      error: "Please add a delivery address (city, road, house number) before ordering.",
      code: "ADDRESS_REQUIRED",
    });
  }
  if (!customer?.phone?.trim()) {
    return res.status(400).json({
      error: "Please add a phone number before ordering.",
      code: "PHONE_REQUIRED",
    });
  }

  const productIds = Array.from(qtyByProduct.keys());
  const products = await Product.find({ _id: { $in: productIds } });
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));

  // Recompute order from authoritative DB prices and verify stock availability.
  const orderItems: { productId: string; title: string; price: number; quantity: number }[] = [];
  let subtotal = 0;

  for (const [productId, quantity] of qtyByProduct.entries()) {
    const product = productMap.get(productId);
    if (!product) {
      return res.status(400).json({ error: `Product not found: ${productId}` });
    }
    const availableStock = Number(product.stock) || 0;
    if (availableStock < quantity) {
      return res.status(409).json({
        error:
          availableStock === 0
            ? `"${product.title}" is currently out of stock.`
            : `Only ${availableStock} cop${availableStock === 1 ? "y" : "ies"} of "${product.title}" available.`,
      });
    }
    subtotal += Number(product.price) * quantity;
    orderItems.push({
      productId,
      title: product.title,
      price: Number(product.price),
      quantity,
    });
  }

  const total = Number((subtotal + shippingFor(subtotal)).toFixed(2));
  const amountInCents = Math.round(total * 100);

  // Reuse an existing unpaid order for this user if `orderId` was supplied.
  const requestedOrderId = parsed.data.orderId;
  if (requestedOrderId && mongoose.isValidObjectId(requestedOrderId)) {
    const existingOrder = await Order.findOne({
      _id: requestedOrderId,
      userId,
      paymentStatus: "unpaid",
    });

    if (existingOrder?.stripePaymentIntentId) {
      try {
        const pi = await stripe.paymentIntents.retrieve(existingOrder.stripePaymentIntentId);
        if (pi.status === "succeeded") {
          await finalizePaidOrder(pi);
          return res.status(409).json({
            error: "This order has already been paid.",
            alreadyPaid: true,
            paymentIntentId: pi.id,
          });
        }
        // Only reuse an intent that is already card-only. Intents created with
        // `automatic_payment_methods` (the old dynamic set: bank/Amazon Pay/
        // Cash App Pay/Klarna) can't be converted to card-only, so cancel them
        // and fall through to create a fresh card-only PaymentIntent.
        const isCardOnly =
          !pi.automatic_payment_methods?.enabled &&
          pi.payment_method_types?.length === 1 &&
          pi.payment_method_types[0] === "card";

        if (UPDATABLE_PI_STATUSES.has(pi.status) && pi.client_secret && isCardOnly) {
          if (pi.amount !== amountInCents) {
            await stripe.paymentIntents.update(pi.id, { amount: amountInCents });
          }
          existingOrder.items = orderItems as typeof existingOrder.items;
          existingOrder.total_amount = total;
          await existingOrder.save();

          return res.status(200).json({
            clientSecret: pi.client_secret,
            orderId: existingOrder._id.toString(),
            amount: total,
          });
        }

        // Legacy/non-card-only intent — cancel it so it can't be paid, then recreate.
        if (UPDATABLE_PI_STATUSES.has(pi.status)) {
          await stripe.paymentIntents.cancel(pi.id).catch(() => {});
        }
      } catch {
        // Fall through to creating a fresh PaymentIntent if the prior one cannot be reused.
      }
    }
  }

  // Pre-allocate the Order ObjectId so metadata.orderId is included when creating
  // the PaymentIntent — avoids persisting an orphaned Order if Stripe fails.
  const newOrderId = new mongoose.Types.ObjectId();
  const paymentIntent = await stripe.paymentIntents.create({
    amount: amountInCents,
    currency: "usd",
    // Card only — no bank/Amazon Pay/Cash App Pay/Klarna. Note: Stripe forbids
    // combining `allowed_payment_method_types` with `automatic_payment_methods`.
    allowed_payment_method_types: ["card"],
    metadata: { orderId: newOrderId.toString(), userId: String(userId) },
  });

  try {
    const order = await Order.create({
      _id: newOrderId,
      userId,
      items: orderItems,
      total_amount: total,
      paymentStatus: "unpaid",
      stripePaymentIntentId: paymentIntent.id,
    });

    return res.status(200).json({
      clientSecret: paymentIntent.client_secret,
      orderId: order._id.toString(),
      amount: total,
    });
  } catch (err) {
    // Clean up the Stripe PaymentIntent if persisting the Order fails.
    await stripe.paymentIntents.cancel(paymentIntent.id).catch(() => {});
    throw err;
  }
}
