import {supabaseAdmin} from '../supabase-admin';
import {canEditVenueFromProfile,requireAdmin} from './_authAdmin';
import {viewportInventoryEnabled} from '../../../lib/viewport-inventory';

const actions=new Set(['status','pause','resume','limit','retry','refresh','claim','finish']);
const workerActions=new Set(['worker_status','worker_stop','worker_arm_supervised','worker_limit','worker_issue','worker_revoke','worker_review']);
export const config={api:{bodyParser:{sizeLimit:'220kb'}}};

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(!viewportInventoryEnabled)return res.status(404).end();
  if(!['GET','POST'].includes(req.method))return res.status(405).end();
  try{
    const auth=await requireAdmin(req);
    if(!await canEditVenueFromProfile(auth))return res.status(403).json({error:'Super admin access required'});
    const action=req.method==='GET'?'status':req.body?.action;
    const input=req.method==='GET'?{status:req.query.status,offset:req.query.offset}:req.body?.data??{};
    if((!actions.has(action)&&!workerActions.has(action))||!input||typeof input!=='object'||Array.isArray(input))
      return res.status(400).json({error:'Choose a research action'});
    const {data,error}=await supabaseAdmin.rpc(workerActions.has(action)?'wadup_research_worker_admin':'wadup_venue_research_queue',{
      p_actor:auth.user.id,p_action:action,p_data:input,
    });
    if(error){
      if(['22023','22P02','22007','22008'].includes(error.code))return res.status(400).json({error:error.code==='22023'?error.message:'Invalid research input'});
      if(error.code==='42501')return res.status(403).json({error:'Super admin access required'});
      console.error('Venue research queue:',error.message);
      return res.status(503).json({error:'Research queue is temporarily unavailable'});
    }
    return res.json(data);
  }catch(error){
    console.error('Venue research queue:',error.message);
    return res.status(503).json({error:'Research queue is temporarily unavailable'});
  }
}
