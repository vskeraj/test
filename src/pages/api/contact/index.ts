import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import dbConnect from "@/lib/mongodb";
import Message from "@/models/Message";
import { sendMail } from "@/lib/mailer";
import { requireAdmin } from "@/lib/auth";
import { applyRateLimit } from "@/lib/rateLimit";
import { methodNotAllowed } from "@/lib/apiResponse";

// Mirrors the client-side schema so submissions are validated on the server too.
const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(255),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(10).max(1000),
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  await dbConnect();

  if (req.method === "POST") {
    if (!applyRateLimit(req, res, "contact", { limit: 5, windowMs: 15 * 60 * 1000 })) {
      return;
    }

    // Public endpoint — anyone can send a message.
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid form data", issues: parsed.error.flatten().fieldErrors });
    }
    const doc = await Message.create(parsed.data);

    // Notify the admin by email. The message is already stored, so a mail
    // failure must not fail the request — just log it.
    const recipient = process.env.CONTACT_RECIPIENT || process.env.SMTP_USER || process.env.EMAIL_FROM;
    if (recipient) {
      const { name, email, subject, message } = parsed.data;
      const safeNameHeader = stripHeaderBreaks(name);
      const safeSubjectHeader = stripHeaderBreaks(subject);
      const safeNameHtml = escapeHtml(name);
      const safeEmailHtml = escapeHtml(email);
      const safeSubjectHtml = escapeHtml(subject);
      const safeMessageHtml = escapeHtml(message);

      try {
        await sendMail({
          to: recipient,
          replyTo: { name: safeNameHeader, address: email },
          subject: `📬 New contact message: ${safeSubjectHeader}`,
          text: `From: ${name} <${email}>\nSubject: ${subject}\n\n${message}`,
          html: `
            <div style="font-family:sans-serif;max-width:520px;margin:auto">
              <h2 style="color:#b45309">New contact message</h2>
              <p><strong>From:</strong> ${safeNameHtml} &lt;${safeEmailHtml}&gt;</p>
              <p><strong>Subject:</strong> ${safeSubjectHtml}</p>
              <p style="white-space:pre-wrap;border-left:3px solid #f59e0b;padding-left:12px;color:#333">${safeMessageHtml}</p>
              <p style="color:#888;font-size:12px">Reply directly to this email to respond to ${safeNameHtml}.</p>
            </div>`,
        });
      } catch (err) {
        console.error("[contact] failed to email admin:", err);
      }
    }

    return res.status(201).json({ success: true, id: doc._id.toString() });
  }

  if (req.method === "GET") {
    const adminSession = await requireAdmin(req, res);
    if (!adminSession) return;
    const messages = await Message.find({}).sort({ createdAt: -1 });
    return res.status(200).json(JSON.parse(JSON.stringify(messages)));
  }

  return methodNotAllowed(res, ["POST", "GET"]);
}
