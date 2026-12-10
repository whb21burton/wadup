import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {performersEnabled,performerKinds,performanceKinds,performerOccurrences} from '../../lib/performers';
import {requireVerifiedSocialUser} from '../../lib/verified-social-user';
import {sanitizePhoto} from '../../lib/sanitize-photo';
import {supabaseAdmin} from './supabase-admin';

export const config={api:{bodyParser:{sizeLimit:'3mb'}}};
const uuid=z.uuid();
const revision=z.number().int().min(1);
const note=z.string().trim().min(10).max(500);
const https=z.url({protocol:/^https$/}).max(500).refine(value=>{
  const url=new URL(value);return !url.username&&!url.password;
});
const clock=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const base=(action,fields={})=>z.object({action:z.literal(action),...fields}).strict();
const input=z.discriminatedUnion('action',[
  base('mine'),base('queue'),base('venue_queue',{target:uuid}),
  base('submit',{revision:revision.optional(),stage_name:z.string().trim().min(2).max(80),kind:z.enum(Object.keys(performerKinds)),
    genre:z.string().trim().max(80),biography:z.string().trim().max(1600),links:z.object({website:https.optional(),instagram:https.optional(),youtube:https.optional(),facebook:https.optional(),tiktok:https.optional()}).strict()}),
  base('cover',{revision,image:z.string().max(2800000).nullable()}),
  ...['approve','suspend','dispute','remove','restore','uphold'].map(action=>base(action,{target:uuid,revision,note})),
  base('occurrence',{target:uuid,revision,date:z.iso.date(),mode:z.enum(['cancel','reschedule']),
    new_date:z.iso.date().optional(),start_time:clock.optional(),end_time:clock.optional()}),
  base('cancel',{target:uuid,revision}),base('report',{target:uuid,note}),base('dismiss_report',{target:uuid,reporter:uuid,note}),
  base('save',{target:uuid.optional(),revision:revision.optional(),venue_id:uuid,title:z.string().trim().min(2).max(120),
    description:z.string().trim().max(1600),kind:z.enum(Object.keys(performanceKinds)),starts_on:z.iso.date(),ends_on:z.iso.date(),
    weekdays:z.array(z.number().int().min(0).max(6)).max(7).refine(days=>new Set(days).size===days.length),
    start_time:clock,end_time:clock,ticket_url:https.nullable(),price_cents:z.number().int().min(0).max(1000000).nullable()}),
]);

async function publicRead(req,res){
  const query=z.object({member:uuid.optional(),venue:uuid.optional(),from:z.iso.date(),to:z.iso.date()}).strict().safeParse(req.query);
  if(!query.success)return res.status(400).json({error:'Choose a valid calendar range.'});
  const {member,venue,from,to}=query.data;
  const days=(Date.parse(to)-Date.parse(from))/86400000;
  if(days<0||days>(member||venue?62:6))return res.status(400).json({error:'Choose a shorter calendar range.'});
  const {data,error}=await supabaseAdmin.rpc('wadup_performer_public',{p_member:member??null,p_venue:venue??null,p_from:from,p_to:to});
  if(error || !data || data.series.length===1000)return res.status(503).json({error:'Performer schedules are temporarily unavailable.'});
  return res.json({profile:data.profile,events:performerOccurrences(data.series,from,to)});
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(!performersEnabled)return res.status(404).end();
  if(req.method==='GET')return publicRead(req,res);
  if(req.method!=='POST')return res.status(405).end();
  const auth=await requireVerifiedSocialUser(req,res);
  if(!auth)return;
  const parsed=input.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Check the performer form, dates, and links.'});
  const {action,target,...details}=parsed.data;
  if(action==='save' && (details.start_time>=details.end_time || details.starts_on>details.ends_on ||
    (!details.weekdays.length && details.starts_on!==details.ends_on)))return res.status(400).json({error:'Check the performance dates and times.'});
  const call=values=>auth.supabaseAdmin.rpc('wadup_performer_command',{p_actor:auth.user.id,p_action:action,p_target:target??null,p_data:values});
  let result;
  if(action==='cover'){
    let path=null;
    const bucket=auth.supabaseAdmin.storage.from('profile-avatars');
    if(details.image){
      let bytes;
      try{bytes=await sanitizePhoto(details.image,1200);if(bytes.length>262144)bytes=await sanitizePhoto(details.image,720);if(bytes.length>262144)bytes=await sanitizePhoto(details.image,512);}catch{return res.status(400).json({error:'Choose a supported image under 2 MB.'});}
      path=auth.user.id+'/'+randomUUID()+'.webp';
      const upload=await bucket.upload(path,bytes,{contentType:'image/webp',cacheControl:'300'});
      if(upload.error)return res.status(503).json({error:'Could not upload the cover.'});
    }
    result=await call({revision:details.revision,path});
    if(result.error && path)await bucket.remove([path]);
    if(!result.error && result.data?.previous?.startsWith(auth.user.id+'/'))await bucket.remove([result.data.previous]);
  }else result=await call(details);
  if(result.error){
    const status={42501:403,P0002:404,40001:409,23505:409,23514:400,22023:400}[result.error.code]||500;
    return res.status(status).json({error:status===500?'Performer request failed.':result.error.code==='23514'?'Check the dates, recurrence and prices.':result.error.message});
  }
  return res.json({result:result.data});
}
