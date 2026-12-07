import timeZoneAt from '@photostructure/tz-lookup';

export function businessVenueDate(venue, now = new Date()) {
  if (!Number.isFinite(venue.lat) || !Number.isFinite(venue.lng) ||
      Math.abs(venue.lat) > 90 || Math.abs(venue.lng) > 180) return null;
  const timeZone = timeZoneAt(venue.lat, venue.lng);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const date = Object.fromEntries(parts.map(({type,value}) => [type,value]));
  return `${date.year}-${date.month}-${date.day}`;
}

function addDays(date, days) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0,10);
}

function activitiesForDay(date, rows) {
  const weekday = new Date(date).getUTCDay();
  return rows.flatMap(row => {
    if ((row.starts_on && row.starts_on > date) || (row.ends_on && row.ends_on < date)) return [];
    const occurs = row.recurrence === 'weekly'
      ? row.weekdays?.includes(weekday)
      : row.event_date === date;
    const override = row.occurrence_overrides?.[date];
    if (!occurs || override === 'canceled' || override === 'deleted') return [];
    return [{
      id: `schedule-${row.id}`, title: override?.title ?? row.title,
      kind: override?.kind ?? row.kind, start: (override?.start_time ?? row.start_time)?.slice(0,5),
      source: 'schedule',
    }];
  });
}

export function buildBusinessAgenda(today, activities, showtimes) {
  if (!today) return [];
  const importedByDate = new Map();
  for (const event of showtimes) {
    if (!event.start_time) continue;
    // Imported showtimes are stored as venue-local timestamps without a time zone.
    const date = event.start_time.slice(0,10);
    const items = importedByDate.get(date) ?? [];
    items.push({
      id: `event-${event.id}`, title: event.title, kind: event.event_type,
      start: event.start_time.slice(11,16), source: 'import',
    });
    importedByDate.set(date, items);
  }
  return Array.from({length:30},(_,offset) => {
    const date = addDays(today,offset);
    const items = [...(importedByDate.get(date) ?? []),...activitiesForDay(date,activities)]
      .sort((a,b) => (a.start ?? '').localeCompare(b.start ?? ''));
    return {date,items};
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
      .select('id,title,kind,recurrence,weekdays,event_date,start_time,starts_on,ends_on,occurrence_overrides')
      .eq('venue_id',venueId).eq('is_active',true)
      .or(`recurrence.eq.weekly,and(event_date.gte.${today},event_date.lt.${until})`)
      .or(`starts_on.is.null,starts_on.lt.${until}`)
      .or(`ends_on.is.null,ends_on.gte.${today}`)
      .order('id').limit(201),
    today && admin.from('venue_events').select('id,title,event_type,start_time')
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

  // Use existing WADUP-hosted imagery without triggering Google Places Photos.
  const cover = venue.cover_photo_url;
  const trustedCover = typeof cover === 'string' &&
    cover.startsWith(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`);
  return {
    location, image: trustedCover ? cover : null, today, agenda,
    restaurant: (venue.categories?.length ? venue.categories : [venue.category]).includes('restaurant'),
    calendarLimited: activities.length > 200 || showtimes.length > 200,
    counts: {views:views.count,checkins:checkins.count,reviews:reviews.count + reviewVisits.count},
    ratings: {score:venue.weighted_rating, count:venue.weighted_rating_count, categories:venue.subcategory_weighted_ratings},
  };
}
