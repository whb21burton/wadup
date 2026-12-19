import {scheduled} from './venue-program.js';
import {productionIcon} from './performance-venue.js';
import {sampleDestination, sampleLabel} from './ticketmaster-cache.js';
import {formatTime} from './data.js';
import {businessVenueClock} from './business-dashboard.js';
import {catalogTicketUrl,affiliateTicketUrl, officialTicketLink, ticketFallback, ticketStatus,isPaidTicketLink} from './ticket-quality.js';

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
    const tracked = isPaidTicketLink(href);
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
  let sample=false;
  const items=rows.map(({pin})=>({pin,shows:(pin.event.showings||[pin.event])
    .filter(show=>scheduled(show,day)).sort((a,b)=>(a.timeStr||'99').localeCompare(b.timeStr||'99'))}))
    .sort((a,b)=>(a.shows[0]?.timeStr||'99').localeCompare(b.shows[0]?.timeStr||'99'))
    .map(({pin,shows})=>{
    if(!shows.length)return '';
    const icon=pin.category?productionIcon(pin):pin.icon;
    const notes=[];
    const times=shows.map(show=>{
      const {time,href,label,tracked,extra}=ticketDetails(show,account);
      if(show.sampleSlot)sample=true;
      if(extra)notes.push(`<div class="tm-showtime-details">${escapeHtml(time+' · '+extra)}</div>`);
      const action=href
        ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer${tracked?' sponsored':''}" aria-label="${escapeHtml(label)} for ${escapeHtml(time)}${tracked?', paid link':''}" class="tm-ticket-action">${escapeHtml(label)} →${tracked?'<span class="tm-paid-link">Paid link</span>':''}</a>`
        : `<span class="tm-ticket-status">${escapeHtml(sampleLabel(show.sampleSlot)||'Tickets unavailable')}</span>`;
      return `<div class="tm-showtime">
        <div class="tm-showtime-row"><strong>${escapeHtml(time)}</strong>${action}</div>
        ${show.price?`<div class="tm-showtime-details">${escapeHtml(show.price)}</div>`:''}
      </div>`;
    }).join('');
    return `<div class="tm-production">
      <div class="tm-production-name">${escapeHtml(icon)} ${escapeHtml(pin.event.name)}</div>${times}
      ${notes.length?`<div class="tm-production-notes">${notes.join('')}</div>`:''}</div>`;
  }).join('');
  return `<div class="gm-iw tm-event-popup">
    <div class="popup-name">${escapeHtml(venue)}</div>
    <div class="tm-showtimes" role="region" aria-label="Showtimes" tabindex="0">${items||'No performances scheduled for this day.'}</div>
    <div class="tm-event-meta">${escapeHtml([date,location].filter(Boolean).join(' · '))}</div>
    ${sample?'<small class="tm-event-meta">Test events</small>':''}</div>`;
}
