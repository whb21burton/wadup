import {socialDevelopmentEnabled} from '../../../lib/social-development';
import {z} from 'zod';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';

const action = z.object({
  profileId:z.uuid(),
  action:z.enum(['follow','unfollow','block','unblock','report']),
  message:z.string().trim().min(1).max(500).optional(),
}).strict();

export default async function handler(req,res) {
  if (req.method!=='POST') {
    res.setHeader('Allow','POST');
    return res.status(405).end();
  }
  if (!socialDevelopmentEnabled) return res.status(404).end();
  const auth=await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const input=action.safeParse(req.body);
  if (!input.success) return res.status(400).json({error:'Choose a valid profile action.'});
  const {data}=input;
  const {error}=await auth.supabaseAdmin.rpc('wadup_change_connection',{
    actor:auth.user.id,profile_id:data.profileId,action:data.action,message:data.message || null,
  });
  if (error) return res.status(error.code==='22023'?422:500).json({error:'This profile action is unavailable.'});
  return res.json({success:true});
}
