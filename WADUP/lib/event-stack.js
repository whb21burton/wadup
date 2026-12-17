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
 badge.style.cssText='position:absolute;right:-6px;top:-8px;font-size:calc(var(--wu-map-emoji,25px) * .64);line-height:1;pointer-events:none;';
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

// Scale artwork only. The center of the hit target stays on the projection.
// Match the city view at zoom 12, then shrink toward a regional speck.
export function mapArtworkScale(zoom) {
 return Math.max(.08,Math.min(1,2**((zoom-12)*.65)));
}

export function mapEmojiSize(ranked) {
 return ranked ? 24 : 14;
}

// Order the visible rows by showtime around the unchanged venue anchor.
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
  pin, group, index, stacked:group.length>1, labelY:(index-(group.length-1)/2)*36
 })));
}

function overlaps(a,b) {
 return a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
}

export function layoutEventPins(pins,map,day,venues) {
 if(!pins.length)return;
 const neighborhood=map.getZoom()>=15;
 const items=eventPlacements(pins,day).map(({pin,group,index,labelY,stacked})=>{
  const {el,event}=pin;
  const compact=stacked&&!neighborhood;
  el.style.display=compact&&index!==0?'none':'';
  pin.compactEvents=compact&&index===0?group:null;
  const root=el.firstElementChild;
  const pill=root.querySelector('.wu-pill'),tail=root.querySelector('.wu-tail');
  const glyph=root.querySelector('.wu-tm-attached-emoji');
  el.style.translate='none';
  if(pin.compactEvents){
   const icons=[...new Set(group.map(row=>row.pin.icon))].slice(0,2);
   const summary=icons.join(' ')+' '+group.length;
   if(!glyph.firstElementChild||glyph.firstElementChild.firstChild?.textContent!==summary){
    const bubble=el.ownerDocument.createElement('span');
    // Keep extra horizontal tap space inside the existing 40px-high glyph.
    bubble.style.cssText='display:block;box-sizing:border-box;white-space:nowrap;margin:0 6px;padding:0 .42em;border-radius:16px;background:white;color:#101b2a;border:1px solid #4cdee9;font:600 12px/1.65 system-ui;transform:scale(var(--wu-map-scale,1));transform-origin:center;';
    bubble.textContent=summary;
    glyph.replaceChildren(bubble);
   }
   el.setAttribute('aria-label',group.length+' events: '+group.map(row=>row.pin.event.name).join(', '));
  }else if(glyph.firstElementChild){
   glyph.textContent=pin.icon;
   el.setAttribute('aria-label',event.name);
  }
  // Move the whole visible row together, including its badge and click target.
  // Without names, all artwork returns to the projected venue point.
  // Compact bubbles already scale their inner span. Single events scale as one
  // unit around the emoji's center so the label and badge stay attached.
  root.style.scale=stacked?'1':'var(--wu-map-scale,1)';
  root.style.translate=stacked&&neighborhood?'0px '+labelY+'px':'none';
  pill.style.position=stacked?'absolute':'';
  pill.style.left=stacked?'calc(100% + 6px)':'';
  pill.style.top=stacked?'50%':'';
  pill.style.translate=stacked?'0 -50%':'';
  pill.style.width=stacked?'max-content':'';
  pill.style.display=stacked&&!neighborhood?'none':'';
  // Leave 3px above the visible emoji, independent of its 40px hit area.
  pill.style.marginBottom=stacked?'':'calc(var(--wu-map-emoji, 24px) * .5 - 17px)';
  tail.style.display='none';
  // Scale the ticket with its bubble, leaving the parent hit target unchanged.
  const target=pin.compactEvents?glyph.firstElementChild:root;
  if(pin.compactEvents)root.querySelector(':scope > .wu-ticket-corner')?.remove();
  ticketCorner(target,pin.compactEvents?group.every(row=>ticketmasterOnDay(row.pin.event,day)):ticketmasterOnDay(event,day));
  const badge=target.querySelector('.wu-ticket-corner');
  if(badge){
   badge.style.top=pin.compactEvents?'-5px':stacked?'calc(50% - var(--wu-map-emoji,25px) * .78)':'-8px';
   badge.style.right=pin.compactEvents?'-5px':stacked?'calc(50% - var(--wu-map-emoji,25px) * .8)':'-6px';
  }
  return {pill,tail,glyph,stacked};
 });
 const occupied=[];
 for(const {el} of venues){
  for(const node of el.querySelectorAll('.wu-ranked-attached-emoji,.wu-bar-discovery-emoji,.wu-emoji-icon,.wu-discovery-dot,.wu-pill')){
   if(node.getClientRects().length)occupied.push(node.getBoundingClientRect());
  }
 }
 for(const item of items){
  item.box=item.glyph.getBoundingClientRect();
  occupied.push(item.box);
  item.label=item.pill.getBoundingClientRect();
 }
 for(const {pill,tail,box,label,stacked} of items){
  if(!label.width)continue;
  const area={left:label.left-5,right:label.right+8,top:label.top-8,bottom:label.bottom+3};
  if(stacked){
   // Keep stacked names on the right even when clipped by the viewport.
   occupied.push(area);
   continue;
  }
  if(occupied.some(b=>b!==box&&overlaps(area,b))){
   pill.style.display=tail.style.display='none';
  }else occupied.push(area);
 }
}

export function eventChoices(rows,day,formatTime,open){
 const list=document.createElement('div');
 list.style.cssText='max-height:40vh;overflow:auto;width:205px;color:#101b2a;font:600 14px system-ui;';
 const heading=document.createElement('div');
 heading.textContent=rows.length+' events here';
 heading.style.padding='4px 6px 10px';
 list.appendChild(heading);
 for(const {pin,times} of rows){
  const button=document.createElement('button');
  button.type='button';
  button.style.cssText='display:block;width:100%;background:white;border:0;border-top:1px solid #d7e5ea;padding:10px 6px;min-height:44px;text-align:left;cursor:pointer;color:inherit;font:inherit;white-space:normal;';
  button.textContent=pin.icon+' '+pin.event.name+(ticketmasterOnDay(pin.event,day)?' 🎟️':'');
  const detail=document.createElement('div');
  detail.style.cssText='font-size:12px;color:#006574;margin-top:4px';
  detail.textContent=[pin.event.venueName,times.map(time=>formatTime(time)).join(' · ')].filter(Boolean).join(' · ');
  button.appendChild(detail);
  button.onclick=e=>{e.stopPropagation();open(pin.id);};
  list.appendChild(button);
 }
 return list;
}
