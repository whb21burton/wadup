import {matchPerformance,performanceTitle} from './venue-schedule.js';
import {ticketDestination,ticketStatus,ticketQuality,preferredTicketRecord} from './ticket-quality.js';
import {EVENT_VENUES,matchEventVenue} from './event-venues.js';

export function excludeOwnerCorrectedShowtimes(officialRows, correctedSources) {
 const sources = correctedSources.map(row => ({
  venueId: EVENT_VENUES.find(v => v.legacyVenueId === row.venue_id)?.id ||
    matchEventVenue({...row.venues,venue_name:row.venues?.name})?.id,
  name: row.title,
  dateStr: row.start_time?.slice(0,10),
  timeStr: row.start_time?.slice(11,16),
 }));
 return officialRows.filter(show => !sources.some(source => matchPerformance(show,source)));
}
function providerPerformance(url){
 const destination=ticketDestination(url);
 if(!destination)return null;
 const {hostname,pathname}=new URL(destination);
 const ticketmaster=pathname.match(/\/event\/([a-z0-9_-]+)\/?$/i);
 if(ticketmaster&&/(?:^|\.)ticketmaster\.(?:com|ca)$/.test(hostname))return 'ticketmaster:'+ticketmaster[1].toUpperCase();
 const axs=pathname.match(/^\/events\/(\d+)(?:\/|$)/);
 return axs&&hostname==='www.axs.com' ? 'axs:'+axs[1] : null;
}
export function reconcileVenuePerformances(officialRows,ticketRows){
 const consumed=new Set();
 const ticketRowsByVenue=new Map();
 for(const row of ticketRows){
  if(!row.venueId)continue;
  if(!ticketRowsByVenue.has(row.venueId))ticketRowsByVenue.set(row.venueId,[]);
  ticketRowsByVenue.get(row.venueId).push(row);
 }
 const performances=officialRows.map(official=>{
  const providerId=providerPerformance(official.officialUrl);
  const matches=(ticketRowsByVenue.get(official.venueId)||[]).filter(t=>matchPerformance(official,t)||
   (providerId&&official.dateStr===t.dateStr&&official.timeStr&&t.timeStr&&
    official.timeStr.slice(0,5)===t.timeStr.slice(0,5)&&providerPerformance(t.url)===providerId));
  matches.forEach(t=>consumed.add(t));
  const usable=matches.filter(t=>ticketStatus(t)==='working'&&ticketQuality(t.url));
  const ids=new Set(usable.map(t=>providerPerformance(t.url)||ticketDestination(t.url)));
  const officialTarget=official.officialUrl&&/^(?:https:\/\/(?:www\.)?eventim\.us\/|https:\/\/eventrise\.com\/)/.test(official.officialUrl);
  const ticketConflict=ids.size>1||Boolean(usable.length&&(
    (providerId&&!ids.has(providerId))||officialTarget||official.ticketHold));
  const preferred=ticketConflict?null:usable.reduce((a,b)=>a?preferredTicketRecord(a,b):b,null);
  const destination=ticketDestination(official.officialUrl);
  const dead=destination&&matches.some(row=>ticketStatus(row)==='dead'&&
   (ticketDestination(row.url)===destination||(providerId&&providerPerformance(row.url)===providerId)));
  const officialUrl=dead ? null : official.officialUrl;
  return {...official,officialUrl,...(ticketConflict?{ticketConflict:true}:{}),ticketCandidates:matches,preferredTicket:preferred,
   purchaseUrl:preferred?.url||officialUrl,
   purchaseSource:preferred?'ticket-provider':'official-venue',
   purchaseStatus:preferred?ticketStatus(preferred):'official-fallback'};
 });
 return {performances,unmatchedTicketRows:ticketRows.filter(t=>!consumed.has(t))};
}

