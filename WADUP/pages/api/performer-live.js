import {z} from 'zod';
import timeZoneAt from '@photostructure/tz-lookup';
import {performersEnabled} from '../../lib/performers';
import {requireVerifiedSocialUser} from '../../lib/verified-social-user';
import {supabaseAdmin} from './supabase-admin';

export const config={api:{bodyParser:{sizeLimit:'4kb'}}};

const command=(action,fields={})=>z.object({action:z.literal(action),target:z.uuid(),date:z.iso.date(),...fields}).strict();
const input=z.discriminatedUnion('action',[
  command('challenge'),command('end'),command('confirm'),
  command('terminate',{note:z.string().trim().min(10).max(500)}),
  command('start',{challenge:z.uuid(),consent:z.literal(true),lat:z.number().min(-90).max(90),
    lng:z.number().min(-180).max(180),accuracy:z.number().positive().max(1000),capturedAt:z.number().int().min(0).max(8640000000000000)}),
]);

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(!performersEnabled)return res.status(404).end();
  if(req.method==='GET'){
    const {data,error}=await supabaseAdmin.rpc('wadup_performer_live_feed');
    return error?res.status(503).json({error:'LIVE status is unavailable.'}):res.json({live:data});
  }
  if(req.method!=='POST'){
    res.setHeader('Allow','GET, POST');
    return res.status(405).end();
  }
  const auth=await requireVerifiedSocialUser(req,res);
  if(!auth)return;
  const parsed=input.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Check the performance and device sample.'});
  const {action,target,date,...details}=parsed.data;
  const call=(name,values)=>auth.supabaseAdmin.rpc('wadup_performer_live_command',{
    actor:auth.user.id,action:name,target,day:date,input:values,
  });
  const sendError=error=>{
    const status={42501:403,P0002:404,22023:422}[error.code]||500;
    return res.status(status).json({error:status===500?'Could not update LIVE status.':error.message});
  };
  if(action==='challenge'||action==='start'){
    const {data,error}=await call('context',{});
    if(error)return sendError(error);
    try{Object.assign(details,{zone:timeZoneAt(data.lat,data.lng),venue:data.venue,revision:data.revision});}
    catch{return res.status(422).json({error:'Venue-local check-in is unavailable.'});}
  }
  const {data,error}=await call(action,details);
  if(error)return sendError(error);
  if(data.error)return res.status(data.status).json({error:data.error});
  return res.json(data);
}
