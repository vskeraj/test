import mongoose, { type InferSchemaType, type Model } from "mongoose";

const ProductSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    author: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    price: { type: Number, required: true, min: 0 },
    category: { type: String, trim: true },
    coverColor: { type: String, trim: true },
    // Cloudinary image: secure URL + public id (for later cleanup/replacement).
    imageUrl: { type: String, trim: true },
    imagePublicId: { type: String, trim: true },
    stock: { type: Number, default: 0, min: 0 },
    rating: { type: Number, min: 0, max: 5 },
    pages: { type: Number, min: 0 },
    year: { type: Number },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = (ret._id as mongoose.Types.ObjectId | undefined)?.toString();
        ret.cover_color = ret.coverColor ?? null;
        delete ret._id;
        delete ret.__v;
        delete ret.coverColor;
        return ret;
      },
    },
  }
);

ProductSchema.index({ category: 1 });
ProductSchema.index({ title: 1, author: 1 });

export type ProductDoc = InferSchemaType<typeof ProductSchema>;

export default (mongoose.models.Product as Model<ProductDoc>) ||
  mongoose.model<ProductDoc>("Product", ProductSchema);
