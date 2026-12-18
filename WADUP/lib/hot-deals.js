import {selectBadge,clearBadgeTime,setBadgeTime} from './activity-progress.js';
import {getEventIcon,markerActivityKinds,venueIndicator} from './event-icons.js';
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

export function chooseActivityIndicator(input) {
  return selectBadge(input)?.kind ?? null;
}

export function applyActivityIndicator(marker, kind, home = false, badge = null) {
  const previous = marker.querySelector('[data-activity-position]');
  if (previous) {
    clearBadgeTime(previous);
    delete previous.dataset.activity;
    delete previous.dataset.activityGlyph;
    delete previous.dataset.activityPosition;
  }
  if (!['deal','happy_hour','exceptional_happy_hour','brunch'].includes(kind) && !markerActivityKinds.has(kind)) return;
  const pill = marker.querySelector('.wu-pill');
  const glyph = marker.querySelector('.wu-bar-discovery-emoji, .wu-emoji-icon');
  const anchor = pill || glyph;
  if (!anchor) return;
  anchor.dataset.activity = kind;
  anchor.dataset.activityGlyph = kind==='deal' ? '🔥' : venueIndicator(getEventIcon(kind==='exceptional_happy_hour' ? 'happy_hour' : kind));
  anchor.dataset.activityPosition = home && !pill && !badge && kind==='exceptional_happy_hour' ? 'clock-center' :
    pill ? 'corner' : kind==='deal' ? 'behind' : 'emoji-corner';
  setBadgeTime(anchor,badge);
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
