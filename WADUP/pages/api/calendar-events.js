import {visibleEvent} from '../../lib/event-visibility.mjs';

import {isIsolatedSocialDatabase} from '../../lib/social-development';
import {performersEnabled} from '../../lib/performers';
import {readIdPages,readPerformerSeries,mergeCalendarPerformers} from '../../lib/calendar-map-data';
import {shiftScheduleDate} from '../../lib/schedule-publication';
import {hotDealsEnabled} from '../../lib/hot-deals';
import {businessDevelopmentEnabled} from '../../lib/business-development';
import {businessVenueClock} from '../../lib/business-dashboard';
import {calendarMapEvents,calendarMapBrunches,calendarMapHappyHours,schedulePolicyDate,SCHEDULED_EVENT_KINDS} from '../../lib/schedule-publication';
import {supabaseAdmin} from './supabase-admin';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'GET') return res.status(405).end();
  const policy = isIsolatedSocialDatabase(process.env.NEXT_PUBLIC_SUPABASE_URL)
    ? schedulePolicyDate(process.env.WADUP_SCHEDULE_POLICY_START) : null;
  if (!businessDevelopmentEnabled || !policy) return res.json({events:[]});
  const date=schedulePolicyDate(req.query.date);
  const now=new Date();
  if (!date || Math.abs(Date.parse(date)-now.getTime())>2*86400000)
    return res.status(400).json({error:'Choose the current calendar week'});
  if (date < policy) return res.json({events:[]});
  const to=shiftScheduleDate(date,6);
  const kinds=hotDealsEnabled?[...SCHEDULED_EVENT_KINDS,'happy_hour','brunch','food_special']:SCHEDULED_EVENT_KINDS;
  try {
    const [items,series]=await Promise.all([
      readIdPages(cursor=>{
        const query=supabaseAdmin.from('venue_schedule_items')
          .select('id,venue_id,kind,title,recurrence,weekdays,event_date,start_time,end_time,starts_on,ends_on,week_interval,month_ordinals,verified_at,occurrence_overrides')
          .eq('is_active',true).in('kind',kinds)
          .or('ends_on.is.null,ends_on.gte.'+date+',occurrence_overrides.neq.{}')
          .order('id').limit(400);
        return cursor?query.gt('id',cursor):query;
      }),
      performersEnabled ? readPerformerSeries(supabaseAdmin,date,to) : [],
    ]);
    const ids=[...new Set(items.map(item=>item.venue_id))];
    const publicVenues=[];
    for(let i=0;i<ids.length;i+=100){
      const {data,error}=await supabaseAdmin.from('venues').select('id,lat,lng')
        .or('is_hidden.is.null,is_hidden.eq.false').or('is_private.is.null,is_private.eq.false')
        .or('regional_excluded.is.null,regional_excluded.eq.false')
        .in('id',ids.slice(i,i+100));
      if(error)throw Error(error.message);
      publicVenues.push(...data);
    }
    const events=calendarMapEvents(items,publicVenues,date,now,policy,businessVenueClock);
    return res.json({
      events:mergeCalendarPerformers(events,series,date,to).filter(visibleEvent),
      brunches:hotDealsEnabled
        ? calendarMapBrunches(items,publicVenues,date,now,policy,businessVenueClock).filter(visibleEvent)
        : [],
      happyHours:hotDealsEnabled
        ? calendarMapHappyHours(items,publicVenues,date,now,policy,businessVenueClock).filter(visibleEvent)
        : [],
    });
  } catch (error) {
    console.error('Calendar map feed failed:',error.message);
    return res.status(503).json({error:'Schedule feed unavailable'});
  }
}
