import {getEventIcon,markerActivityKinds} from './event-icons.js';
import {formatTime} from './data.js';

const activityNames={
  brunch:'Brunch', happy_hour:'Happy Hour', live_music:'Live Music', trivia:'Trivia', karaoke:'Karaoke',
  comedy:'Comedy', game_night:'Game Night', dj:'DJ', watch_party:'Watch Party',
  sports_game:'Game', sports:'Sports', festival:'Festival', farmers_market:'Farmers Market',
  themed_party:'Themed Party', art:'Art', special_event:'Special Event', event:'Event',
};

// Badge times are already on the venue's wall-clock axis. Never convert them
// to the viewer's timezone or infer an end for a start-only listing.
export function popupActivityText(badge,show,music) {
  const stamp=value=>Number.isFinite(value)?new Date(value).toISOString().slice(11,16):'';
  // A ticketed show's own time takes precedence over simultaneous venue offers.
  if(!show && badge?.kind==='brunch' && badge.start==null && badge.end)
    return '🍳 Brunch · Until '+formatTime(stamp(badge.end)).replace(':00 ',' ');
  const timed=!show && Number.isFinite(badge?.start);
  const kind=timed ? badge.kind : show ? show.event_type || 'event' : 'live_music';
  const type=kind==='exceptional_happy_hour'?'happy_hour':kind;
  const start=timed ? stamp(badge.start) : show ? show.start_time?.slice(11,16) : music?.start;
  const end=timed ? stamp(badge.end) : show ? show.end_time?.slice(11,16) : music?.end;
  if(!start || (!timed && !show && music?.status==='ended'))return '';
  const range=[start,end].filter(Boolean).map(t=>formatTime(t).replace(':00 ', ' ')).join(' – ');
  return getEventIcon(type,'🎫')+' '+(activityNames[type]||'Event')+' · '+range+(!show && badge?.barOnly?' · Bar area only':'');
}

// The temporary hover name is a sibling, so it cannot inherit the emoji's clock.
const hoverName=anchor=>anchor.nextElementSibling?.classList.contains('wu-discovery-label') ? anchor.nextElementSibling : null;
const tracksProgress=anchor=>anchor.dataset.timedIcon!==undefined || ['corner','emoji-corner'].includes(anchor.dataset.activityPosition);

// Compare the same venue-local wall times used by the published map schedule.
// UTC here is just a numeric axis, independent of the viewer's time zone.
function wallTime(value) {
  const stamp=value?.slice(0,16).replace(' ','T');
  return stamp && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(stamp) ? Date.parse(stamp+'Z') : NaN;
}

export function selectBadge({events=[],happyHours=[],brunches=[],local,selectedDate,hasDeal,hasExceptionalHappyHour,offers=[],scheduledKind}) {
  const date=selectedDate || local?.date;
  const now=local ? wallTime(local.date+'T'+local.time) : NaN;
  function occurrence(row,kind) {
    const start=wallTime(row.start_time);
    const finish=wallTime(row.end_time);
    const end=finish>start ? finish : null;
    if (row.canceled || row.cancelled || ['canceled','cancelled'].includes(row.status)) return null;
    if(!Number.isFinite(start)){
      if(kind!=='brunch'||row.start_time||!Number.isFinite(finish)||row.end_time.slice(0,10)!==date||now>=finish)return null;
      return {kind,start:null,end:finish,now};
    }
    if (row.start_time.slice(0,10)!==date || (end ? now>=end : local && local.date>date)) return null;
    return {kind,start,end,now,...(kind==='happy_hour' && /bar area only/i.test(row.title||'')?{barOnly:true}:{})};
  }
  if(hasExceptionalHappyHour && local && date===local.date) {
    const offer=offers.find(row=>row.kind==='happy_hour');
    const kind='exceptional_happy_hour';
    return (offer && occurrence({start_time:date+'T'+offer.start_time,end_time:date+'T'+offer.end_time},kind)) || {kind};
  }
  if(hasDeal)return {kind:'deal'};
  const rows=[
    ...events.filter(row=>markerActivityKinds.has(row.event_type)).map(row=>occurrence(row,row.event_type)),
    ...brunches.map(row=>occurrence(row,'brunch')),
    ...happyHours.map(row=>occurrence(row,'happy_hour')),
  ].filter(Boolean);
  // Keep active event priority. Before anything starts, show the nearest start.
  const active=rows.filter(row=>row.start!=null && row.start<=now).sort((a,b)=>
    Number(a.kind==='happy_hour')-Number(b.kind==='happy_hour') ||
    (a.end??Infinity)-(b.end??Infinity) || a.kind.localeCompare(b.kind));
  return active[0] || rows.sort((a,b)=>(a.start??a.end)-(b.start??b.end))[0] ||
    (markerActivityKinds.has(scheduledKind)?{kind:scheduledKind}:null);
}

