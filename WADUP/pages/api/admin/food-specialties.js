import {z} from 'zod';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';
import {canAccessCity,getAdminRole} from '../../../lib/admin';

const update=z.object({venueId:z.uuid(),foods:z.array(z.string().min(1).max(40)).max(40)}).strict();

export default async function handler(req,res) {
  if (req.method!=='PATCH') {
    res.setHeader('Allow','PATCH');
    return res.status(405).end();
  }
  const auth=await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const input=update.safeParse(req.body);
  if (!input.success) return res.status(400).json({error:'Choose a venue and standardized food specialties.'});
  const {supabaseAdmin,user}=auth;
  const [{data:venue},role]=await Promise.all([
    supabaseAdmin.from('venues').select('city').eq('id',input.data.venueId).maybeSingle(),
    getAdminRole(supabaseAdmin,user.id),
  ]);
  if (!venue || !canAccessCity(role,venue.city)) return res.status(403).json({error:'Venue administration access is required.'});
  const {error}=await supabaseAdmin.rpc('wadup_replace_food_specialties',{target:input.data.venueId,foods:input.data.foods});
  if (error) return res.status(error.code==='22023'?422:500).json({
    error:error.code==='22023'?error.message:'Could not save the specialties.',
  });
  return res.json({success:true});
}
