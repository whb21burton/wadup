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

export function renderEventPopup(ev, selectedDay, icon, affiliateAccount, now = new Date(), category='') {
  const performances = eventPerformancesOnDay(ev, selectedDay, now);
  const day = selectedDay ? new Date(selectedDay + 'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}) : 'Date TBD';
  let affiliate = false;
  const showingRows = performances.map(show => {
    const {time,href,label,tracked,extra}=ticketDetails(show,affiliateAccount);
    if (tracked) affiliate = true;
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

// One purchase control per production. Keep separate destinations selectable
// without sending a user to the first performance by default.
export function renderVenueBill(rows,day,account,now=new Date()){
  const date=new Date(day+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  const style='display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 6px;background:#ffed24;color:#071825;font:700 12px system-ui;border-radius:12px;text-decoration:none;cursor:pointer';
  let affiliate=false,sample=false;
  const link=(ticket,text,css)=>`<a href="${escapeHtml(ticket.href)}" target="_blank" rel="noopener noreferrer${ticket.tracked?' sponsored':''}" style="${css}">${escapeHtml(text)}</a>`;
  const items=rows.map(({pin})=>{
    const shows=eventPerformancesOnDay(pin.event,day,now);
    if(!shows.length)return '';
    const tickets=shows.map(show=>{
      const ticket=ticketDetails(show,account);
      if(ticket.tracked)affiliate=true;
      if(show.sampleSlot)sample=true;
      return {...ticket,details:[ticket.time,show.price,ticket.extra].filter(Boolean).join(' · ')};
    });
    const valid=tickets.filter(t=>t.href);
    const first=valid[0];
    let action='';
    if(first){
      const label=valid.every(t=>t.label===first.label)?first.label:'Choose time';
      if(tickets.every(t=>t.href===first.href)){
        action=link(first,label+' →',style);
      }else{
        action=`<details><summary style="${style}">${escapeHtml(label)} ▾</summary>${valid.map(t=>link(t,t.details,'display:block;padding:10px 2px;color:#006574')).join('')}</details>`;
      }
    }
    const times=tickets.map(t=>escapeHtml(t.details+(t.href?'':' · Tickets unavailable'))).join('<br>');
    return `<section style="border-top:1px solid #e4e7eb;padding:9px 0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
      <div style="flex:1 1 75px;overflow-wrap:anywhere"><strong>${escapeHtml(productionIcon(pin))} ${escapeHtml(pin.event.name)}</strong>
      <div style="margin-top:4px;font:500 13px/1.5 system-ui;color:#475569">${times}</div></div>${action}</section>`;
  }).join('');
  return `<div class="gm-iw" style="padding:10px 6px;min-width:186px"><div class="popup-name">${escapeHtml(rows[0].pin.event.venueName)}</div>
    <div style="margin:4px 0 8px">${escapeHtml(date)}</div>
    <div class="tm-showtimes" style="max-height:min(42vh,350px);overflow-y:auto;overscroll-behavior:contain">${items||'No performances scheduled for this day.'}</div>
    ${affiliate?'<small>Ticketmaster · WADUP may earn a commission</small>':''}${sample?'<small>Test events</small>':''}</div>`;
}
