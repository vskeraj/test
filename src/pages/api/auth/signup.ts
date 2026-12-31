import type { NextApiRequest, NextApiResponse } from "next";
import bcrypt from "bcryptjs";
import { z } from "zod";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";
import { applyRateLimit } from "@/lib/rateLimit";
import { methodNotAllowed } from "@/lib/apiResponse";

const signupSchema = z.object({
  email: z.string().trim().email("A valid email is required").max(255),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
  displayName: z.string().trim().min(1).max(100).optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return methodNotAllowed(res, ["POST"]);
  }

  if (!applyRateLimit(req, res, "signup", { limit: 10, windowMs: 15 * 60 * 1000 })) {
    return;
  }

  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid registration details",
      });
    }

    const email = parsed.data.email.toLowerCase();
    const { password, displayName } = parsed.data;

    await dbConnect();

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({ error: "User already exists with this email" });
    }

    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = bcrypt.hashSync(password, salt);

    const newUser = await User.create({
      email,
      password: hashedPassword,
      name: displayName || "New User",
      role: "user",
    });

    return res.status(201).json({
      message: "User created successfully",
      user: { id: newUser._id.toString(), email: newUser.email },
    });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      return res.status(409).json({ error: "User already exists with this email" });
    }
    console.error("Signup error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
