import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { methodNotAllowed } from "@/lib/apiResponse";
import dbConnect from "@/lib/mongodb";
import Product from "@/models/Product";
import {
  chatCompletion,
  GeminiConfigError,
  type ChatMessage,
} from "@/lib/gemini";

// Validate the running chat history: defensively cap how many messages and how
// much text we'll forward to Gemini per request.
const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      })
    )
    .min(1)
    .max(20),
});

const BASE_SYSTEM_PROMPT =
  "You are Pip, a warm and knowledgeable librarian for the Firefly online bookstore. " +
  "You help customers discover their next great read: recommend books, suggest authors and " +
  "genres, and chat about reading. Keep answers concise and friendly (a few sentences), and " +
  "when you recommend titles, briefly say why. Only talk about books and reading; if asked " +
  "about something unrelated, gently steer the conversation back to books.";

// Optionally ground recommendations in the live catalogue. Failures here are
// non-fatal — the bot still works without catalogue context.
async function catalogContext(): Promise<string> {
  try {
    await dbConnect();
    const books = await Product.find({}, "title author category")
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    if (books.length === 0) return "";
    const lines = books
      .map((b) => {
        const cat = b.category ? ` [${b.category}]` : "";
        return `- "${b.title}" by ${b.author}${cat}`;
      })
      .join("\n");
    return (
      "\n\nHere are some titles currently available in the Firefly store. Prefer recommending " +
      "from this list when it fits the customer's taste:\n" +
      lines
    );
  } catch (err) {
    console.error("[chat] failed to load catalogue context:", err);
    return "";
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return methodNotAllowed(res, ["POST"]);
  }

  // The chatbot is exclusive to customers — admins may not use it.
  const session = await requireAuth(req, res);
  if (!session) return;
  if (session.user.role === "admin") {
    return res.status(403).json({ error: "The chatbot is available to customers only." });
  }

  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", issues: parsed.error.flatten().fieldErrors });
  }

  const systemPrompt = BASE_SYSTEM_PROMPT + (await catalogContext());
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    ...parsed.data.messages,
  ];

  try {
    const reply = await chatCompletion(messages);
    return res.status(200).json({ reply });
  } catch (err) {
    if (err instanceof GeminiConfigError) {
      return res.status(500).json({ error: "The chatbot is not configured." });
    }
    console.error("[chat] Gemini request failed:", err);
    return res.status(502).json({ error: "The chatbot is temporarily unavailable. Please try again." });
  }
}
