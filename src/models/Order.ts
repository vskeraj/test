import mongoose, { type InferSchemaType, type Model } from "mongoose";
// Register the referenced User model so `.populate("userId")` works regardless
// of which route loads first in dev.
import "./User";

const OrderItemSchema = new mongoose.Schema(
  {
    productId: { type: String },
    title: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, default: 1 },
  },
  { _id: false }
);

const OrderSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    items: { type: [OrderItemSchema], default: [] },
    total_amount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "shipped", "delivered"],
      default: "pending",
    },
    // Payment lifecycle (Stripe). Fulfillment `status` above is separate.
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "failed"],
      default: "unpaid",
    },
    stripePaymentIntentId: { type: String },
    inventoryDeducted: { type: Boolean, default: false },
    stockConflict: { type: Boolean, default: false },
    // Admin fulfillment: flips false->true once an order is shipped out.
    fulfilled: { type: Boolean, default: false },
    fulfilledAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = (ret._id as mongoose.Types.ObjectId | undefined)?.toString();
        ret.userId = (ret.userId as mongoose.Types.ObjectId | undefined)?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

OrderSchema.index({ userId: 1, createdAt: -1 });
OrderSchema.index({ stripePaymentIntentId: 1 }, { sparse: true });

export type OrderDoc = InferSchemaType<typeof OrderSchema>;

export default (mongoose.models.Order as Model<OrderDoc>) ||
  mongoose.model<OrderDoc>("Order", OrderSchema);
