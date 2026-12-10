
import {supabaseAdmin} from '../supabase-admin';
import {requireAdmin,canEditVenueFromProfile} from './_authAdmin';
import {viewportInventoryEnabled} from '../../../lib/viewport-inventory';
import {readIdPages,readPerformerSeries} from '../../../lib/calendar-map-data';
import {businessVenueClock} from '../../../lib/business-dashboard';
import {performerOccurrences,performersEnabled} from '../../../lib/performers';
import {shiftScheduleDate} from '../../../lib/schedule-publication';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='GET')return res.status(405).end();
  if(!viewportInventoryEnabled)return res.status(404).end();
  try {
    const auth=await requireAdmin(req);
    if(!await canEditVenueFromProfile(auth))return res.status(403).json({error:'Super admin access required'});
    const now=new Date();
    const today=now.toISOString().slice(0,10);
    const from=shiftScheduleDate(today,-1);
    const through=shiftScheduleDate(today,7);
    const [rows,series,hours]=await Promise.all([
      readIdPages(cursor=>supabaseAdmin.rpc('wadup_venue_completeness',{
        p_actor:auth.user.id,p_after:cursor,
      }).order('id',{ascending:true})),
      performersEnabled?readPerformerSeries(supabaseAdmin,from,through):[],
      readIdPages(cursor=>{
        const query=supabaseAdmin.from('venue_schedule').select('id,venue_id')
          .not('open_time','is',null).not('close_time','is',null).order('id').limit(400);
        return cursor?query.gt('id',cursor):query;
      }),
    ]);
    const localById=new Map(rows.map(row=>{
      const local=businessVenueClock(row,now);
      return [row.id,local ? local.date+'T'+local.time : now.toISOString().slice(0,16)];
    }));
    const upcoming=new Set(performerOccurrences(series,from,through)
      .filter(event=>localById.has(event.venue_id)&&event.end_time>localById.get(event.venue_id))
      .map(event=>event.venue_id));
    const venuesWithOpeningHours=new Set(hours.map(row=>row.venue_id));
    return res.json({generatedAt:now.toISOString(),rows:rows.map(({lat,lng,latest_event,...row})=>({
      ...row, has_hours:row.has_hours||venuesWithOpeningHours.has(row.id),
      has_upcoming:upcoming.has(row.id)||Boolean(latest_event && latest_event.replace(' ','T')>=localById.get(row.id)),
    }))});
  } catch(error) {
    console.error('Venue completeness read failed:',error.message);
    return res.status(503).json({error:'Venue completeness is temporarily unavailable'});
  }
}
