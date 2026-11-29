import {z} from 'zod';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';

const settings = z.object({
  display_name: z.string().trim().max(60),
  biography: z.string().trim().max(500),
  public_hometown: z.string().trim().max(100),
}).strict();

export default async function handler(req, res) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).end();
  }
  const auth = await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const input = settings.safeParse(req.body);
  if (!input.success) return res.status(400).json({error: 'Check the length of the profile fields.'});
  const fields = Object.fromEntries(Object.entries(input.data).map(([key,value]) => [key, value || null]));
  const {error} = await auth.supabaseAdmin.from('profiles').update(fields).eq('id',auth.user.id);
  if (error) return res.status(500).json({error: 'Could not save your profile.'});
  return res.json(fields);
}
