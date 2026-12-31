import mongoose, { type FilterQuery } from "mongoose";
import type Stripe from "stripe";
import dbConnect from "@/lib/mongodb";
import Order, { type OrderDoc } from "@/models/Order";
import Product from "@/models/Product";

function buildOrderFilter(paymentIntent: Stripe.PaymentIntent): FilterQuery<OrderDoc> {
  const orderId = paymentIntent.metadata?.orderId;
  if (orderId && mongoose.isValidObjectId(orderId)) {
    return {
      _id: orderId,
      $or: [
        { stripePaymentIntentId: paymentIntent.id },
        { stripePaymentIntentId: { $exists: false } },
        { stripePaymentIntentId: null },
      ],
    };
  }
  return { stripePaymentIntentId: paymentIntent.id };
}

/**
 * Idempotently mark an order as paid and deduct product inventory at most once.
 * Uses atomic compare-and-set on `inventoryDeducted` so concurrent webhook
 * deliveries and client verification requests cannot double-deduct stock.
 */
export async function finalizePaidOrder(paymentIntent: Stripe.PaymentIntent) {
  await dbConnect();
  const filter = buildOrderFilter(paymentIntent);
  const existing = await Order.findOne(filter);
  if (!existing) {
    return { found: false as const, paid: false as const };
  }

  const expectedCents = Math.round(Number(existing.total_amount) * 100);
  const paidCents = paymentIntent.amount_received || paymentIntent.amount;
  if (paidCents < expectedCents) {
    console.error(
      `[checkout] PaymentIntent ${paymentIntent.id} amount (${paidCents}) is less than order total (${expectedCents})`
    );
    return { found: true as const, paid: false as const, amountMismatch: true as const };
  }

  const claimedPreUpdate = await Order.findOneAndUpdate(
    { _id: existing._id, inventoryDeducted: { $ne: true } },
    {
      $set: {
        paymentStatus: "paid",
        stripePaymentIntentId: paymentIntent.id,
        inventoryDeducted: true,
      },
    },
    { new: false }
  );

  if (!claimedPreUpdate) {
    // Already finalized (and inventory already deducted) — ensure paymentStatus is paid.
    if (existing.paymentStatus !== "paid") {
      await Order.updateOne(
        { _id: existing._id },
        { $set: { paymentStatus: "paid", stripePaymentIntentId: paymentIntent.id } }
      );
    }
    return { found: true as const, paid: true as const, orderId: existing._id.toString() };
  }

  // Deduct stock atomically per item; never let stock drop below zero.
  let stockConflict = false;
  for (const item of existing.items || []) {
    if (!item.productId || !mongoose.isValidObjectId(item.productId)) continue;
    const qty = Math.max(1, Number(item.quantity) || 1);
    const updatedProduct = await Product.findOneAndUpdate(
      { _id: item.productId, stock: { $gte: qty } },
      { $inc: { stock: -qty } },
      { new: true }
    );
    if (!updatedProduct) {
      stockConflict = true;
      console.warn(
        `[checkout] Insufficient stock during fulfillment for order ${existing._id}, product ${item.productId}`
      );
    }
  }

  if (stockConflict) {
    await Order.updateOne({ _id: existing._id }, { $set: { stockConflict: true } });
  }

  return {
    found: true as const,
    paid: true as const,
    orderId: existing._id.toString(),
    stockConflict,
  };
}

/**
 * Mark an unpaid order as failed. Never downgrades an already-paid order.
 */
export async function markOrderFailed(paymentIntent: Stripe.PaymentIntent) {
  await dbConnect();
  const filter = buildOrderFilter(paymentIntent);
  await Order.findOneAndUpdate(
    { ...filter, paymentStatus: "unpaid" },
    { $set: { paymentStatus: "failed", stripePaymentIntentId: paymentIntent.id } }
  );
}
