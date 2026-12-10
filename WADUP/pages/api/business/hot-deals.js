import {z} from 'zod';
import {businessVenueClock} from '../../../lib/business-dashboard';
import {schedulePolicyDate,shiftScheduleDate} from '../../../lib/schedule-publication';
import {hotDealsEnabled,isActiveHotDeal} from '../../../lib/hot-deals';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';
import {supabaseAdmin} from '../supabase-admin';

export const config={api:{bodyParser:{sizeLimit:'12kb'}}};
const uuid=z.uuid();
const revision=z.number().int().positive();
const note=z.string().trim().min(10).max(1000);
const clock=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const offerFields=z.object({
  kind:z.enum(['general','happy_hour']).optional(),
  title:z.string().trim().min(2).max(120),
  terms:z.string().trim().min(10).max(1500),
  evidence:z.string().trim().min(10).max(2000),
  regular_cents:z.number().int().min(1).max(1000000),
  offer_cents:z.number().int().min(0),
  starts_on:z.iso.date(),ends_on:z.iso.date(),
  weekdays:z.array(z.number().int().min(0).max(6)).max(7).refine(list=>new Set(list).size===list.length),
  start_time:clock,end_time:clock,
}).strict();
const validOffer=x=>x.offer_cents<x.regular_cents&&x.starts_on<=x.ends_on&&x.start_time<x.end_time&&
  (x.weekdays.length>0||x.starts_on===x.ends_on);
const offer=offerFields.refine(validOffer,'Check the prices, dates, and times.');
const researchedOffer=offerFields.extend({
  evidence:z.string().trim().min(10).max(1400),
  evidence_url:z.url().max(500).regex(/^https:\/\/[a-z0-9.-]+(?:\/[^\s]*)?$/i),
  verified:z.literal(true),
}).refine(validOffer,'Check the prices, dates, and times.');
const selection={venue:uuid,deal:uuid,revision};
const input=z.discriminatedUnion('action',[
  z.object({action:z.literal('queue')}).strict(),
  z.object({action:z.literal('research_progress')}).strict(),
  z.object({action:z.literal('approve_research'),lead:uuid,offer:researchedOffer,note}).strict(),
  z.object({action:z.literal('list'),venue:uuid}).strict(),
  z.object({action:z.literal('submit'),venue:uuid,offer}).strict(),
  z.object({action:z.literal('revise'),...selection,offer}).strict(),
  ...['withdraw','reconfirm'].map(action=>z.object({action:z.literal(action),...selection}).strict()),
  ...['approve','reject','remove'].map(action=>z.object({action:z.literal(action),...selection,note}).strict()),
  z.object({action:z.literal('report'),venue:uuid,deal:uuid,note}).strict(),
]);

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(!hotDealsEnabled)return res.status(404).end();
  if(req.method==='GET'){
    const venue=z.optional(uuid).safeParse(req.query.venue);
    if(!venue.success)return res.status(400).json({error:'Choose a location.'});
    const month=req.query.month;
    const first=typeof month==='string' && /^\d{4}-\d{2}$/.test(month) ? schedulePolicyDate(month+'-01') : null;
    if(month!==undefined && (!first || !venue.data)) return res.status(400).json({error:'Choose a location and month.'});
    const {data,error}=await supabaseAdmin.rpc('wadup_hot_deals_read',{p_venue:venue.data??null});
    if(error||data?.length===1000)return res.status(503).json({error:'Hot Deals are temporarily unavailable.'});
    const now=new Date();
    if(first){
      const dates=Array.from({length:31},(_,i)=>shiftScheduleDate(first,i)).filter(date=>date.startsWith(month));
      const offers=(data||[]).filter(row=>row.kind==='happy_hour').flatMap(row=>{
        const local=businessVenueClock(row,now);
        const confirmed=businessVenueClock(row,new Date(row.confirmed_at))?.date;
        if(!local || !confirmed) return [];
        const {id,title,terms,regular_cents,offer_cents,start_time,end_time}=row;
        return dates.filter(date=>date>=local.date && date>=confirmed &&
          isActiveHotDeal(row,{date,time:start_time.slice(0,5)},confirmed))
          .map(date=>({id,date,title,terms,regular_cents,offer_cents,start_time,end_time}));
      });
      return res.json({offers});
    }
    const deals=(data||[]).flatMap(row=>{
      const local=businessVenueClock(row,now);
      const confirmed=businessVenueClock(row,new Date(row.confirmed_at))?.date;
      if(!isActiveHotDeal(row,local,confirmed))return [];
      const {id,venue_id,title,terms,regular_cents,offer_cents,weekdays,start_time,end_time,ends_on,origin,kind}=row;
      return [{id,venue_id,title,terms,regular_cents,offer_cents,weekdays,start_time,end_time,ends_on,origin,kind,local_date:local.date}];
    });
    return res.json({deals});
  }
  if(req.method!=='POST')return res.status(405).end();
  const auth=await requireVerifiedSocialUser(req,res);
  if(!auth)return;
  const parsed=input.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Check the offer details and try again.'});
  const v=parsed.data;
  const {data,error}=v.action==='approve_research'
    ? await auth.supabaseAdmin.rpc('wadup_approve_researched_hot_deal',{
      p_actor:auth.user.id,p_lead:v.lead,p_offer:v.offer,p_note:v.note,
    })
    : v.action==='research_progress'
      ? await auth.supabaseAdmin.rpc('wadup_venue_research_progress',{p_actor:auth.user.id})
      : await auth.supabaseAdmin.rpc('wadup_hot_deal_command',{
    p_actor:auth.user.id,p_action:v.action,p_venue:v.venue??null,p_deal:v.deal??null,
    p_revision:v.revision??null,p_input:v.offer??{},p_note:v.note??null,
  });
  if(error){
    const status={42501:403,P0002:404,'40001':409,'22023':400,'23514':400,'23502':400}[error.code]??500;
    return res.status(status).json({error:status===500?'Hot Deals are temporarily unavailable.':error.message});
  }
  if(v.action==='queue'){
    const research=await auth.supabaseAdmin.rpc('wadup_hot_deal_research_queue',{p_actor:auth.user.id});
    if(research.error)return res.status(503).json({error:'Research leads are temporarily unavailable.'});
    return res.json({result:[...(data??[]),...(research.data??[])]});
  }
  return res.json({result:data});
}
