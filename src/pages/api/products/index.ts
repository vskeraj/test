import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/mongodb";
import Product from "@/models/Product";
import { books } from "@/data/books";
import { requireAdmin } from "@/lib/auth";
import { productCreateSchema } from "@/lib/validators";
import { methodNotAllowed } from "@/lib/apiResponse";

let seedInFlight: Promise<void> | null = null;

async function ensureCatalogSeeded() {
  if (books.length === 0) return;
  if (!seedInFlight) {
    seedInFlight = (async () => {
      try {
        const count = await Product.countDocuments({});
        if (count > 0) return;
        // Idempotent bulkWrite keyed by (title, author) prevents duplicates
        // even if concurrent requests hit an empty database simultaneously.
        const ops = books.map(({ id: _legacyId, ...book }) => ({
          updateOne: {
            filter: { title: book.title, author: book.author },
            update: { $setOnInsert: book },
            upsert: true,
          },
        }));
        await Product.bulkWrite(ops, { ordered: false });
      } finally {
        seedInFlight = null;
      }
    })();
  }
  await seedInFlight;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    await dbConnect();
    let products = await Product.find({});
    if (products.length === 0) {
      await ensureCatalogSeeded();
      products = await Product.find({});
    }
    return res.status(200).json(products);
  }

  if (req.method === "POST") {
    const adminSession = await requireAdmin(req, res);
    if (!adminSession) return;

    const parsed = productCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid product data",
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    await dbConnect();
    const newProduct = await Product.create(parsed.data);
    return res.status(201).json(newProduct);
  }

  return methodNotAllowed(res, ["GET", "POST"]);
}
