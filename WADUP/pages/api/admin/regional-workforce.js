import {supabaseAdmin} from '../supabase-admin';
import {canEditVenueFromProfile,requireAdmin} from './_authAdmin';

const actions=new Set(['status','territory_pause','agent_pause','plan_agent','plan_due','chain_decide','claim_supervised','finish_supervised']);
const evidenceActions={evidence_status:'status',evidence_enqueue:'enqueue',evidence_category_decide:'category_decide'};
const visibilityActions={visibility_status:'status',visibility_set:'set'};
export const config={api:{bodyParser:{sizeLimit:'120kb'}}};

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://abershsbvasnmexgaeje.supabase.co')return res.status(404).end();
  if(req.method!=='GET'&&req.method!=='POST'){
    res.setHeader('Allow','GET, POST');
    return res.status(405).end();
  }
  try{
    const auth=await requireAdmin(req);
    if(!await canEditVenueFromProfile(auth))return res.status(403).json({error:'Super admin access required'});
    const action=req.method==='GET'?'status':req.body?.action;
    const data=req.method==='GET'?{}:req.body?.data??{};
    const evidence=Object.hasOwn(evidenceActions,action);
    const visibility=Object.hasOwn(visibilityActions,action);
    if((!evidence&&!visibility&&!actions.has(action))||typeof data!=='object'||Array.isArray(data))return res.status(400).json({error:'Invalid command'});
    const outcome=await supabaseAdmin.rpc(evidence?'wadup_regional_operations':visibility?'wadup_regional_visibility':'wadup_regional_command',{
      p_actor:auth.user.id,p_action:evidence?evidenceActions[action]:visibility?visibilityActions[action]:action,p_data:data,
    });
    if(outcome.error?.code==='42501')return res.status(403).json({error:'Super admin access required'});
    if(outcome.error?.code==='22023')return res.status(409).json({error:outcome.error.message});
    if(['23502','23503','23514','22P02'].includes(outcome.error?.code))return res.status(400).json({error:'The evidence packet or decision is invalid.'});
    if(outcome.error?.code==='P0002')return res.status(404).json({error:'Territory, agent or chain not found'});
    if(outcome.error)throw Error(outcome.error.message);
    return res.json(outcome.data);
  }catch(error){
    console.error('Regional command:',error.message);
    return res.status(503).json({error:'The Agent Command Center is temporarily unavailable'});
  }
}
