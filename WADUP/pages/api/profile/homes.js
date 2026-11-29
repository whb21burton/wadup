import {z} from 'zod';
import {requireVerifiedSocialUser} from '../../../lib/verified-social-user';
import {matchResidentialAddress} from '../../../lib/residential-geocoder';

const slot = z.number().int().min(1).max(2);
const address = z.object({
  slot, consent:z.literal(true),
  street:z.string().trim().min(4).max(120).regex(/^\d/),
  city:z.string().trim().min(1).max(100),
  state:z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  zip:z.string().trim().regex(/^\d{5}$/),
}).strict();
const observation = z.object({
  consent:z.literal(true),
  lat:z.number().min(-90).max(90),
  lng:z.number().min(-180).max(180),
  accuracy:z.number().positive().max(1000),
  captured_at:z.number().int(),
}).strict();

export default async function handler(req,res) {
  if (!['GET','PUT','POST','DELETE'].includes(req.method)) {
    res.setHeader('Allow','GET, PUT, POST, DELETE');
    return res.status(405).end();
  }
  const auth = await requireVerifiedSocialUser(req,res);
  if (!auth) return;
  const {user,supabaseAdmin} = auth;
  let error;
  if (req.method === 'PUT') {
    const input = address.safeParse(req.body);
    if (!input.success) return res.status(400).json({error:'Enter a US street address and consent to an address lookup.'});
    let match;
    try { match = await matchResidentialAddress(input.data); }
    catch { return res.status(503).json({error:'Address lookup is temporarily unavailable.'}); }
    if (!match) return res.status(422).json({error:'No single matching address was found. Check your street address, state and ZIP.'});
    ({error} = await supabaseAdmin.rpc('wadup_set_home',{
      member:user.id,home_slot:input.data.slot,matched_address:match.address,home_lat:match.lat,home_lng:match.lng,home_zone:match.zone,
    }));
  } else if (req.method === 'POST') {
    const input = observation.safeParse(req.body);
    if (!input.success || Math.abs(Date.now()-input.data.captured_at)>60_000) {
      return res.status(400).json({error:'A recent device location and explicit consent are required.'});
    }
    ({error} = await supabaseAdmin.rpc('wadup_record_home_day',{member:user.id,sample_lat:input.data.lat,sample_lng:input.data.lng}));
  } else if (req.method === 'DELETE') {
    const input = z.object({slot}).strict().safeParse(req.body);
    if (!input.success) return res.status(400).json({error:'Choose a home to remove.'});
    ({error} = await supabaseAdmin.rpc('wadup_set_home',{
      member:user.id,home_slot:input.data.slot,matched_address:null,home_lat:null,home_lng:null,home_zone:null,
    }));
  }
  if (error) return res.status(error.code === '22023' ? 422 : 500).json({
    error:error.code === '22023' ? error.message : 'Could not update your private home settings.',
  });
  if (req.method!=='GET') {
    const refresh=await supabaseAdmin.rpc('wadup_refresh_member_ratings',{member:user.id,food:null});
    if (refresh.error) return res.status(503).json({error:'Home updated. Rating scores could not be refreshed yet.'});
  }
  const result = await supabaseAdmin.rpc('wadup_home_settings',{member:user.id});
  if (result.error) return res.status(500).json({error:'Could not load your private home settings.'});
  return res.json(result.data);
}
