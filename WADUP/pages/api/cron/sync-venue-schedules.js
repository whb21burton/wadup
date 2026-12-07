import {loadCronDatabase} from '../../../lib/cron-auth';
import {syncOfficialVenueSchedules} from '../../../lib/official-venue-sync';
export const config={maxDuration:60};
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 const verify=req.query.verify==='1';
 if(verify&&(req.method!=='POST'||process.env.VERCEL_ENV!=='preview'))return res.status(404).end();
 const secret=verify?process.env.VENUE_SYNC_VERIFY_SECRET:process.env.CRON_SECRET;
 if(!secret)return res.status(503).json({error:'Server authorization is not configured'});
 if(req.headers.authorization!=='Bearer '+secret.trim())return res.status(401).json({error:req.headers.authorization?'Authorization does not match server configuration':'Authorization header missing'});
 if(!['GET','POST'].includes(req.method))return res.status(405).end();
 if(!verify&&process.env.VENUE_SYNC_ENABLED!=='1')return res.status(503).json({error:'Venue staging sync disabled'});
 const supabaseAdmin=verify?null:await loadCronDatabase();
 if(!verify&&!supabaseAdmin)return res.status(503).json({error:'Cron database is not configured for this environment'});
 const results=await syncOfficialVenueSchedules({writeSnapshot:verify ? undefined : async snapshot=>{
  const {error}=await supabaseAdmin.rpc('write_official_venue_snapshot',snapshot);
  return error?.message;
 }});
 if(verify)return res.status(results.every(result=>result.complete&&result.count>0&&result.hasCanonicalLocation)?200:502)
  .json({mode:'verification',results});
 return res.status(results.some(r=>r.storageError||r.status==='error')?500:200).json({results});
}
