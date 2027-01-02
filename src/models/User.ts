import mongoose, { type InferSchemaType, type Model } from "mongoose";

const UserSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, select: false }, // Required for credentials auth
    name: { type: String, trim: true },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    // Delivery address. All three parts are required before an order can be placed.
    address: {
      city: { type: String, trim: true, default: "" },
      road: { type: String, trim: true, default: "" },
      houseNumber: { type: String, trim: true, default: "" },
    },
    // Kosovo mobile, local part only (e.g. "044123456"); the +383 prefix is implied.
    // Required before an order can be placed.
    phone: { type: String, trim: true, default: "" },
    // Password reset: SHA-256 hash of the emailed token + its expiry. Cleared on use.
    resetTokenHash: { type: String, select: false },
    resetTokenExpiry: { type: Date, select: false },
  },
  { timestamps: true }
);

UserSchema.index({ email: 1, resetTokenHash: 1 }, { sparse: true });

export type UserDoc = InferSchemaType<typeof UserSchema>;

export default (mongoose.models.User as Model<UserDoc>) ||
  mongoose.model<UserDoc>("User", UserSchema);
