import {isIsolatedSocialDatabase} from '../../../lib/social-development';
import {schedulePolicyDate} from '../../../lib/schedule-publication';
import {z} from 'zod';
import {businessDevelopmentEnabled,claimRelationships,claimMethods,claimStatuses} from '../../../lib/business-development';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';
import {loadBusinessDashboard} from '../../../lib/business-dashboard';

export const config={api:{bodyParser:{sizeLimit:'16kb'}}};

const target = z.uuid();
const venueAction = action => z.object({action:z.literal(action),target}).strict();
const decision = action => z.object({action:z.literal(action),target,note:z.string().trim().min(5).max(1000)}).strict();
const input = z.discriminatedUnion('action', [
  z.object({action:z.literal('mine')}).strict(),
  z.object({action:z.literal('queue'),status:z.enum(Object.keys(claimStatuses)),before:z.iso.datetime({offset:true}).optional(),
    before_id:z.uuid().optional()}).strict(),
  z.object({action:z.literal('resolve_calendar_conflict'),target,conflict:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    resolution:z.enum(['retain_correction','accept_source'])}).strict(),
  venueAction('team'),venueAction('accept'),venueAction('dashboard'),
  z.object({action:z.literal('invite'),target,username:z.string().trim().min(1).max(80),role:z.enum(['manager','employee'])}).strict(),
  z.object({action:z.literal('remove'),target,member:z.uuid()}).strict(),
  ...['approve','reject','revoke','suspend'].map(decision),
  z.object({action:z.literal('claim'),target,name:z.string().trim().min(2).max(120),
    relationship:z.enum(Object.keys(claimRelationships)),email:z.email().trim().max(254),phone:z.string().trim().max(40).optional(),
    method:z.enum(Object.keys(claimMethods)),evidence:z.string().trim().min(10).max(2000)}).strict(),
]);

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (!businessDevelopmentEnabled) return res.status(404).end();
  if (req.method!=='POST') {
    res.setHeader('Allow','POST');
    return res.status(405).json({error:'POST required.'});
  }
  const auth=await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const parsed=input.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Check the business details and try again.'});
  const {action,target:venue,...details}=parsed.data;
  if (action==='dashboard') {
    try {
      const result=await loadBusinessDashboard(auth.supabaseAdmin,auth.user.id,venue);
      return result
        ? res.status(200).json({result})
        : res.status(403).json({error:'You do not have active access to this location.'});
    } catch {
      return res.status(500).json({error:'The business dashboard is temporarily unavailable.'});
    }
  }
  if (action==='resolve_calendar_conflict') {
    if (!isIsolatedSocialDatabase(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
        !schedulePolicyDate(process.env.WADUP_SCHEDULE_POLICY_START)) return res.status(404).end();
    const {error}=await auth.supabaseAdmin.rpc('wadup_calendar_resolve_conflict',{
      p_actor:auth.user.id,p_venue:venue,p_conflict:details.conflict,p_resolution:details.resolution,
    });
    if (error) return res.status(({42501:403,P0002:404,'40001':409,'22023':400})[error.code] ?? 500)
      .json({error:'Could not resolve this update. Refresh the calendar and try again.'});
    return res.json({result:true});
  }
  if (action==='claim') {
    if ((details.phone && details.phone.length<5) || (details.method==='phone' && !details.phone)) {
      return res.status(400).json({error:'Enter a valid business phone number.'});
    }
    details.confirmed_email=auth.user.email?.toLowerCase()===details.email.toLowerCase();
  }
  if (Boolean(details.before)!==Boolean(details.before_id)) return res.status(400).json({error:'Invalid queue cursor.'});
  const {data,error}=await auth.supabaseAdmin.rpc('wadup_business_command',{
    actor:auth.user.id,operation:action,target:venue ?? null,details,
  });
  if (error?.code==='23505') return res.status(409).json({error:'You already have a pending claim for this location.'});
  const status={42501:403,P0002:404,22023:422}[error?.code];
  if (status) return res.status(status).json({error:error.message});
  if (error) return res.status(500).json({error:'Business access could not be updated.'});
  return res.status(200).json({result:data});
}
