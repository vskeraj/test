import mongoose, { type FilterQuery } from "mongoose";
import type Stripe from "stripe";
import dbConnect from "@/lib/mongodb";
import Order, { type OrderDoc } from "@/models/Order";
import Product from "@/models/Product";
import User from "@/models/User";
import { sendMail } from "@/lib/mailer";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Email the customer an order confirmation once, right after payment succeeds.
// Failures are logged but never block order fulfillment.
async function sendOrderConfirmationEmail(order: OrderDoc & { _id: unknown }) {
  try {
    const customer = await User.findById(order.userId).select("email name address");
    if (!customer?.email) return;

    const addr = customer.address;
    const addressLine = addr
      ? escapeHtml([addr.houseNumber, addr.road].filter(Boolean).join(" ").trim() +
          (addr.city ? `, ${addr.city}` : ""))
      : "your address on file";
    const name = customer.name ? escapeHtml(customer.name) : "there";
    const items = order.items || [];
    const itemsHtml = items
      .map((i) => `<li>${escapeHtml(i.title)} &times; ${i.quantity}</li>`)
      .join("");
    const itemsText = items.map((i) => `- ${i.title} x ${i.quantity}`).join("\n");
    const total = `$${Number(order.total_amount).toFixed(2)}`;

    await sendMail({
      to: customer.email,
      subject: "🛍️ Your Firefly order is confirmed!",
      text: `Hi ${customer.name || "there"},\n\nThank you for your order! You have ordered:\n${itemsText}\n\nOrder total: ${total}\n\nIt will arrive in two days at:\n${[addr?.houseNumber, addr?.road].filter(Boolean).join(" ")}${addr?.city ? `, ${addr.city}` : ""}\n\nThank you for shopping with Firefly.`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:auto">
          <h2 style="color:#b45309">Your order is confirmed!</h2>
          <p>Hi ${name},</p>
          <p>Thank you for your order! You have ordered the following:</p>
          <ul style="border-left:3px solid #f59e0b;padding-left:20px;color:#333">${itemsHtml}</ul>
          <p><strong>Order total:</strong> ${total}</p>
          <p>It will arrive in <strong>two days</strong> at:<br/>${addressLine}</p>
          <p style="color:#888;font-size:12px">Thank you for shopping with Firefly.</p>
        </div>`,
    });
  } catch (err) {
    console.error("[checkout] failed to email order confirmation:", err);
  }
}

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

  // First successful finalization for this order — confirm by email exactly once.
  await sendOrderConfirmationEmail(existing);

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