const timers=new WeakMap();

export function clearBadgeTime(anchor) {
  if(!timers.delete(anchor))return;
  delete anchor.dataset.badgePhase;
  hoverName(anchor)?.style.removeProperty('--wu-elapsed');
  anchor.style.removeProperty('--wu-elapsed');
  anchor.style.removeProperty('--wu-align');
  anchor.style.removeProperty('--wu-fraction');
}

export function setBadgeTime(anchor,badge,instant=Date.now()) {
  clearBadgeTime(anchor);
  if(!Number.isFinite(badge?.now))return;
  const minute=Math.floor(instant/60000)*60000;
  const offset=minute-badge.now;
  const timer={start:badge.start==null?null:badge.start+offset,end:badge.end==null?null:badge.end+offset};
  timers.set(anchor,timer);
  paint(anchor,timer,instant);
}

function paint(anchor,{start,end},instant) {
  const phase=start==null?'cutoff':instant<start?'upcoming':'live';
  if(anchor.dataset.badgePhase!==phase)anchor.dataset.badgePhase=phase;
  if(!tracksProgress(anchor)||!end||phase!=='live')return;
  const progress=Math.min(1,Math.max(0,(instant-start)/(end-start)));
  const elapsed=progress*100+'%';
  anchor.style.setProperty('--wu-elapsed',elapsed);
  if(anchor.classList?.contains('wu-ticket-corner'))anchor.style.setProperty('--wu-fraction',String(progress));
  hoverName(anchor)?.style.setProperty('--wu-elapsed',elapsed);
  anchor.style.setProperty('--wu-align',38+24*progress+'%');
}

// A short-lived copy finishes falling even if the original pin is replaced
// immediately by the next occurrence. No additional map marker or hit target.
function dropBadge(anchor) {
  if(!tracksProgress(anchor)||document.hidden||
     window.matchMedia('(prefers-reduced-motion: reduce)').matches||!anchor.animate)return;
  const name=hoverName(anchor);
  const target=name?.getClientRects().length ? name : anchor;
  const rect=target.getBoundingClientRect();
  const direct=anchor.dataset.timedIcon!==undefined;
  if(!rect.width||rect.bottom<0||rect.top>innerHeight||rect.right<0||rect.left>innerWidth)return;
  const node=document.createElement('span');
  node.textContent=direct?anchor.textContent:anchor.dataset.activityGlyph;
  node.setAttribute('aria-hidden','true');
  node.style.cssText='position:fixed;pointer-events:none;z-index:2147483001;line-height:1;translate:-50% -45%;';
  node.style.fontSize=getComputedStyle(target,direct?null:'::after').fontSize;
  const size=parseFloat(node.style.fontSize);
  node.style.left=(rect.left+(direct?rect.width/2:size*.4))+'px';
  node.style.top=(rect.top+(direct?rect.height/2:0))+'px';
  document.body.appendChild(node);
  const animation=node.animate([
    {transform:'translate(0,0) rotate(0)',opacity:1},
    {transform:'translate(-8px,-4px) rotate(-22deg)',opacity:1,offset:.23},
    {transform:'translate(-18px,34px) rotate(-110deg)',opacity:0}
  ],{duration:560,easing:'ease-in',fill:'forwards'});
  animation.onfinish=animation.oncancel=()=>node.remove();
}

export function tickBadges(root,instant=Date.now()) {
  let changed=false;
  for(const anchor of root.querySelectorAll('[data-badge-phase]')){
    const timer=timers.get(anchor);
    if(!timer)continue;
    if(timer.end && instant>=timer.end){
      if(timer.start!=null && instant-timer.end<2000)dropBadge(anchor);
      clearBadgeTime(anchor);
      if(anchor.dataset.timedIcon!==undefined)anchor.hidden=true;
      delete anchor.dataset.activityPosition;
      delete anchor.dataset.activityGlyph;
      delete anchor.dataset.activity;
      changed=true;
    }else{
      if(anchor.dataset.badgePhase==='upcoming' && instant>=timer.start)changed=true;
      paint(anchor,timer,instant);
    }
  }
  return changed;
}
