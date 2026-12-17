// Only use the venue's own structured events. The visible listing may be paginated.
export function signalListing(html,venue) {
 const found=new Map(), conflicts=new Set();
 const eastern=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',dateStyle:'short',timeStyle:'medium'});
 function visit(node) {
  if(Array.isArray(node)){ node.forEach(visit); return; }
  if(!node || typeof node!=='object')return;
  if([node['@type']].flat().some(t=>['Event','MusicEvent','TheaterEvent'].includes(t))) {
   let url;
   try {url=new URL(node.url,venue.website);}catch{return;}
   if(url.origin!==new URL(venue.website).origin||url.username||url.password||
      !/^\/(shows|events)\/detail\/[a-z0-9-]+-\d+\/?$/i.test(url.pathname))return;
   const officialUrl=url.origin+url.pathname.replace(/^\/events\//,'/shows/').replace(/\/$/,'');
   const name=typeof node.name==='string'?node.name.trim():'';
   const location=typeof node.location==='string'?node.location:node.location?.name;
   if(!venue.aliases.includes(location))return;
   if(!name||/cancelled|canceled|postponed|rescheduled/i.test(name)||
      (node.eventStatus&&!/^(?:https?:\/\/schema\.org\/)?EventScheduled$/.test(node.eventStatus))){
    conflicts.add(officialUrl);return;
   }
   if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:Z|[+-]\d\d:\d\d)$/.test(node.startDate))return;
   const instant=Date.parse(node.startDate);
   if(!Number.isFinite(instant))return;
   const [dateStr,timeStr]=eastern.format(instant).split(' ');
   const row={venueId:venue.id,name,dateStr,timeStr,officialUrl,source:'official-venue'};
   const key=JSON.stringify([name,dateStr,timeStr]);
   if(found.has(key)&&found.get(key).officialUrl!==officialUrl) {
    conflicts.add(officialUrl); conflicts.add(found.get(key).officialUrl);
   }
   found.set(key,row);
   return;
  }
  Object.values(node).forEach(visit);
 }
 for(const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
  try {visit(JSON.parse(match[1]));} catch { /* ignore malformed blocks */ }
 }
 return [...found.values()].filter(row=>!conflicts.has(row.officialUrl));
}
