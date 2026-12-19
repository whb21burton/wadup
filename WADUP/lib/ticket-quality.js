import {resolveTicketLocations} from './ticket-locations.js';
// Structural validation only; never request ticket pages during map rendering.
const rejectedEventIds = new Set(['Z7r9jZ1A7Pv4y','Z7r9jZ1A70gug']);
const ticketHosts = new Set(['www.ticketmaster.com','ticketmaster.com','www.ticketmaster.ca','ticketmaster.ca','www.livenation.com','livenation.com','www.ticketweb.com','ticketweb.com','www.ticketweb.ca','ticketweb.ca','www.universe.com','universe.com','www.etix.com','www.axs.com','seatgeek.com','www.gofevo.com']);
const affiliateHost='ticketmaster.evyy.net';
const usProviders=new Set(['www.ticketmaster.com','ticketmaster.com','www.livenation.com','livenation.com']);
export function isPaidTicketLink(href) {
  try {
    const url=new URL(href);
    return url.protocol==='https:' && url.hostname===affiliateHost && !url.username && !url.password && !url.port;
  } catch { return false; }
}
export function protectedTicketPreview() {
  if(process.env.NEXT_PUBLIC_SUPABASE_URL==='https://abershsbvasnmexgaeje.supabase.co')return true;
  if(typeof window==='undefined')return false;
  const host=window.location.hostname;
  return host==='dev.wadup.app'||host.endsWith('.vercel.app');
}
export function ticketDestination(url) {
  try {
    let u=new URL(url);
    if(u.hostname===affiliateHost) {
      if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||
         !['/c/7691820/264167/4272','/c/APP/264167/4272'].includes(u.pathname)||u.searchParams.getAll('u').length!==1||
         [...u.searchParams.keys()].some(k=>k!=='u'&&k!=='utm_medium'))return null;
      u=new URL(u.searchParams.get('u'));
      if(!usProviders.has(u.hostname))return null;
    }
    if(u.protocol!=='https:'||u.username||u.password||u.port||!ticketHosts.has(u.hostname)||u.pathname.length<=1)return null;
    if(/^(www\.)?(ticketmaster|livenation)\./.test(u.hostname)&&!/\/event\/[a-z0-9_-]+(?:\/|$)/i.test(u.pathname))return null;
    // Preserve provider-specific query parameters; some identify the performance.
    u.hash='';
    return u.href;
  }catch{return null;}
}
export function ticketStatus(e) { if (rejectedEventIds.has(String(e.tm_id||e.id||'').replace(/^tm_/,''))) return 'dead'; const v=e.ticket_verification; return v?.url === ticketDestination(e.url) && Date.parse(v.expires_at)>Date.now() ? v.status : 'unknown'; }
export function ticketQuality(url) {
 const destination=ticketDestination(url);
 if(!destination)return 0;
 return rejectedEventIds.has(new URL(destination).pathname.split('/').filter(Boolean).pop())?0:2;
}
export function catalogTicketUrl(raw) {
 const destination=ticketDestination(raw);
 if(!destination||!ticketQuality(destination))return null;
 const provider=new URL(destination);
 if(!usProviders.has(provider.hostname))return destination;
 if([...provider.searchParams.keys()].some(k=>/^(?:irgwc|irclickid|sharedid|aid|affiliateid)$/i.test(k)))return null;
 return 'https://ticketmaster.evyy.net/c/7691820/264167/4272?u='+encodeURIComponent(destination);
}
export function affiliateTicketUrl(ticketUrl, account) {
 const destination=ticketDestination(ticketUrl);
 if(!destination||!ticketQuality(destination))return null;
 const provider=new URL(destination);
 if(!usProviders.has(provider.hostname))return destination;
 // Hold unknown tracking formats until Ticketmaster confirms attribution rules.
 if(protectedTicketPreview()||String(account)!=='7691820')return null;
 if([...provider.searchParams.keys()].some(k=>/^(?:irgwc|irclickid|sharedid|aid|affiliateid)$/i.test(k)))return null;
 return `https://ticketmaster.evyy.net/c/${encodeURIComponent(account)}/264167/4272?u=${encodeURIComponent(destination)}`;
}
export function officialTicketLink(officialUrl, venueWebsite, affiliateAccount) {
 try {
  const url=new URL(officialUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  if(ticketDestination(url.href)&&!ticketQuality(url.href))return null;
  if(url.href===venueWebsite||url.pathname==='/')return null;
  let label='View official event';
  if(url.hostname==='foxtheatre.evenue.net'&&/SEGet(?:Group|Event)List/i.test(url.pathname))label='Choose a performance on the official site';
  else if(ticketDestination(url.href)||['eventim.us','www.eventim.us'].includes(url.hostname)||
    (url.hostname==='my.alliancetheatre.org'&&/^\/\d+\/\d+\/?$/.test(url.pathname))||
    (url.hostname==='foxtheatre.evenue.net'&&/^\/events\/[^/]+\/?$/.test(url.pathname)))label='Get Tickets';
  if(url.hostname===affiliateHost||usProviders.has(url.hostname)) {
   const tracked=affiliateTicketUrl(url.href,affiliateAccount);
   return tracked ? {url:tracked,label} : null;
  }
  return {url:url.href,label};
 }catch{return null;}
}
export function preferredTicketRecord(a,b) {
  const score = e => (ticketStatus(e)==='working'?1000:ticketStatus(e)==='dead'?-1000:0) + ticketQuality(e.url)*100 + (e.price ? 10 : 0) + (e.address ? 4 : 0) + ((e.img || e.image_url) ? 1 : 0);
  return score(b)>score(a) ? b : a;
}
export function suppressTicketDuplicates(rows) {
  rows=resolveTicketLocations(rows,row=>ticketStatus(row)!=="dead" && ticketQuality(row.url)>0);
  const groups = new Map();
  const knownReplacement = new Map([
    ['Z7r9jZ1A7Pv4y','rZ7HnEZ1Afr3OS'],
    // Center Stage directs the Dec 18 ONEUS performance to Ticketmaster.
    ['rZ7HnEZ1Af1oqf','vvG1zZ_oSx1ht6'],
  ]);
  const ids = new Set(rows.filter(e=>ticketStatus(e)!=='dead').map(e=>String(e.tm_id||e.id||'').replace(/^tm_/,'')));
  const norm = s => String(s||'').normalize('NFKC').toLowerCase().replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  // A seating product and the game can have different provider IDs.
  // Require the same arena, local start, sport and both team names.
  const matchup=e=>{
    const venue=norm(e.venue_name||e.venueName);
    const day=e.date_str||e.dateStr, time=e.time_str||e.timeStr;
    if(!venue||!day||!time||!e.city||!e.state||e.segment!=='Sports')return null;
    const title=norm(e.name).replace(/ premium seating$/,'')
      .replace(/\bny rangers\b/g,'new york rangers').replace(/\bversus\b/g,'vs');
    if(!/^.+ vs .+$/.test(title))return null;
    return JSON.stringify([venue,norm(e.city),norm(e.state),norm(e.genre),day,time.slice(0,5),title]);
  };
  const premium=e=>/\bpremium seating$/i.test(String(e.name||'').trim());
  const games=new Set(rows.filter(e=>!premium(e)&&ticketStatus(e)!=='dead').map(matchup).filter(Boolean));
  for (const e of rows) {
    // Ancillary tickets must not enter show counts, ranks or badge slots.
    // Preserve actual concerts with "garage" or "dinner" in their titles.
    if(!e.program && !e.is_official && (
      /\badd[\s-]*on\s*$/i.test(e.name) ||
      (e.segment==='Miscellaneous' && /^garage\s*[-–—]\s*\d+\s+[^:]+:\s*\S/i.test(e.name)) ||
      /^(?:event\s+)?parking (?:pass(?:es)?|only)\b/i.test(e.name)
    ))continue;
    if(premium(e)&&games.has(matchup(e)))continue;
    const replacement=knownReplacement.get(String(e.tm_id||e.id||'').replace(/^tm_/,''));
    if(replacement && ids.has(replacement)) continue;
    const date=e.dateStr||e.date_str, time=e.timeStr||e.time_str;
    const key = date && time && e.city && e.address ? [norm(e.name),norm(e.city),norm(e.state),norm(e.address).replace(/\bavenue\b/g,'ave').replace(/\bstreet\b/g,'st').replace(/\broad\b/g,'rd').replace(/\bboulevard\b/g,'blvd'),date,time.slice(0,5)].join('|') : 'id:'+ (e.id||e.tm_id);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(e);
  }
  return [...groups.values()].flatMap(group => {
    // A plausible URL is not proof that a purchase page works.
    // Preserve ambiguous records rather than discard a working event.
    const working = group.filter(e => ticketStatus(e)==='working');
    return working.length ? group.filter(e=>ticketStatus(e)!=='dead') : group;
  });
}

// Explicitly reported broken destinations; retain the event and offer a venue fallback.
export function ticketFallback(e) {
  const id=String(e.tm_id||e.id||'').replace(/^tm_/,'');
  if(id==='Z7r9jZ1A70gug') return {url:'https://www.alliancetheatre.org/',label:'Check with Alliance Theatre'};
  return null;
}

// This host is shared by many organizers. Only these venue-verified series links are approved.
const woodshopTickets = new Set([
  'https://kickassconcerts.ticketspice.com/tuesday-bluesday',
  'https://kickassconcerts.ticketspice.com/foreverbluegrass',
]);
export function reviewedRecurringTicket(sourceUrl) {
  return woodshopTickets.has(sourceUrl) ? sourceUrl : null;
}
