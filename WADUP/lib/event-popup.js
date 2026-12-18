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

export function renderEventPopup(ev, selectedDay, icon, affiliateAccount, now = new Date(), category='') {
  const performances = eventPerformancesOnDay(ev, selectedDay, now);
  const day = selectedDay ? new Date(selectedDay + 'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}) : 'Date TBD';
  let affiliate = false;
  const showingRows = performances.map(show => {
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
    if (tracked) affiliate = true;
    const extra = p ? [p.end && '– ' + formatTime(p.end), p.doors && 'Doors ' + formatTime(p.doors),
      p.free === true && 'Free', p.room, p.terms].filter(Boolean).join(' · ') : '';
    return `<div style="border-top:1px solid #e4e7eb;padding:6px 0">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <strong style="font-size:14px;color:#122136">${escapeHtml(time)}${show.price ? ' · '+escapeHtml(show.price) : ''}</strong>
        ${href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer${tracked?' sponsored':''}" aria-label="${escapeHtml(label)} for ${escapeHtml(time)}" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 12px;background:#ffed24;color:#071825;font:700 13px system-ui;border-radius:12px;text-decoration:none">${escapeHtml(label)} →</a>` : `<span style="color:#536274">${escapeHtml(sampleLabel(show.sampleSlot) || 'Tickets unavailable')}</span>`}
      </div>${extra ? `<div>${escapeHtml(extra)}</div>` : ''}
    </div>`;
  }).join('');
  const venue = ev.program ? [ev.venueName,ev.address,ev.city,ev.state].filter(Boolean).join(' · ') : ev.venueName || ev.city;
  return `<div class="gm-iw">
    <div class="popup-name">${icon} ${escapeHtml(ev.name)}</div>
    <div style="font:500 13px/1.4 system-ui;color:#475569;margin:4px 0 10px">${escapeHtml([venue,category,day].filter(Boolean).join(' · '))}</div>
    <div class="tm-showtimes" style="max-height:300px;overflow-y:auto;overscroll-behavior:contain">${showingRows || 'No performances scheduled for this day.'}</div>
    ${affiliate ? '<div style="font:12px system-ui;color:#536274;margin-top:5px">Ticketmaster · WADUP may earn a commission</div>' : ev.sampleSlot ? '<small>Test events</small>' : ''}
  </div>`;
}
