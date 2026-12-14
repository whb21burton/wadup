import {getEventIcon,markerActivityKinds} from './event-icons.js';
import {scheduleReconfirmationDate} from './schedule-publication.js';

export const hotDealsEnabled = process.env.NEXT_PUBLIC_WADUP_HOT_DEALS === '1' &&
  process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://abershsbvasnmexgaeje.supabase.co';

export function isActiveHotDeal(deal, local, confirmedDate) {
  if (!local || !confirmedDate || local.date < deal.starts_on || local.date > deal.ends_on) return false;
  const weekly = deal.weekdays.length > 0;
  if (weekly) {
    const weekday = new Date(local.date+'T12:00:00Z').getUTCDay();
    if (!deal.weekdays.includes(weekday)) return false;
    const deadline = scheduleReconfirmationDate({recurrence:'weekly'},local.date,confirmedDate,confirmedDate);
    if (deadline && local.date >= deadline) return false;
  }
  return local.time >= deal.start_time.slice(0,5) && local.time < deal.end_time.slice(0,5);
}

export function chooseActivityIndicator({hasDeal,hasExceptionalHappyHour,events,local,scheduledKind,selectedDate,happyHours=[]}) {
  if (hasExceptionalHappyHour && local && selectedDate===local.date) return 'exceptional_happy_hour';
  if (hasDeal) return 'deal';
  const scheduled = markerActivityKinds.has(scheduledKind) ? scheduledKind : null;
  const eligibleHappyHours = happyHours.filter(event => event.start_time?.slice(0,10)===selectedDate &&
    (!local || local.date<selectedDate || (local.date===selectedDate &&
      (!event.end_time || local.time<event.end_time.slice(11,16)))));
  const happyHour = eligibleHappyHours.length ? 'happy_hour' : null;
  if (!local || (selectedDate && selectedDate!==local.date)) return scheduled ?? happyHour;
  const now=local.date+'T'+local.time;
  const active=events.filter(event=>markerActivityKinds.has(event.event_type) &&
    event.start_time && event.start_time.replace(' ','T').slice(0,16)<=now &&
    (event.end_time ? now<event.end_time.replace(' ','T').slice(0,16) : event.start_time.slice(0,10)===local.date));
  active.sort((a,b)=>Number(!a.end_time)-Number(!b.end_time) ||
    (a.end_time??'').localeCompare(b.end_time??'') || a.event_type.localeCompare(b.event_type));
  const activeHappyHour = eligibleHappyHours.some(event => event.start_time.slice(11,16)<=local.time);
  return active[0]?.event_type ?? (activeHappyHour ? happyHour : scheduled ?? happyHour);
}

export function applyActivityIndicator(marker, kind, home = false) {
  const previous = marker.querySelector('[data-activity-position]');
  if (previous) {
    delete previous.dataset.activity;
    delete previous.dataset.activityGlyph;
    delete previous.dataset.activityPosition;
  }
  if (!['deal','happy_hour','exceptional_happy_hour'].includes(kind) && !markerActivityKinds.has(kind)) return;
  const pill = marker.querySelector('.wu-pill');
  const glyph = marker.querySelector('.wu-bar-discovery-emoji, .wu-emoji-icon');
  const anchor = pill || glyph;
  if (!anchor) return;
  anchor.dataset.activity = kind;
  anchor.dataset.activityGlyph = kind==='deal' ? '🔥' : getEventIcon(kind==='exceptional_happy_hour' ? 'happy_hour' : kind);
  anchor.dataset.activityPosition = home && kind==='exceptional_happy_hour' ? 'clock-center' :
    pill ? 'corner' : kind==='deal' ? 'behind' : 'emoji-corner';
}

export async function hotDealCommand(session, payload) {
  const response = await fetch('/api/business/hot-deals',{
    method:'POST',
    headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
    body:JSON.stringify(payload),
  });
  const body = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(body.error || 'Hot Deals are unavailable.');
  return body.result;
}
