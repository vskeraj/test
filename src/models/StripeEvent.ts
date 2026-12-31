import mongoose, { type InferSchemaType, type Model } from "mongoose";

// Tracks processed Stripe webhook event IDs for idempotency.
// Records expire automatically after 30 days.
const StripeEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    type: { type: String, required: true },
  },
  { timestamps: true }
);

StripeEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

export type StripeEventDoc = InferSchemaType<typeof StripeEventSchema>;

export default (mongoose.models.StripeEvent as Model<StripeEventDoc>) ||
  mongoose.model<StripeEventDoc>("StripeEvent", StripeEventSchema);
