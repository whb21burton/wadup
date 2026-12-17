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
  const key=e.venueId || JSON.stringify([e.venueName||pin.id,pin.lat,pin.lng]);
  const times=(e.showings||[e]).filter(s=>s.dateStr===day&&s.timeStr).map(s=>s.timeStr).sort();
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({pin,times});
 }
 return [...groups.values()].map(g=>g.sort((a,b)=>
  (a.times[0]||'99').localeCompare(b.times[0]||'99')||String(a.pin.id).localeCompare(String(b.pin.id))));
}

// Separate tap targets in screen pixels. Never mutate the geographic anchor.
function overlaps(a,b) {
 return a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
}
export function placeEventGlyphs(points,occupied=[],bounds=null) {
 const used=[...occupied];
 return points.map(({x,y})=>{
  const candidates=[];
  for(let ring=0;;ring++){
   for(let col=-ring;col<=ring;col++)for(let row=-ring;row<=ring;row++){
    if(Math.max(Math.abs(col),Math.abs(row))!==ring)continue;
    const dx=col*46||0,dy=row*46||0;
    const box={left:x+dx-22,right:x+dx+22,top:y+dy-22,bottom:y+dy+22};
    if(used.some(b=>overlaps(box,b)))continue;
    const outside=bounds && (box.left<bounds.left||box.right>bounds.right||box.top<bounds.top||box.bottom>bounds.bottom);
    candidates.push({dx,dy,box,score:dx*dx+dy*dy+(outside?100000:0)});
   }
   if(candidates.length && (ring>=2||candidates.some(p=>p.score<100000))){
    const best=candidates.sort((a,b)=>a.score-b.score)[0];
    used.push(best.box);
    return best;
   }
  }
 });
}

// Hover effects and InfoWindow animation change measured DOM rectangles.
 // Keep offsets independent of those effects until the map or inventory changes.
const layouts=new WeakMap();
export function stablePlacements(map,key,compute){
 const previous=layouts.get(map);
 if(previous?.key===key)return previous.positions;
 const positions=compute();
 layouts.set(map,{key,positions});
 return positions;
}

export function layoutEventPins(pins,map,day,venues) {
 if(!pins.length)return;
 const items=pins.map(({el,event})=>{
  const root=el.firstElementChild;
  const pill=root.querySelector('.wu-pill'),tail=root.querySelector('.wu-tail');
  el.style.translate='none';
  pill.style.display=tail.style.display='';
  ticketCorner(root,ticketmasterOnDay(event,day));
  return {el,pill,tail,glyph:root.querySelector('.wu-tm-attached-emoji')};
 });
 const occupied=[];
 for(const {el} of venues){
  for(const node of el.querySelectorAll('.wu-ranked-attached-emoji,.wu-bar-discovery-emoji,.wu-emoji-icon,.wu-discovery-dot,.wu-pill')){
   if(node.getClientRects().length)occupied.push(node.getBoundingClientRect());
  }
 }
 const points=items.map(item=>{
  const rect=item.glyph.getBoundingClientRect();
  item.label=item.pill.getBoundingClientRect();
  return {x:(rect.left+rect.right)/2,y:(rect.top+rect.bottom)/2};
 });
 const bounds=map.getDiv().getBoundingClientRect();
 const key=JSON.stringify([day,map.getZoom(),map.getCenter()?.toJSON(),bounds.width,bounds.height,
  pins.map(p=>[p.id,p.lat,p.lng]),venues.map(p=>[p.id,p.lat,p.lng,p.tier]).sort()]);
 const ready=items.every(item=>item.glyph.offsetWidth && item.el.style.left && item.el.style.top);
 const compute=()=>placeEventGlyphs(points,occupied,bounds);
 const placements=ready?stablePlacements(map,key,compute):compute();
 const reserved=occupied.concat(placements.map(p=>p.box));
 items.forEach(({el,pill,tail,label},i)=>{
  const {dx,dy,box}=placements[i];
  el.style.translate=dx+'px '+dy+'px';
  const shifted={left:label.left+dx-6,right:label.right+dx+8,top:label.top+dy-9,bottom:label.bottom+dy+4};
  if(reserved.some(b=>b!==box&&overlaps(shifted,b))){
   pill.style.display=tail.style.display='none';
  }else reserved.push(shifted);
 });
}
