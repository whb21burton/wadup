
import {supabaseAdmin} from '../supabase-admin';
import {requireAdmin,canEditVenueFromProfile} from './_authAdmin';
import {viewportInventoryEnabled} from '../../../lib/viewport-inventory';
import {readIdPages,readPerformerSeries} from '../../../lib/calendar-map-data';
import {businessVenueClock} from '../../../lib/business-dashboard';
import {performerOccurrences,performersEnabled} from '../../../lib/performers';
import {shiftScheduleDate} from '../../../lib/schedule-publication';

import {summarizeProfiles} from '../../../lib/profile-summary';
import {profileAudit} from '../../../lib/admin-profile';
import extract from '../../../lib/admin-counties.json';
import {indexCounties} from '../../../lib/admin-county';
import {EVENT_VENUES} from '../../../lib/event-venues';
import {displayDestination,resolveSlots} from '../../../lib/performance-links.mjs';
import {excludeOwnerCorrectedShowtimes} from '../../../lib/reconcile-venue-performances';
import {importedCorrectionsEnabled} from '../../../lib/imported-calendar';
import {visibleEvent} from '../../../lib/event-visibility.mjs';

const countyOf=indexCounties(extract);

async function linkedShows(rows,from){
  const byId=new Map(rows.map(r=>[r.id,r.base]));
  const result=new Map();
  for(const ref of EVENT_VENUES.filter(v=>byId.has(v.legacyVenueId))){
    const venue=byId.get(ref.legacyVenueId);
    const until=shiftScheduleDate(from,31);
    const [shows,corrections]=await Promise.all([
      supabaseAdmin.rpc('wadup_read_venue_performance_month',{p_venue:ref.id,p_start:from,p_end:until}),
      importedCorrectionsEnabled ? supabaseAdmin.from('venue_events').select('venue_id,title,start_time,venue_event_corrections!inner(event_id)')
        .eq('venue_id',venue.id).eq('source','scraped').gte('start_time',from).lt('start_time',until).limit(1000) : {data:[]}
    ]);
    if(shows.error||corrections.error||shows.data.length>=1000||corrections.data.length>=1000)throw Error('Incomplete official page');
    const slots=shows.data.map(x=>({venueId:ref.id,name:x.name,dateStr:x.local_date,timeStr:x.local_time||'',
      officialUrl:displayDestination(ref.id,x.name,x.local_date,x.official_url)}));
    const records=excludeOwnerCorrectedShowtimes(slots,corrections.data.map(x=>({...x,venues:venue})));
    result.set(venue.id,resolveSlots(records.filter(visibleEvent)).map(s=>({
      start:s.dateStr+(s.timeStr?'T'+s.timeStr:''),title:s.name,ticket:s.officialUrl,linkConflict:!!s.ticketHold
    })));
  }
  return result;
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  if(!['GET','POST'].includes(req.method))return res.status(405).end();
  if(!viewportInventoryEnabled)return res.status(404).end();
  try {
    const auth=await requireAdmin(req);
    if(!await canEditVenueFromProfile(auth))return res.status(403).json({error:'Super admin access required'});
    const now=new Date();
    const today=now.toISOString().slice(0,10);
    const from=shiftScheduleDate(today,-1);
    const through=shiftScheduleDate(today,7);
    const [rows,series]=await Promise.all([
      readIdPages(cursor=>supabaseAdmin.rpc('wadup_profile_audit',{
        p_actor:auth.user.id,p_after:cursor,
      }).order('id',{ascending:true})),
      performersEnabled?readPerformerSeries(supabaseAdmin,from,through):[],
    ]);
    const linked=await linkedShows(rows,from);
    const performers=performerOccurrences(series,from,through);
    const inventory=rows.map(({base,detail})=>{
      const time=businessVenueClock(base,now);
      const local=time?time.date+'T'+time.time:now.toISOString().slice(0,16);
      const events=[...(detail.events||[]),...(linked.get(base.id)||[]),
        ...performers.filter(x=>x.venue_id===base.id).map(x=>({title:x.title,start:x.start_time,end:x.end_time,ticket:x.ticket_url}))];
      const audit=profileAudit(base,{...detail,events},local,countyOf(base));
      const {latest_event,...row}=base;
      return {...row,audit,has_hours:!!audit.fields.hours.lines.length,has_upcoming:!!audit.fields.events.lines.length};
    });
    // Only an explicit authenticated DEV Admin POST records a full-inventory
    // observation. No aggregate values or actor identity come from the request body.
    let history=null;
    if(process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')==='https://abershsbvasnmexgaeje.supabase.co'){
      const save=req.method==='POST'&&req.headers['x-wadup-snapshot']==='1';
      try {
        const {data,error}=await supabaseAdmin.rpc('wadup_admin_profile_history',{
          p_actor:auth.user.id,p_totals:save?summarizeProfiles(inventory):null,
        });
        if(!error&&data)history={...data,saved:save};
      } catch { /* History is optional. Render the inventory even on RPC failure. */ }
    }
    return res.json({generatedAt:now.toISOString(),rows:inventory,history});
  } catch(error) {
    console.error('Venue completeness read failed:',error.message);
    return res.status(503).json({error:'Venue completeness is temporarily unavailable'});
  }
}
