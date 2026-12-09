import {isIsolatedSocialDatabase} from '../../lib/social-development';
import {businessDevelopmentEnabled} from '../../lib/business-development';
import {businessVenueClock} from '../../lib/business-dashboard';
import {calendarMapEvents,schedulePolicyDate,SCHEDULED_EVENT_KINDS} from '../../lib/schedule-publication';
import {supabaseAdmin} from './supabase-admin';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'GET') return res.status(405).end();
  const policy = isIsolatedSocialDatabase(process.env.NEXT_PUBLIC_SUPABASE_URL)
    ? schedulePolicyDate(process.env.WADUP_SCHEDULE_POLICY_START) : null;
  if (!businessDevelopmentEnabled || !policy) return res.json({events:[]});
  const date = schedulePolicyDate(req.query.date);
  if (!date || Math.abs(Date.parse(date)-Date.now())>2*86400000) {
    return res.status(400).json({error:'Choose the current calendar week'});
  }
  if (date < policy) return res.json({events:[]});
  const {data:items,error} = await supabaseAdmin.from('venue_schedule_items')
    .select('id,venue_id,kind,title,recurrence,weekdays,event_date,start_time,end_time,starts_on,ends_on,week_interval,month_ordinals,verified_at,occurrence_overrides')
    .eq('is_active',true).in('kind',SCHEDULED_EVENT_KINDS).order('id').limit(1000);
  if (error || !items || items.length===1000) return res.status(503).json({error:'Schedule feed unavailable'});
  const ids = [...new Set(items.map(item => item.venue_id))];
  const groups = [];
  for (let i=0;i<ids.length;i+=100) groups.push(ids.slice(i,i+100));
  const venues = await Promise.all(groups.map(group => supabaseAdmin.from('venues')
    .select('id,lat,lng').eq('is_hidden',false).in('id',group)));
  if (venues.some(result => result.error)) return res.status(503).json({error:'Schedule feed unavailable'});
  return res.json({events:calendarMapEvents(items,venues.flatMap(result => result.data),date,new Date(),policy,businessVenueClock)});
}
