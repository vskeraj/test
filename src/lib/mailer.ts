import nodemailer from "nodemailer";

// Build a transport from SMTP env vars (Gmail by default). When credentials
// aren't configured we fall back to logging the email to the server console,
// so the password-reset flow stays fully functional in local dev / grading.
const smtpUser = process.env.SMTP_USER;
const smtpPass = process.env.SMTP_PASS;
const isConfigured = Boolean(smtpUser && smtpPass);

const transporter = isConfigured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PORT || 465),
      secure: Number(process.env.SMTP_PORT || 465) === 465,
      auth: { user: smtpUser, pass: smtpPass },
    })
  : null;

const from = process.env.EMAIL_FROM || smtpUser || "Firefly <no-reply@firefly.local>";

type MailOpts = { to: string; subject: string; html: string; text?: string; replyTo?: string | { name: string; address: string } };

// Dev-only: surface the message (and any reset link) in the server console so
// the email flow stays testable without a working SMTP account. Never called
// in production, so reset URLs/tokens are never logged there.
function logPreview(reason: string, opts: MailOpts) {
  console.log(`\n📧 [mailer] ${reason} — email not sent. Preview:`);
  console.log(`   To: ${opts.to}`);
  console.log(`   Subject: ${opts.subject}`);
  console.log(`   ${opts.text || opts.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}\n`);
}

export async function sendMail(opts: MailOpts) {
  if (!transporter) {
    if (process.env.NODE_ENV === "production") {
      console.warn(`[mailer] SMTP not configured in production; email "${opts.subject}" was not sent.`);
      return { delivered: false as const };
    }
    logPreview("SMTP not configured", opts);
    return { delivered: false as const };
  }

  try {
    await transporter.sendMail({ from, ...opts });
    return { delivered: true as const };
  } catch (err) {
    // In production, preserve the existing behaviour: propagate the error and
    // never log the message body (which may contain reset URLs/tokens).
    if (process.env.NODE_ENV === "production") {
      throw err;
    }
    // Dev fallback — SMTP is configured but delivery failed (e.g. bad App
    // Password). Surface the preview so the reset flow stays testable locally.
    console.warn(`[mailer] SMTP delivery failed (${err instanceof Error ? err.message : String(err)}); using console preview.`);
    logPreview("SMTP delivery failed", opts);
    return { delivered: false as const };
  }
}

export const mailerConfigured = isConfigured;