// A reviewed community location is never a business or a fallback for a nearby room.
// Keep the public shape explicit. Audit, approval and licensing metadata stay private.
const segments = new Map([
 ['live_music','Music'], ['comedy','Comedy'], ['farmers_market','Festivals & Markets'],
 ['festival','Festivals & Markets'], ['special_event','Special Event'], ['theater','Theater'],
]);
export function reviewedPerformance(row) {
 const d=row.event_details, place=d?.location;
 if (!row.performance_key?.startsWith('reviewed:') || !place || place.id!==row.venue_id ||
     place.use!=='event-only' || place.inventory!==false || place.ranked!==false ||
     !place.name || !place.address || !Number.isFinite(place.lat) || Math.abs(place.lat)>90 ||
     !Number.isFinite(place.lng) || Math.abs(place.lng)>180 || !segments.has(d.kind) ||
     d.date!==row.local_date || d.start!==row.local_time?.slice(0,5) || row.name!==d.title ||
     (d.end!=null && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.end) || d.end<=d.start)) ||
     !d.terms || d.canceled || d.status==='canceled') return null;
 const destination=d.ticket_url || d.showSelector || d.bookingSelector || d.source;
 if (destination!==row.official_url) return null;
 for (const raw of [destination,d.source]) {
  try {
   const link=new URL(raw);
   if(link.protocol!=='https:' || link.username || link.password || link.port)return null;
  } catch {return null;}
 }
 return {venueId:place.id,venueName:place.name,venueType:'event-only',city:place.city,state:place.state,
  location:{address:place.address,lat:place.lat,lng:place.lng},name:row.name,dateStr:row.local_date,
  timeStr:row.local_time,officialUrl:destination,lastVerifiedAt:row.last_seen_at,
  program:{kind:d.kind,segment:segments.get(d.kind),end:d.end,doors:d.doors,room:d.room,terms:d.terms,
   free:d.free,priceCents:d.price_cents,ageMin:d.age_min,minimumCents:d.minimum_food_or_drink_cents_per_person,
   source:d.source,linkKind:d.ticket_url?'tickets':d.showSelector?'selector':d.bookingSelector?'booking':d.rsvp?'rsvp':'listing'}};
}

export function mergeOfficialEventRows(officialRows, ticketRows) {
 const locatedRows = officialRows.filter(({location}) => Number.isFinite(location?.lat) && Number.isFinite(location?.lng));
 if (!locatedRows.length) return ticketRows;
 const tickets = ticketRows.map(row => ({...row, venueId: matchEventVenue(row)?.id, dateStr: row.date_str, timeStr: row.time_str}));
 const {performances, unmatchedTicketRows} = reconcileVenuePerformances(locatedRows, tickets);
 return [...unmatchedTicketRows, ...performances.map(performance => {
  const {location, ticketCandidates} = performance;
  // Preserve the venue's branded URL when both sources identify the same
  // Ticketmaster performance. Matching a title alone is insufficient.
  const id=providerPerformance(performance.officialUrl);
  const catalogMatch=id?.startsWith('ticketmaster:') && ticketCandidates.find(row=>
    row.devCatalog && ticketStatus(row)!=='dead' && providerPerformance(row.url)===id);
  const preferredTicket=catalogMatch
    ? {...catalogMatch,url:performance.officialUrl}
    : performance.preferredTicket;
  return {...preferredTicket,
   tm_id: preferredTicket?.tm_id || 'official_' + [performance.venueId, performance.name, performance.dateStr, performance.timeStr].map(encodeURIComponent).join('_'),
   name: performanceTitle(performance.name), venue_name: performance.venueName, city: performance.city, state: performance.state,
   lat: location.lat, lng: location.lng, address: location.address,
   date_str: performance.dateStr, time_str: performance.timeStr,
   ...(performance.program ? {program:performance.program,locationId:performance.venueId} : {}),
   segment: performance.program?.segment || preferredTicket?.segment || (performance.venueType === 'theater' ? 'Theater' : 'Music'),
   official_url: performance.officialUrl, is_official: true, url: preferredTicket?.url || '',
  };
 })];
}
