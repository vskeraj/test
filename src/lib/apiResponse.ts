import type { NextApiResponse } from "next";

// All API error responses use a single `{ error: string }` shape so clients can
// read one field consistently. Success payloads return their own data/message.

/** Sets the `Allow` header and returns a 405 with the standard error shape. */
export function methodNotAllowed(res: NextApiResponse, allowed: string[]) {
  res.setHeader("Allow", allowed);
  return res.status(405).json({ error: "Method not allowed" });
}
