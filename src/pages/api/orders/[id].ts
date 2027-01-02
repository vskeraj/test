import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import Order from "@/models/Order";
import User from "@/models/User";
import { requireAuth } from "@/lib/auth";
import { orderStatusUpdateSchema, orderFulfillmentSchema } from "@/lib/validators";
import { sendMail } from "@/lib/mailer";
import { methodNotAllowed } from "@/lib/apiResponse";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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

  if (req.method === "PATCH") {
    // Only admins may mark orders as fulfilled.
    if (!isAdmin) {
      return res.status(403).json({ error: "Forbidden" });
    }
    const parsed = orderFulfillmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid fulfillment payload",
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    if (parsed.data.fulfilled) {
      if (order.paymentStatus !== "paid") {
        return res.status(400).json({ error: "Only paid orders can be fulfilled" });
      }
      // Idempotent: if already fulfilled, don't re-save or resend the email.
      if (!order.fulfilled) {
        order.fulfilled = true;
        order.fulfilledAt = new Date();
        await order.save();

        // Notify the customer. The order is already saved, so a mail failure
        // must not fail the request — just log it.
        try {
          const customer = await User.findById(order.userId).select("email name");
          if (customer?.email) {
            const name = customer.name ? escapeHtml(customer.name) : "there";
            const itemsHtml = order.items
              .map(
                (item) =>
                  `<li>${escapeHtml(item.title)} &times; ${item.quantity}</li>`
              )
              .join("");
            const itemsText = order.items
              .map((item) => `- ${item.title} x ${item.quantity}`)
              .join("\n");
            const total = `$${order.total_amount.toFixed(2)}`;

            await sendMail({
              to: customer.email,
              subject: "🎉 Your Firefly order has arrived!",
              text: `Hi ${customer.name || "there"},\n\nYour order (total ${total}) has arrived! We hope you enjoy your new books.\n\nItems:\n${itemsText}\n\nThank you for shopping with Firefly — we'd love to see you again. Come back and discover your next great read!`,
              html: `
                <div style="font-family:sans-serif;max-width:520px;margin:auto">
                  <h2 style="color:#b45309">Your order has arrived!</h2>
                  <p>Hi ${name},</p>
                  <p>Your order has arrived — we hope you love your new books.</p>
                  <p><strong>Order total:</strong> ${total}</p>
                  <ul style="border-left:3px solid #f59e0b;padding-left:20px;color:#333">${itemsHtml}</ul>
                  <p>Thank you for shopping with Firefly. We'd love to see you again — come back and discover your next great read!</p>
                </div>`,
            });
          }
        } catch (err) {
          console.error("[orders] failed to email customer on fulfillment:", err);
        }
      }
    } else {
      // Allow un-fulfilling (no email on this transition).
      order.fulfilled = false;
      order.fulfilledAt = undefined;
      await order.save();
    }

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

  return methodNotAllowed(res, ["GET", "PUT", "PATCH", "DELETE"]);
}
