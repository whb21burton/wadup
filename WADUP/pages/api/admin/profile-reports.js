import {socialDevelopmentEnabled} from '../../../lib/social-development';
import {z} from 'zod';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';
import {getAdminRole,isSuperAdmin} from '../../../lib/admin';

const report=z.object({target:z.uuid(),reporter:z.uuid()}).strict();

export default async function handler(req,res) {
  if (!['GET','PATCH'].includes(req.method)) {
    res.setHeader('Allow','GET, PATCH');
    return res.status(405).end();
  }
  if (!socialDevelopmentEnabled) return res.status(404).end();
  const auth=await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const {user,supabaseAdmin}=auth;
  if (!isSuperAdmin(await getAdminRole(supabaseAdmin,user.id))) {
    return res.status(403).json({error:'Profile reports require super-admin access.'});
  }
  if (req.method==='GET') {
    const {data,error}=await supabaseAdmin.rpc('wadup_profile_reports');
    if (error) return res.status(500).json({error:'Could not load profile reports.'});
    return res.json({reports:data || []});
  }
  const input=report.safeParse(req.body);
  if (!input.success) return res.status(400).json({error:'Choose a valid report.'});
  const {error}=await supabaseAdmin.rpc('wadup_review_profile_report',{profile_id:input.data.target,reporter_id:input.data.reporter});
  if (error) return res.status(500).json({error:'Could not mark the report as reviewed.'});
  return res.json({success:true});
}
