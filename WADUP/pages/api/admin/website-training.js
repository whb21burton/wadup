import {supabaseAdmin} from '../supabase-admin';
import {canEditVenueFromProfile,requireAdmin} from './_authAdmin';
import {trainingCases,trainingStrategies} from '../../../lib/website-training';

const devUrl='https://abershsbvasnmexgaeje.supabase.co';
const actions=new Set(['missed','correction','lesson']);
export const config={api:{bodyParser:{sizeLimit:'8kb'}}};

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(process.env.NEXT_PUBLIC_SUPABASE_URL!==devUrl)return res.status(404).end();
  if(req.method!=='GET'&&req.method!=='POST'){
    res.setHeader('Allow','GET, POST');
    return res.status(405).end();
  }
  try{
    const auth=await requireAdmin(req);
    if(!await canEditVenueFromProfile(auth))return res.status(403).json({error:'Super admin access required'});
    const input=req.method==='GET'?req.query:req.body;
    const venue=trainingCases.find(item=>item.key===input?.venue);
    if(!venue)return res.status(400).json({error:'Select a training venue'});
    const run=venue.run?.key??'awaiting-training';
    const kind=req.method==='POST'?input.kind:null;
    const note=typeof input.note==='string'?input.note.trim():null;
    const strategy=kind==='lesson'?input.strategy:null;
    if(req.method==='POST'&&(!actions.has(kind)||!note||note.length<8||note.length>1600||
       (kind==='lesson'&&!Object.hasOwn(trainingStrategies,strategy)))){
      return res.status(400).json({error:'Choose a feedback type and enter 8–1600 characters.'});
    }
    const {data,error}=await supabaseAdmin.rpc('wadup_website_training_feedback',{
      p_actor:auth.user.id,p_venue:venue.key,p_run:run,p_kind:kind,p_note:note,p_strategy:strategy,
    });
    if(error?.code==='42501')return res.status(403).json({error:'Super admin access required'});
    if(error)throw Error(error.message);
    return res.json({venue,venues:trainingCases.map(({key,name})=>({key,name})),strategies:trainingStrategies,feedback:data});
  }catch(error){
    console.error('Website training:',error.message);
    return res.status(503).json({error:'Website training is temporarily unavailable'});
  }
}
