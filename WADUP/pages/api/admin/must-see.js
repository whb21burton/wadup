import { supabaseAdmin } from '../supabase-admin';
import { requireAdmin, canEditVenueFromProfile } from './_authAdmin';
import { z } from 'zod';

const decision=z.object({venueId:z.uuid(),include:z.boolean(),reason:z.string().trim().min(8).max(500)}).strict();

export default async function handler(req,res){
  if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
  const auth=await requireAdmin(req);
  if(!auth||!await canEditVenueFromProfile(auth))return res.status(403).json({error:'Super-admin access required'});
  const input=decision.safeParse(req.body);
  if(!input.success)return res.status(400).json({error:'Choose a destination and record the reason for your decision'});
  const {venueId,include,reason}=input.data;
  const {error}=await supabaseAdmin.rpc('wadup_decide_must_see',{
    actor_id:auth.user.id,target:venueId,include,review_reason:reason,
  });
  if(error?.code==='P0002')return res.status(404).json({error:'Eligible venue not found'});
  if(error?.code==='42501')return res.status(403).json({error:'Super-admin access required'});
  if(error)return res.status(500).json({error:'Could not save the Must-See decision'});
  return res.status(200).json({success:true});
}
