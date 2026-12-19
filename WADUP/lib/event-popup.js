import {productionIcon} from './performance-venue.js';
import {sampleDestination, sampleLabel} from './ticketmaster-cache.js';
import {formatTime} from './data.js';
import {businessVenueClock} from './business-dashboard.js';
import {catalogTicketUrl,affiliateTicketUrl, officialTicketLink, ticketFallback, ticketStatus} from './ticket-quality.js';

// Popups are built as raw HTML strings for Google's InfoWindow — escape any
// text that ultimately comes from an API response or (eventually) user input.
export function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function programStatus(show, selectedDay, now = new Date()) {
  const local = businessVenueClock(show, now);
  const start = show.timeStr?.slice(0,5);
  const end = show.program.end;
  const visible = !!local && show.dateStr === selectedDay && selectedDay >= local.date &&
    (selectedDay !== local.date || !end || local.time < end);
  return {visible, live:Boolean(visible && selectedDay === local.date && end && start <= local.time)};
}

export function eventPerformancesOnDay(ev, selectedDay, now = new Date()) {
  return (Array.isArray(ev.showings) && ev.showings.length ? ev.showings : [ev])
    .filter(show => show && show.dateStr === selectedDay && (!show.program || programStatus(show,selectedDay,now).visible))
    .sort((a,b) => ((a.dateStr || '') + 'T' + (a.timeStr || '')).localeCompare((b.dateStr || '') + 'T' + (b.timeStr || '')));
}

function ticketDetails(show,affiliateAccount) {
    const time = show.timeStr ? formatTime(show.timeStr) : 'Time TBD';
    const p = show.program;
    const fallback = show.sampleSlot ? null : officialTicketLink(show.officialUrl, show.venueWebsite, affiliateAccount) || ticketFallback(show);
    if (p && fallback) {
      const labels = {tickets:'Get Tickets',selector:'Choose performance',rsvp:'RSVP via organizer',booking:'Choose class',listing:'View official event'};
      fallback.label = labels[p.linkKind] || 'View official event';
    }
    const ticketLink = show.sampleSlot ? sampleDestination(show.id.replace(/^tm_/, '')) : !p && ticketStatus(show) !== 'dead' ? (show.devCatalog ? catalogTicketUrl(show.url) : affiliateTicketUrl(show.url, affiliateAccount)) : null;
    const href = ticketLink || fallback?.url;
    const label = ticketLink ? 'Get Tickets' : fallback?.label;
    const tracked = href?.startsWith('https://ticketmaster.evyy.net/');
    const extra = p ? [p.end && '– ' + formatTime(p.end), p.doors && 'Doors ' + formatTime(p.doors),
      p.free === true && 'Free', p.room, p.terms].filter(Boolean).join(' · ') : '';
    return {time,href,label,tracked,extra};
}

export function renderEventPopup(event,day,icon,account,now=new Date()){
  return renderVenueBill([{pin:{event,icon}}],day,account,now);
}

// Single events and shared stages use the same venue-first layout. Resolve
// each performance independently, even when two times share a ticket URL.
export function renderVenueBill(rows,day,account,now=new Date()){
  const first=rows[0].pin.event;
  const venue=first.venueName||first.address||first.city||'Venue TBD';
  const date=day?new Date(day+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}):'Date TBD';
  const location=first.program?[first.venueName&&first.address,first.city,first.state].filter(Boolean).join(' · '):'';
  let affiliate=false,sample=false;
  const items=rows.map(({pin})=>{
    const shows=eventPerformancesOnDay(pin.event,day,now);
    if(!shows.length)return '';
    const icon=pin.category?productionIcon(pin):pin.icon;
    const times=shows.map(show=>{
      const {time,href,label,tracked,extra}=ticketDetails(show,account);
      if(tracked)affiliate=true;
      if(show.sampleSlot)sample=true;
      const action=href
        ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer${tracked?' sponsored':''}" aria-label="${escapeHtml(label)} for ${escapeHtml(time)}" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 9px;background:#ffed24;color:#071825;font:700 12px system-ui;border-radius:12px;text-decoration:none;text-align:center">${escapeHtml(label)} →</a>`
        : `<span style="color:#536274;text-align:right">${escapeHtml(sampleLabel(show.sampleSlot)||'Tickets unavailable')}</span>`;
      return `<div class="tm-showtime" style="display:grid;grid-template-columns:minmax(max-content,1fr) fit-content(60%);align-items:center;gap:6px;padding:5px 0">
        <strong style="font-size:14px;white-space:nowrap">${escapeHtml(time)}</strong>${action}
        ${show.price||extra?`<div style="grid-column:1/-1;font-size:12px">${escapeHtml([show.price,extra].filter(Boolean).join(' · '))}</div>`:''}
      </div>`;
    }).join('');
    return `<section style="border-top:1px solid #e4e7eb;padding-top:8px">
      <div style="font:700 14px/1.35 system-ui">${escapeHtml(icon)} ${escapeHtml(pin.event.name)}</div>${times}</section>`;
  }).join('');
  return `<div class="gm-iw" style="padding:10px 6px;min-width:186px;overflow-wrap:anywhere">
    <div class="popup-name">${escapeHtml(venue)}</div>
    <div class="tm-showtimes" style="margin-top:6px;max-height:min(42vh,350px);overflow-y:auto;overscroll-behavior:contain">${items||'No performances scheduled for this day.'}</div>
    <div style="font:12px/1.4 system-ui;color:#536274;margin-top:5px">${escapeHtml([date,location].filter(Boolean).join(' · '))}</div>
    ${affiliate?'<small>Ticketmaster · WADUP may earn a commission</small>':''}${sample?'<small>Test events</small>':''}</div>`;
}
