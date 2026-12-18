import {scheduleOccurrencesOn,scheduleKind} from './schedule-occurrences.js';

export function shiftScheduleDate(date, days) {
  const result = new Date(date + 'T12:00:00Z');
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0,10);
}

export function scheduleReconfirmationDate(item, today, activation, confirmedDate) {
  if (item.recurrence !== 'weekly' || !activation || today < activation) return null;
  const baseline = confirmedDate && confirmedDate > activation ? confirmedDate : activation;
  return shiftScheduleDate(baseline,90);
}

export function scheduleReminderDays(deadline, today) {
  return deadline ? [14,7,1].find(days => shiftScheduleDate(today,days) === deadline) ?? null : null;
}

export function schedulePolicyDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value+'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value ? value : null;
}

export const SCHEDULED_EVENT_KINDS = ['trivia','game_night','karaoke','live_music','special_event','comedy','watch_party','themed_party'];

export function isScheduledEventKind(kind) {
  return SCHEDULED_EVENT_KINDS.includes(kind);
}

export function scheduleOccurrenceIsPublic(item, occurrence, local, activation, confirmedDate, includeEnded = false) {
  if (item.is_active === false || !local) return false;
  const deadline = scheduleReconfirmationDate(item,local.date,activation,confirmedDate);
  if (deadline && (local.date >= deadline || occurrence.date >= deadline)) return false;
  if (item.ends_on && (local.date > item.ends_on || occurrence.date > item.ends_on)) return false;
  if (item.recurrence === 'weekly') return true;
  if (item.kind === 'promotion') return Boolean(item.ends_on && local.date <= item.ends_on);
  if (occurrence.date !== local.date) return occurrence.date > local.date;
  return includeEnded || !occurrence.end || occurrence.end < occurrence.start || local.time < occurrence.end;
}

export function calendarMapEvents(items, venues, firstDate, now, activation, venueClock, acceptsKind = isScheduledEventKind, includeEnded = false) {
  const byVenue = new Map(venues.map(venue => [venue.id,venue]));
  return items.flatMap(item => {
    const venue = byVenue.get(item.venue_id);
    if (!venue || !acceptsKind(scheduleKind(item.kind,item.title))) return [];
    const local = venueClock(venue,now);
    const confirmed = item.verified_at ? venueClock(venue,new Date(item.verified_at))?.date : null;
    return Array.from({length:7},(_,offset) => shiftScheduleDate(firstDate,offset))
      .flatMap(date => scheduleOccurrencesOn(item,date))
      .filter(occurrence => acceptsKind(occurrence.kind) && (occurrence.start || (occurrence.kind==='brunch' && occurrence.end)) && scheduleOccurrenceIsPublic(item,occurrence,local,activation,confirmed,includeEnded))
      .map(occurrence => ({
        venue_id: item.venue_id,title:occurrence.title,event_type:occurrence.kind,
        start_time:occurrence.start ? occurrence.date+'T'+occurrence.start+':00' : null,
        end_time:occurrence.end ? (occurrence.end < occurrence.start
          ? shiftScheduleDate(occurrence.date,1) : occurrence.date)+'T'+occurrence.end+':00' : null,
        source:'venue_schedule',
        ...(occurrence.kind==='live_music'&&item.verified_at?{verified_music:true}:{}),
      }));
  });
}

export function calendarMapBrunches(items, venues, firstDate, now, activation, venueClock) {
  return calendarMapEvents(items.filter(item=>item.verified_at),venues,firstDate,now,activation,venueClock,
    kind=>kind==='brunch',true);
}

export function calendarMapHappyHours(items, venues, firstDate, now, activation, venueClock) {
  return calendarMapEvents(items.filter(item=>item.verified_at),venues,firstDate,now,activation,venueClock,
    kind=>kind==='happy_hour',true);
}
