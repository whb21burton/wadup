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

export const activityGlyphs = {deal:'🔥',trivia:'🧠',live_music:'🎵',karaoke:'🎤',comedy:'🎙️',game_night:'🎲'};

export function chooseActivityIndicator({dealsFilter,hasDeal,events,local}) {
  if (dealsFilter) return hasDeal ? 'deal' : null;
  if (hasDeal) return 'deal';
  if (!local) return null;
  const now=local.date+'T'+local.time;
  const eligible=events.filter(event=>Object.hasOwn(activityGlyphs,event.event_type) &&
    event.event_type!=='deal' && event.start_time && event.end_time &&
    event.start_time.slice(0,16)<=now && now<event.end_time.slice(0,16));
  eligible.sort((a,b)=>a.end_time.localeCompare(b.end_time)||a.event_type.localeCompare(b.event_type));
  return eligible[0]?.event_type??null;
}

export function applyActivityIndicator(marker, kind) {
  const previous = marker.querySelector('[data-activity-position]');
  if (previous) {
    delete previous.dataset.activity;
    delete previous.dataset.activityGlyph;
    delete previous.dataset.activityPosition;
  }
  if (!kind || !activityGlyphs[kind]) return;
  const pill = marker.querySelector('.wu-pill');
  const glyph = marker.querySelector('.wu-bar-discovery-emoji, .wu-emoji-icon');
  const anchor = pill || glyph || marker;
  anchor.dataset.activity = kind;
  anchor.dataset.activityGlyph = activityGlyphs[kind];
  anchor.dataset.activityPosition = pill ? 'corner' : 'behind';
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
