import {ticketDestination} from './ticket-quality.js';

export function ticketmasterOnDay(event,day) {
 return (event.showings||[event]).some(show=>{
  if(show.dateStr && show.dateStr!==day)return false;
  const url=ticketDestination(show.url)||ticketDestination(show.officialUrl);
  return url && /^(www\.)?ticketmaster\.(com|ca)$/.test(new URL(url).hostname);
 });
}

function ticketCorner(root,enabled) {
 let badge=root.querySelector('.wu-ticket-corner');
 if(!enabled){badge?.remove();return;}
 if(badge)return;
 badge=document.createElement('span');
 badge.className='wu-ticket-corner';
 badge.setAttribute('role','img');
 badge.setAttribute('aria-label','Ticketmaster');
 badge.textContent='🎟️';
 badge.style.cssText='position:absolute;right:-6px;top:-8px;font-size:16px;line-height:18px;pointer-events:none;';
 root.style.position='relative';
 root.append(badge);
}

// Group at the venue identity, never by distance between different venues.
export function eventGroups(pins,day) {
 const groups=new Map();
 for(const pin of pins) {
  const e=pin.event;
  const key=e.venueId || JSON.stringify([e.venueName?.trim().toLowerCase()||pin.id,pin.lat,pin.lng]);
  const times=(e.showings||[e]).filter(s=>s.dateStr===day&&s.timeStr).map(s=>s.timeStr).sort();
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({pin,times});
 }
 return [...groups.values()].map(g=>g.sort((a,b)=>
  (a.times[0]||'99').localeCompare(b.times[0]||'99')||String(a.pin.id).localeCompare(String(b.pin.id))));
}

// Only a shared venue can change the vertical offset. Map movement, zoom,
 // neighboring pins and label measurements never move a glyph.
export function eventPlacements(pins,day) {
 // Different rooms can share one map point. Stack visually without changing
 // venue identity, profile links, or the show's geographic coordinates.
 const columns=new Map(),addresses=new Map();
 for(const group of eventGroups(pins,day)){
  const {lat,lng}=group[0].pin;
  const valid=Number.isFinite(lat)&&Number.isFinite(lng);
  let key=valid?JSON.stringify([lat,lng]):group;
  // Ticket feeds can differ by fractions of a metre at a shared entrance.
  const address=group[0].pin.event.address?.trim().toLowerCase();
  if(valid&&address){
   if(!addresses.has(address))addresses.set(address,[]);
   const anchors=addresses.get(address);
   const same=anchors.find(a=>Math.hypot(lat-a.lat,(lng-a.lng)*Math.cos(lat*Math.PI/180))*111320<1);
   if(same&&!columns.has(key))key=same.key;
   anchors.push({lat,lng,key});
  }
  if(!columns.has(key))columns.set(key,[]);
  columns.get(key).push(...group);
 }
 return [...columns.values()].flatMap(group=>group.sort((a,b)=>
  (a.times[0]||'99').localeCompare(b.times[0]||'99')||String(a.pin.id).localeCompare(String(b.pin.id))
 ).map(({pin},index)=>({
  pin, stacked:group.length>1, dy:(index+1-group.length)*46
 })));
}

function overlaps(a,b) {
 return a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
}

export function layoutEventPins(pins,map,day,venues) {
 if(!pins.length)return;
 const neighborhood=map.getZoom()>=15;
 const items=eventPlacements(pins,day).map(({pin:{el,event},dy,stacked})=>{
  const root=el.firstElementChild;
  const pill=root.querySelector('.wu-pill'),tail=root.querySelector('.wu-tail');
  const glyph=root.querySelector('.wu-tm-attached-emoji');
  el.style.translate=dy?'0px '+dy+'px':'none';
  // In a column, labels sit beside the emoji, out of the next event's hit area.
  pill.style.position=stacked?'absolute':'';
  pill.style.left=stacked?'calc(100% + 6px)':'';
  pill.style.top=stacked?'5px':'';
  pill.style.width=stacked?'max-content':'';
  pill.style.display=stacked&&!neighborhood?'none':'';
  tail.style.display=stacked?'none':'';
  ticketCorner(root,ticketmasterOnDay(event,day));
  return {pill,tail,glyph,stacked};
 });
 const occupied=[];
 for(const {el} of venues){
  for(const node of el.querySelectorAll('.wu-ranked-attached-emoji,.wu-bar-discovery-emoji,.wu-emoji-icon,.wu-discovery-dot,.wu-pill')){
   if(node.getClientRects().length)occupied.push(node.getBoundingClientRect());
  }
 }
 const bounds=map.getDiv().getBoundingClientRect();
 for(const item of items){
  item.box=item.glyph.getBoundingClientRect();
  occupied.push(item.box);
  item.label=item.pill.getBoundingClientRect();
 }
 for(const {pill,tail,box,label,stacked} of items){
  if(!label.width)continue;
  const area={left:label.left-5,right:label.right+8,top:label.top-8,bottom:label.bottom+3};
  if((stacked&&area.right>bounds.right)||occupied.some(b=>b!==box&&overlaps(area,b))){
   pill.style.display=tail.style.display='none';
  }else occupied.push(area);
 }
}
