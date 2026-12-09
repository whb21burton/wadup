import {calendarEvents,importedCorrectionsEnabled} from './imported-calendar.js';
import {isIsolatedSocialDatabase} from './social-development.js';
import {schedulePolicyDate,scheduleReconfirmationDate,scheduleReminderDays,shiftScheduleDate} from './schedule-publication.js';
import {scheduleOccurrencesOn} from './schedule-occurrences.js';
import timeZoneAt from '@photostructure/tz-lookup';

export function businessVenueClock(venue, now = new Date()) {
  if (!Number.isFinite(venue.lat) || !Number.isFinite(venue.lng) ||
      Math.abs(venue.lat) > 90 || Math.abs(venue.lng) > 180) return null;
  const timeZone = timeZoneAt(venue.lat, venue.lng);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
  }).formatToParts(now);
  const date = Object.fromEntries(parts.map(({type,value}) => [type,value]));
  return {date:date.year+'-'+date.month+'-'+date.day,time:date.hour+':'+date.minute};
}

export function businessVenueDate(venue, now = new Date()) {
  return businessVenueClock(venue,now)?.date ?? null;
}

function addDays(date, days) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0,10);
}

export function isUpcomingScheduleItem(item, today) {
  if (!today) return true;
  if (item.recurrence === 'weekly') return !item.ends_on || item.ends_on >= today;
  const override = item.occurrence_overrides?.[item.event_date];
  return (override?.date ?? item.event_date) >= today && override !== 'canceled' && override !== 'deleted' && override?.status !== 'canceled';
}
export function buildBusinessAgenda(today, schedule, showtimes) {
  if (!today) return [];
  const importedByDate = new Map();
  for (const event of showtimes) {
    if (!event.start_time) continue;
    const date = event.start_time.slice(0,10);
    const items = importedByDate.get(date) ?? [];
    let ticketUrl = null;
    try {
      const url = new URL(event.ticket_url);
      if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
        ticketUrl = url.href;
      }
    } catch {}
    items.push({
      id: `event-${event.id}`, title: event.title, kind: event.event_type,
      start: event.start_time.slice(11,16), source: event.owner_corrected_at ? 'owner_correction' : 'venue_event', imported: event.source==='scraped', ticketUrl,
    });
    importedByDate.set(date,items);
  }
  return Array.from({length:30},(_,offset) => {
    const date = addDays(today,offset);
    const items = [...(importedByDate.get(date) ?? []),...schedule.flatMap(row => scheduleOccurrencesOn(row,date))];
    const seen = new Map();
    const distinct = items.filter(item => {
      const title = item.title?.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
      if (!item.start || !title) return true;
      const key = JSON.stringify([item.start,title]);
      const links = seen.get(key);
      if (links && (!item.id.startsWith('event-') || links.has(item.ticketUrl))) return false;
      if (links) links.add(item.ticketUrl);
      else seen.set(key,new Set([item.ticketUrl]));
      return true;
    });
    distinct.sort((a,b) => (a.start ?? '').localeCompare(b.start ?? ''));
    return {date,items:distinct};
  }).filter(day => day.items.length > 0);
}

