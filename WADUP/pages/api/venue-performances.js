import {displayDestination} from '../../lib/performance-links.mjs';
import {visibleEvent} from '../../lib/event-visibility.mjs';
import {EVENT_VENUES,matchEventVenue} from '../../lib/event-venues';
import {performanceTitle} from '../../lib/venue-schedule';
import {importedCorrectionsEnabled} from '../../lib/imported-calendar';
import {excludeOwnerCorrectedShowtimes,reviewedPerformance} from '../../lib/reconcile-venue-performances';
import {schedulePolicyDate,shiftScheduleDate} from '../../lib/schedule-publication';
export default async function handler(req,res){
 if(req.method!=='GET')return res.status(405).end();
 const devReadEnabled=process.env.VERCEL_ENV==='preview' && process.env.WADUP_OFFICIAL_SHOWTIMES_READ==='1' &&
   process.env.NEXT_PUBLIC_SUPABASE_URL==='https://abershsbvasnmexgaeje.supabase.co';
 if(req.query.month!==undefined){
  res.setHeader('Cache-Control','no-store');
  if(!devReadEnabled)return res.json({events:[]});
  const first=typeof req.query.month==='string' && /^\d{4}-\d{2}$/.test(req.query.month) ? schedulePolicyDate(req.query.month+'-01') : null;
  const venueId=req.query.venue;
  if(!first||typeof venueId!=='string'||!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(venueId))return res.status(400).json({error:'Choose a location and month'});
  const {supabaseAdmin}=await import('./supabase-admin');
  const {data:venue,error}=await supabaseAdmin.from('venues').select('id,name,city,state,is_private,is_hidden').eq('id',venueId).maybeSingle();
  if(error)return res.status(503).json({error:'Schedule unavailable'});
  if(!venue||venue.is_private||venue.is_hidden)return res.json({events:[]});
  const reference=EVENT_VENUES.find(row=>row.legacyVenueId===venueId)||matchEventVenue({...venue,venue_name:venue.name});
  if(!reference)return res.json({events:[]});
  const next=shiftScheduleDate(first,32).slice(0,7)+'-01';
  const [shows,corrections]=await Promise.all([
    supabaseAdmin.rpc('wadup_read_venue_performance_month',{p_venue:reference.id,p_start:first,p_end:next}),
    importedCorrectionsEnabled ? supabaseAdmin.from('venue_events').select('venue_id,title,start_time,venue_event_corrections!inner(event_id)')
      .eq('venue_id',venueId).eq('source','scraped').gte('start_time',first).lt('start_time',next).limit(1000) : {data:[]},
  ]);
  if(shows.error||corrections.error||shows.data?.length===1000||corrections.data?.length===1000)return res.status(503).json({error:'Schedule unavailable'});
  const performances=(shows.data||[]).map(row=>({id:row.performance_key,venueId:reference.id,name:row.name,dateStr:row.local_date,timeStr:row.local_time,url:displayDestination(reference.id,row.name,row.local_date,row.official_url)}));
  const publicShows=excludeOwnerCorrectedShowtimes(performances,(corrections.data||[]).map(row=>({...row,venues:venue})));
  return res.json({events:publicShows.filter(visibleEvent).map(show=>({id:'stored-'+show.id,title:performanceTitle(show.name),event_type:reference.type==='music'?'live_music':'event',
    start_time:show.timeStr?show.dateStr+'T'+show.timeStr:show.dateStr,ticket_url:show.url}))});
 }
 if(!devReadEnabled && process.env.VENUE_SYNC_ENABLED!=='1')return res.status(200).json({performances:[],enabled:false});
 const date=typeof req.query.date==='string'?req.query.date:'';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date)))return res.status(400).json({error:'Invalid date'});
 if(!process.env.SUPABASE_SERVICE_ROLE_KEY||!process.env.NEXT_PUBLIC_SUPABASE_URL){res.setHeader('Cache-Control','no-store');return res.status(503).json({error:'Schedule unavailable',performances:[]});}
 const {supabaseAdmin}=await import('./supabase-admin');
 const rows=[];
 let cursor={p_after_venue:'',p_after_key:''};
 for(;;){
  const {data,error}=await supabaseAdmin.rpc('read_official_venue_performances',{p_date:date,...cursor});
  if(error||!Array.isArray(data))return res.status(503).json({error:'Schedule unavailable'});
  if(!data.length)break;
  rows.push(...data);
  const last=data[data.length-1];
  if(last.venue_id===cursor.p_after_venue&&last.performance_key===cursor.p_after_key)return res.status(503).json({error:'Schedule pagination stalled'});
  cursor={p_after_venue:last.venue_id,p_after_key:last.performance_key};
 }
 const venues=new Map(EVENT_VENUES.map(v=>[v.id,v]));
 const excludedIds=new Set();
 if(devReadEnabled&&rows.length){
  const {data:excluded,error}=await supabaseAdmin.from('venues')
   .select('id,name,city,state').eq('regional_excluded',true).limit(1000);
  if(error||!Array.isArray(excluded)||excluded.length===1000)return res.status(503).json({error:'Schedule unavailable',performances:[]});
  for(const listing of excluded){
   const mapped=EVENT_VENUES.find(venue=>venue.legacyVenueId===listing.id)||matchEventVenue({...listing,venue_name:listing.name});
   if(mapped)excludedIds.add(mapped.id);
  }
 }
 // Only enrich the exact slots returned by the freshness-checked RPC.
 const details=new Map();
 const slots=devReadEnabled ? rows.filter(r=>r.performance_key.startsWith('reviewed:')) : [];
 for(let offset=0;offset<slots.length;offset+=50){
  const batch=slots.slice(offset,offset+50);
  const {data,error}=await supabaseAdmin.from('official_venue_performances')
   .select('venue_id,performance_key,event_details').eq('local_date',date)
   .in('performance_key',batch.map(r=>r.performance_key));
  if(error||!data)return res.status(503).json({error:'Schedule unavailable'});
  for(const d of data)details.set(JSON.stringify([d.venue_id,d.performance_key]),d.event_details);
 }
 let performances=rows.flatMap(r=>{
 if(r.performance_key.startsWith('reviewed:')){
  const program=reviewedPerformance({...r,event_details:details.get(JSON.stringify([r.venue_id,r.performance_key]))});
  return program&&!excludedIds.has(r.venue_id)?[program]:[];
 }
 const v=venues.get(r.venue_id);if(!v||excludedIds.has(v.id))return [];
 return [{venueId:v.id,venueName:v.name,venueType:v.type,venueWebsite:v.website,location:v.location||null,city:v.city,state:v.state,name:r.name,dateStr:r.local_date,timeStr:r.local_time,officialUrl:displayDestination(v.id,r.name,r.local_date,r.official_url),...(!displayDestination(v.id,r.name,r.local_date,r.official_url)?{ticketHold:true}:{}),lastVerifiedAt:r.last_seen_at}];
 });
 if (devReadEnabled && importedCorrectionsEnabled && performances.length) {
  // Match the original date/time, before the owner moved or canceled it.
  const {data:corrected,error}=await supabaseAdmin.from('venue_events')
   .select('venue_id,title,start_time,venues!inner(name,city,state),venue_event_corrections!inner(event_id)')
   .eq('source','scraped').gte('start_time',date).lt('start_time',shiftScheduleDate(date,1)).limit(1000);
  if(error||!corrected||corrected.length===1000){
   res.setHeader('Cache-Control','no-store');
   return res.status(503).json({error:'Schedule unavailable',performances:[]});
  }
  performances=excludeOwnerCorrectedShowtimes(performances,corrected);
 }
 res.setHeader('Cache-Control',devReadEnabled?'no-store':'public, s-maxage=300, stale-while-revalidate=600');
 return res.status(200).json({performances:performances.filter(visibleEvent),enabled:true});
}
