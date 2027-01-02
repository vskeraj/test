import { z } from "zod";

export const productCreateSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(200),
    author: z.string().trim().min(1, "Author is required").max(200),
    price: z.number().finite().min(0, "Price must be zero or positive").max(100000),
    category: z.string().trim().min(1, "Category is required").max(100),
    description: z.string().trim().max(2000).optional(),
    coverColor: z.string().trim().max(100).optional(),
    // Either a valid image URL or "" (explicitly clearing the image).
    imageUrl: z.union([z.string().trim().url("Invalid image URL").max(500), z.literal("")]).optional(),
    imagePublicId: z.string().trim().max(200).optional(),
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

export const addressSchema = z.object({
  city: z.string().trim().min(1, "City is required").max(100),
  road: z.string().trim().min(1, "Road is required").max(200),
  houseNumber: z.string().trim().min(1, "House number is required").max(50),
});

// Kosovo mobile, local part only (the +383 prefix is fixed/implied in the UI).
// Format: 04x xxx xxx — 9 digits starting with "04". Spaces are tolerated on
// input and stripped; letters are rejected.
export const normalizePhone = (value: string) => value.replace(/\s+/g, "");
export const phoneSchema = z
  .string()
  .trim()
  .refine((v) => /^04\d{7}$/.test(normalizePhone(v)), "Enter a valid number, e.g. 04x xxx xxx");

export const orderStatusUpdateSchema = z
  .object({
    status: z.enum(["pending", "shipped", "delivered"]),
  })
  .strict();

export const orderFulfillmentSchema = z
  .object({
    fulfilled: z.boolean(),
  })
  .strict();
