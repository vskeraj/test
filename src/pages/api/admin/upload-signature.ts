import type { NextApiRequest, NextApiResponse } from "next";
import { requireAdmin } from "@/lib/auth";
import { methodNotAllowed } from "@/lib/apiResponse";
import {
  cloudinaryConfigured,
  cloudinaryConfig,
  signUploadParams,
  UPLOAD_FOLDER,
} from "@/lib/cloudinary";

// Returns a short-lived signature so an admin's browser can upload a book image
// straight to Cloudinary without the image bytes passing through this server.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return methodNotAllowed(res, ["POST"]);
  }

  const adminSession = await requireAdmin(req, res);
  if (!adminSession) return;

  if (!cloudinaryConfigured) {
    return res.status(500).json({ error: "Image uploads are not configured." });
  }

  const timestamp = Math.round(Date.now() / 1000).toString();
  const folder = UPLOAD_FOLDER;
  const signature = signUploadParams({ folder, timestamp });

  return res.status(200).json({
    cloudName: cloudinaryConfig.cloudName,
    apiKey: cloudinaryConfig.apiKey,
    timestamp,
    folder,
    signature,
  });
}
