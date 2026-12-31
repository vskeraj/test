import { z } from "zod";

export const productCreateSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(200),
    author: z.string().trim().min(1, "Author is required").max(200),
    price: z.number().finite().min(0, "Price must be zero or positive").max(100000),
    category: z.string().trim().min(1, "Category is required").max(100),
    description: z.string().trim().max(2000).optional(),
    coverColor: z.string().trim().max(100).optional(),
    stock: z.number().int().min(0, "Stock must be zero or positive").max(1000000).default(0),
    rating: z.number().finite().min(0).max(5).optional(),
    pages: z.number().int().min(0).max(50000).optional(),
    year: z.number().int().min(-5000).max(2100).optional(),
  })
  .strict();

export const productUpdateSchema = productCreateSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one updatable field is required",
  });

export const orderStatusUpdateSchema = z
  .object({
    status: z.enum(["pending", "shipped", "delivered"]),
  })
  .strict();
