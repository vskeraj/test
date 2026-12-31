import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import dbConnect from '@/lib/mongodb';
import User from '@/models/User';
import { requireAuth } from '@/lib/auth';
import { methodNotAllowed } from '@/lib/apiResponse';

// The User schema stores the display name as `name`.
const profileSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAuth(req, res);
  if (!session) return;
  const userId = session.user.id;

  await dbConnect();

  if (req.method === 'GET') {
    const user = await User.findById(userId).select('name email role');
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.status(200).json({ name: user.name, email: user.email, role: user.role });
  }

  if (req.method === 'PUT') {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid data', issues: parsed.error.flatten().fieldErrors });
    }
    const updated = await User.findByIdAndUpdate(
      userId,
      { name: parsed.data.name },
      { new: true }
    ).select('name email role');
    if (!updated) return res.status(404).json({ error: 'User not found' });
    return res.status(200).json({ name: updated.name, email: updated.email, role: updated.role });
  }

  return methodNotAllowed(res, ['GET', 'PUT']);
}
