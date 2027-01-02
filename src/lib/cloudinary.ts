import crypto from "crypto";

// Cloudinary credentials. The secret stays server-side; the browser only ever
// receives a short-lived signature for a direct (signed) upload.
const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
const apiKey = process.env.CLOUDINARY_API_KEY;
const apiSecret = process.env.CLOUDINARY_API_SECRET;

export const cloudinaryConfigured = Boolean(cloudName && apiKey && apiSecret);
export const cloudinaryConfig = { cloudName, apiKey };

// All book images land in this Cloudinary folder.
export const UPLOAD_FOLDER = "firefly/books";

/**
 * Produce the SHA-1 signature Cloudinary expects for a signed upload: the
 * to-sign params sorted and joined as `key=value&...`, with the API secret
 * appended. `file` and `api_key` are never part of the signature.
 */
export function signUploadParams(params: Record<string, string>): string {
  if (!apiSecret) throw new Error("Cloudinary is not configured");
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return crypto.createHash("sha1").update(toSign + apiSecret).digest("hex");
}
