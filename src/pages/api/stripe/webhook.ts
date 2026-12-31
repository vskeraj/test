import type { NextApiRequest, NextApiResponse } from "next";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import dbConnect from "@/lib/mongodb";
import StripeEvent from "@/models/StripeEvent";
import { finalizePaidOrder, markOrderFailed } from "@/lib/checkout";
import { methodNotAllowed } from "@/lib/apiResponse";

// Stripe signature verification needs the raw, unparsed body.
export const config = { api: { bodyParser: false } };

function readRawBody(req: NextApiRequest): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return methodNotAllowed(res, ["POST"]);
  }

  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const sig = req.headers["stripe-signature"];
  if (!secret || !sig) {
    return res.status(400).json({ error: "Missing webhook secret or signature" });
  }

  let event: Stripe.Event;
  try {
    const raw = await readRawBody(req);
    event = stripe.webhooks.constructEvent(raw, sig, secret);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[stripe webhook] Signature verification failed:", message);
    return res.status(400).json({ error: "Webhook signature verification failed" });
  }

  await dbConnect();

  // Deduplicate Stripe deliveries by event.id.
  try {
    await StripeEvent.create({ eventId: event.id, type: event.type });
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) {
      return res.status(200).json({ received: true, duplicate: true });
    }
    return res.status(500).json({ error: "Webhook persistence error" });
  }

  try {
    if (event.type === "payment_intent.succeeded") {
      const pi = event.data.object as Stripe.PaymentIntent;
      await finalizePaidOrder(pi);
    } else if (
      event.type === "payment_intent.payment_failed" ||
      event.type === "payment_intent.canceled"
    ) {
      const pi = event.data.object as Stripe.PaymentIntent;
      await markOrderFailed(pi);
    }
  } catch (err) {
    // Allow Stripe to retry by removing the deduplication marker on transient failure.
    await StripeEvent.deleteOne({ eventId: event.id }).catch(() => {});
    console.error("[stripe webhook] Processing error:", err);
    return res.status(500).json({ error: "Webhook processing failed" });
  }

  return res.status(200).json({ received: true });
}
