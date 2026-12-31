import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import type { Session } from "next-auth";
import { authOptions } from "@/pages/api/auth/[...nextauth]";

export interface AuthenticatedSession extends Session {
  user: NonNullable<Session["user"]> & {
    id: string;
    role: "user" | "admin";
  };
}

/** Require an authenticated NextAuth session; sends 401 and returns null otherwise. */
export async function requireAuth(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<AuthenticatedSession | null> {
  const session = await getServerSession(req, res, authOptions);
  if (!session || !(session.user as { id?: string } | undefined)?.id) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  return session as AuthenticatedSession;
}

/** Require an authenticated admin session; sends 401 or 403 and returns null otherwise. */
export async function requireAdmin(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<AuthenticatedSession | null> {
  const session = await requireAuth(req, res);
  if (!session) return null;
  if (session.user.role !== "admin") {
    res.status(403).json({ error: "Forbidden" });
    return null;
  }
  return session;
}