export async function loadBusinessDashboard(admin, actor, venueId, now = new Date()) {
  async function activeLocation() {
    const {data,error} = await admin.rpc('wadup_business_command', {
      actor, operation: 'mine', target: null, details: {},
    });
    if (error) throw error;
    return data?.locations.find(location => location.venue_id === venueId && location.status === 'active');
  }

  const location = await activeLocation();
  if (!location) return null;
  const {data:venue,error} = await admin.from('venues')
    .select('id,lat,lng,category,categories,cover_photo_url,weighted_rating,weighted_rating_count,subcategory_weighted_ratings')
    .eq('id',venueId).maybeSingle();
  if (error) throw error;
  if (!venue) return null;

  const today = businessVenueDate(venue,now);
  const until = today && addDays(today,30);
  const since = new Date(now.getTime() - 30 * 86400000).toISOString();
  const count = (table, column) => admin.from(table)
    .select('venue_id',{count:'exact',head:true}).eq('venue_id',venueId).gte(column,since).lte(column,now.toISOString());

  const [views,checkins,reviews,reviewVisits,schedule,events] = await Promise.all([
    count('venue_views','viewed_at'),
    count('checkins','created_at'),
    count('reviews','created_at').not('content','is',null).neq('content',''),
    count('rating_visits','created_at').eq('imported',false).not('content','is',null).neq('content',''),
    today && admin.from('venue_schedule_items')
      .select('id,title,kind,recurrence,weekdays,event_date,start_time,starts_on,ends_on,week_interval,month_ordinals,occurrence_overrides')
      .eq('venue_id',venueId).eq('is_active',true)
      .or(`recurrence.eq.weekly,and(event_date.gte.${today},event_date.lt.${until})`)
      .or('starts_on.is.null,starts_on.lt.' + until).or('ends_on.is.null,ends_on.gte.' + today)
      .order('id').limit(201),
    today && calendarEvents(admin).select('id,title,event_type,start_time,ticket_url,source'+(importedCorrectionsEnabled?',owner_corrected_at':''))
      .eq('venue_id',venueId).gte('start_time',today).lt('start_time',until)
      .order('start_time').order('id').limit(201),
  ]);
  for (const result of [views,checkins,reviews,reviewVisits,schedule,events]) {
    if (result?.error) throw result.error;
  }
  if (!await activeLocation()) return null;

  const activities = schedule?.data ?? [];
  const showtimes = events?.data ?? [];
  const agenda = buildBusinessAgenda(today,activities.slice(0,200),showtimes.slice(0,200));
  const policy = isIsolatedSocialDatabase(process.env.NEXT_PUBLIC_SUPABASE_URL)
    ? schedulePolicyDate(process.env.WADUP_SCHEDULE_POLICY_START) : null;
  let attention = null;
  if (policy && today && today>=policy && ['owner','manager'].includes(location.role)) {
    const [conflicts, reminders] = await Promise.all([
      admin.rpc('wadup_calendar_attention',{p_actor:actor,p_venue:venueId}),
      admin.from('venue_schedule_items').select('id,title,recurrence,ends_on,verified_at')
        .eq('venue_id',venueId).eq('is_active',true).order('id').limit(201),
    ]);
    if (conflicts.error || reminders.error) throw conflicts.error || reminders.error;
    const upcoming = shiftScheduleDate(today,14);
    attention = {
      conflicts: conflicts.data ?? [],
      schedules: (reminders.data ?? []).flatMap(item => {
        const confirmed = item.verified_at ? businessVenueDate(venue,new Date(item.verified_at)) : null;
        const reconfirm = scheduleReconfirmationDate(item,today,policy,confirmed);
        return [
          ...(item.ends_on && item.ends_on>=today && item.ends_on<=upcoming
            ? [{id:item.id,title:item.title,date:item.ends_on,kind:'Expires'}] : []),
          ...(reconfirm && reconfirm<=upcoming
            ? [{id:item.id,title:item.title,date:reconfirm,kind:'Reconfirm',days:scheduleReminderDays(reconfirm,today)}] : []),
        ];
      }).sort((a,b)=>a.date.localeCompare(b.date)),
    };
  }

  // Use existing WADUP-hosted imagery without triggering Google Places Photos.
  const cover = venue.cover_photo_url;
  const trustedCover = typeof cover === 'string' &&
    cover.startsWith(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`);
  return {
    location, image: trustedCover ? cover : null, today, agenda, attention,
    restaurant: (venue.categories?.length ? venue.categories : [venue.category]).includes('restaurant'),
    calendarLimited: activities.length > 200 || showtimes.length > 200,
    counts: {views:views.count,checkins:checkins.count,reviews:reviews.count + reviewVisits.count},
    ratings: {score:venue.weighted_rating, count:venue.weighted_rating_count, categories:venue.subcategory_weighted_ratings},
  };
}
