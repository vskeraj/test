import mongoose, { type InferSchemaType, type Model } from "mongoose";

const FavoriteSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = (ret._id as mongoose.Types.ObjectId | undefined)?.toString();
        ret.userId = (ret.userId as mongoose.Types.ObjectId | undefined)?.toString();
        ret.productId = (ret.productId as mongoose.Types.ObjectId | undefined)?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

FavoriteSchema.index({ userId: 1, productId: 1 }, { unique: true });

export type FavoriteDoc = InferSchemaType<typeof FavoriteSchema>;

export default (mongoose.models.Favorite as Model<FavoriteDoc>) ||
  mongoose.model<FavoriteDoc>("Favorite", FavoriteSchema);
