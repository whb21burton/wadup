import {sampleDestination, sampleLabel} from './ticketmaster-cache.js';
import {CATEGORY_LABELS, formatTime} from './data.js';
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

export function renderEventPopup(ev, selectedDay, icon, affiliateAccount, now = new Date()) {
  const performances = eventPerformancesOnDay(ev, selectedDay, now);
  const showingRows = performances.map(show => {
    const day = show.dateStr ? new Date(show.dateStr + 'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}) : 'Date TBD';
    const fallback = show.sampleSlot ? null : officialTicketLink(show.officialUrl, show.venueWebsite, affiliateAccount) || ticketFallback(show) ||
      (show.venueWebsite ? {url:show.venueWebsite,label:'View venue schedule'} : null);
    const p = show.program;
    if (p && fallback) {
      const labels = {tickets:'Get tickets',selector:'Choose performance',rsvp:'RSVP via organizer',booking:'Choose class',listing:'View official event'};
      fallback.label = labels[p.linkKind] || 'View official event';
    }
    const ticketLink = show.sampleSlot ? sampleDestination(show.id.replace(/^tm_/, '')) : !p && ticketStatus(show) !== 'dead' ? (show.devCatalog ? catalogTicketUrl(show.url) : affiliateTicketUrl(show.url, affiliateAccount)) : null;
    const extra = p ? [p.end && '– ' + formatTime(p.end), p.doors && 'Doors ' + formatTime(p.doors),
      p.free === true && 'Free', p.room].filter(Boolean).join(' · ') : '';
    return `<div style="padding:10px 0;border-top:1px solid #e4e7eb">
      <div class="popup-row"><span class="popup-stat">📅 ${escapeHtml(day)} · ${escapeHtml(show.timeStr ? formatTime(show.timeStr) : 'Time TBD')}</span>
      ${show.price ? `<span class="popup-stat popup-price">${escapeHtml(show.price)}</span>` : ''}</div>
      ${p ? escapeHtml([extra, p.terms].filter(Boolean).join(' · ')) : ''}
      ${ticketLink ? `<a class="popup-link" href="${escapeHtml(ticketLink)}" target="_blank" rel="noopener noreferrer sponsored">🎟️ Get Tickets for ${escapeHtml(show.timeStr ? formatTime(show.timeStr) : day)} →</a>` : fallback ? `<a class="popup-link" href="${escapeHtml(fallback.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(fallback.label)} →</a>` : `<span style="color:#777">${escapeHtml(sampleLabel(show.sampleSlot) || "Ticket information unavailable.")}</span>`}
    </div>`;
  }).join('');

  return `
    <div class="gm-iw">
      <div class="popup-name">${icon} ${escapeHtml(ev.name)}</div>
      <div class="popup-type">${ev.program ? escapeHtml([ev.venueName,ev.address,ev.city,ev.state].join(' · ')) : escapeHtml(CATEGORY_LABELS[ev.cat] || ev.cat)+(ev.city ? ' · ' + escapeHtml(ev.city) + ', ' + escapeHtml(ev.state) : '')}</div>
      <div class="tm-showtimes" style="max-height:300px;overflow-y:auto;overscroll-behavior:contain">${showingRows || '<div style="padding:10px 0">No performances scheduled for this day.</div>'}</div>
      <div class="popup-source">${performances.some(show => show.isOfficial || show.officialUrl) ? 'Official venue schedule' : ev.sampleSlot ? 'Ticketmaster preview · test data' : ev.devCatalog ? 'Ticketmaster · WADUP may earn a commission' : 'via Ticketmaster'}</div>
    </div>`;
}
