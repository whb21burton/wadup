import {socialDevelopmentEnabled} from '../../../lib/social-development';
import {z} from 'zod';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';

const presence = z.object({
  venueId:z.uuid(),consent:z.literal(true),audience:z.enum(['none','all','selected']),
  friends:z.array(z.uuid()).max(30),
  lat:z.number().min(-90).max(90),lng:z.number().min(-180).max(180),
  accuracy:z.number().positive().max(1000),capturedAt:z.number().int(),
  performance:z.string().min(1).max(400).optional(),
}).strict();

export default async function handler(req,res) {
  if (!['POST','DELETE'].includes(req.method)) {
    res.setHeader('Allow','POST, DELETE');
    return res.status(405).end();
  }
  if (!socialDevelopmentEnabled) return res.status(404).end();
  const auth=await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  let response;
  if (req.method==='DELETE') {
    response=await auth.supabaseAdmin.rpc('wadup_end_presence',{actor:auth.user.id});
  } else {
    const input=presence.safeParse(req.body);
    if (!input.success || Math.abs(Date.now()-input.data.capturedAt)>60_000) {
      return res.status(400).json({error:'Consent and a recent device location are required.'});
    }
    const data=input.data;
    response=await auth.supabaseAdmin.rpc('wadup_verify_presence',{
      actor:auth.user.id,target:data.venueId,sample_lat:data.lat,sample_lng:data.lng,accuracy_meters:data.accuracy,
      audience:data.audience,selected:data.friends,performance:data.performance || null,
    });
  }
  if (response.error) return res.status(response.error.code==='22023'?422:500).json({
    error:response.error.code==='22023' ? response.error.message : 'Could not update check-in sharing.',
  });
  return res.json({presence:response.data || null});
}
