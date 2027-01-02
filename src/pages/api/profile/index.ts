import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import dbConnect from '@/lib/mongodb';
import User from '@/models/User';
import { requireAuth } from '@/lib/auth';
import { addressSchema, phoneSchema, normalizePhone } from '@/lib/validators';
import { methodNotAllowed } from '@/lib/apiResponse';

// The User schema stores the display name as `name`.
const profileSchema = z.object({
  name: z.string().trim().min(1).max(100),
  address: addressSchema.optional(),
  phone: phoneSchema.optional(),
});

const emptyAddress = { city: '', road: '', houseNumber: '' };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAuth(req, res);
  if (!session) return;
  const userId = session.user.id;

  await dbConnect();

  if (req.method === 'GET') {
    const user = await User.findById(userId).select('name email role address phone');
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.status(200).json({
      name: user.name,
      email: user.email,
      role: user.role,
      address: user.address ?? emptyAddress,
      phone: user.phone ?? '',
    });
  }

  if (req.method === 'PUT') {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid data', issues: parsed.error.flatten().fieldErrors });
    }
    const update: { name: string; address?: typeof emptyAddress; phone?: string } = {
      name: parsed.data.name,
    };
    if (parsed.data.address) update.address = parsed.data.address;
    if (parsed.data.phone) update.phone = normalizePhone(parsed.data.phone);
    const updated = await User.findByIdAndUpdate(userId, update, { new: true }).select(
      'name email role address phone'
    );
    if (!updated) return res.status(404).json({ error: 'User not found' });
    return res.status(200).json({
      name: updated.name,
      email: updated.email,
      role: updated.role,
      address: updated.address ?? emptyAddress,
      phone: updated.phone ?? '',
    });
  }

  return methodNotAllowed(res, ['GET', 'PUT']);
}
