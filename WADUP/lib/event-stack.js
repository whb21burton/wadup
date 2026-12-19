import {stageKey} from './venue-program.js';
import {performanceVenue,paintVenue,timeTicketIcon} from './performance-venue.js';
import {rankLayer} from './map-rank-labels.js';
import {ticketDestination} from './ticket-quality.js';

export function ticketmasterOnDay(event,day) {
 return (event.showings||[event]).some(show=>{
  if(show.dateStr && show.dateStr!==day)return false;
  const url=ticketDestination(show.url)||ticketDestination(show.officialUrl);
  return url && /^(www\.)?ticketmaster\.(com|ca)$/.test(new URL(url).hostname);
 });
}

function ticketCorner(root,pill,glyph,compact,enabled) {
 let badge=root.querySelector('.wu-ticket-corner');
 if(!enabled){badge?.remove();return;}
 const target=pill.style.display!=='none'?pill:compact?glyph.firstElementChild:root;
 if(!badge){
  badge=document.createElement('span');
  badge.className='wu-ticket-corner';
  badge.setAttribute('role','img');
  badge.setAttribute('aria-label','Ticketmaster');
  badge.textContent='🎟️';
 }
 if(target!==pill)target.style.position='relative';
 if(badge.parentNode!==target)target.appendChild(badge);
 return badge;
}

// Group at the venue identity, never by distance between different venues.
export function eventGroups(pins,day) {
 const groups=new Map();
 for(const pin of pins) {
  const e=pin.event;
  const key=stageKey(e.venueName||e.venueId?e:{id:pin.id});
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

// OverlayView writes projected CSS pixels on the outer wrapper. Never read
// translated child bounds here or successive layouts will accumulate drift.
function point(pin){
 return {x:parseFloat(pin.el?.style.left),y:parseFloat(pin.el?.style.top)};
}

function street(pin){
 return pin.event.address?.toLowerCase().replace(/[.,]/g,'').trim()
  .replace(/\s+/g,' ').replace(/\bstreet\b/g,'st').replace(/\bavenue\b/g,'ave');
}

export function eventPlacements(pins,day,zoom) {
 const columns=new Map(),bands=new Map();
 for(const group of eventGroups(pins,day)){
  const pin=group[0].pin;
  const {lat,lng}=pin;
  const valid=Number.isFinite(lat)&&Number.isFinite(lng);
  const key=valid?JSON.stringify([lat,lng]):group;
  const address=street(pin);
  const pos=point(pin);
  const standalone=!performanceVenue(pin.event);
  // Only compare to the original anchor. A chain of nearby venues must
  // never pull a whole neighborhood into a column.
  const band=Math.floor(lat*2000); // 55 m latitude bands
  let column=columns.get(key);
  if(!column&&valid){
   for(let i=band-1;i<=band+1&&!column;i++){
    const match=bands.get(i)?.find(a=>{
     if(Math.abs(lat-a.lat)>.0005)return false;
     const meters=Math.hypot(lat-a.lat,(lng-a.lng)*Math.cos(lat*Math.PI/180))*111320;
     if(address&&address===a.address&&meters<50)return true;
     if(!standalone||!a.standalone||meters>12||!Number.isFinite(zoom))return false;
     // Two different doors can project onto the same icon. Only share
     // their presentation while the nearby rows would collide.
     return Math.abs(pos.x-a.x)<220 && Math.abs(pos.y-a.y)<64;
    });
    column=match?.column;
   }
  }
  if(!column){
   column=[];
   if(valid){
    if(!bands.has(band))bands.set(band,[]);
    bands.get(band).push({lat,lng,address,...pos,standalone,column});
   }
  }
  columns.set(key,column);
  column.push(...group);
 }
 return [...new Set(columns.values())].flatMap(group=>group.sort((a,b)=>
  (a.times[0]||'99').localeCompare(b.times[0]||'99')||String(a.pin.id).localeCompare(String(b.pin.id))
 ).map(({pin},index)=>({
  pin, group, index, stacked:group.length>1, labelY:(index-(group.length-1)/2)*36
 })));
}

function overlaps(a,b) {
 return a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
}

// The compact glyph opens the full chronological chooser. Each ranked name
// beside it opens its own show even if that show is not the first at the venue.
function ticketLabels(pin,pill,rankings,styleFor) {
 const rows=pin.compactEvents||[{pin}];
 const labels=rankings ? rows.map(row=>({id:row.pin.id,winner:rankings.get(row.pin.id)}))
   .filter(row=>row.winner).sort((a,b)=>a.winner.rank-b.winner.rank) : [];
 const venue=performanceVenue(pin.event);
 if(venue)labels.splice(1);
 const rank=labels[0]?.winner.rank;
 const el=pin.el;
 pin.happeningRank=rank;
 const signature=JSON.stringify([!!rankings,!!pin.compactEvents,...labels.map(({id,winner})=>[id,winner.rank,winner.name])]);
 if(pin.rankSignature===signature)return rank;
 pin.rankSignature=signature;
 el.style.setProperty('--wu-map-emoji','calc('+mapEmojiSize(!!rank)+'px * var(--wu-density,1))');
 if(rank)el.style.setProperty('--wu-map-scale','1');else el.style.removeProperty('--wu-map-scale');
 el.dataset.rankZ=rank?String(rankLayer(rank)):'';
 if(!el.classList.contains('wu-pin-selected'))el.style.zIndex=el.dataset.rankZ;
 if(!pin.standardLabel)pin.standardLabel=pill.firstElementChild;
 if(!labels.length){
  if(pill.firstElementChild!==pin.standardLabel)pill.replaceChildren(pin.standardLabel);
  pill.style.cssText='';
  return;
 }
 pill.replaceChildren();
 pill.style.cssText='padding:0;border:0;box-shadow:none;background:transparent;gap:3px;max-width:min(175px,47vw)';
 for(const {id,winner} of labels){
   const row=document.createElement(pin.compactEvents&&!venue?'button':'span');
   const style=styleFor(winner.rank);
   row.style.cssText='display:block;pointer-events:auto;cursor:pointer;padding:5px 9px;box-sizing:border-box;border:1px solid #d2e1e5;border-radius:15px;max-width:100%;font:700 11px/1.2 "Exo 2",system-ui;white-space:normal;overflow-wrap:anywhere;text-align:center;';
   Object.assign(row.style,{background:style.bg,color:style.color,boxShadow:style.shadow});
   // A shared stage can be anchored by a different show than the winner.
   row.textContent=style.prefix+' '+winner.name;
   if(pin.compactEvents&&!venue){
     row.type='button';
     row.onclick=e=>{e.stopPropagation();pin.openRanked(id);};
   }
   pill.appendChild(row);
 }
 return rank;
}

// Group shows by stage first. A shared map point is a layout constraint
// only: each room keeps its own popup, show list, rank and ticket links.
export function venuePlacements(pins,day,zoom) {
 const stages=new Map(),visible=[];
 for(const group of eventGroups(pins,day)){
  const lead=group[0].pin;
  if(!performanceVenue(lead.event)){
   visible.push(...group.map(row=>row.pin));
   continue;
  }
  for(const {pin} of group.slice(1)){
   pin.el.style.display='none';
   pin.compactEvents=null;
  }
  stages.set(lead,group);
  visible.push(lead);
 }
 return eventPlacements(visible,day,zoom).map(item=>{
  const {pin,group}=item;
  if(!group.some(row=>stages.has(row.pin)) && new Set(group.map(row=>stageKey(row.pin.event))).size===1)return item;
  return {pin,group:stages.get(pin)||group.filter(row=>row.pin===pin),
    fixed:stages.has(pin),index:0,stacked:false,column:group.length>1?group:null};
 });
}

// Include the title, ticket corner and show icons in the vertical allowance.
// Translate the artwork and its click target together, never the map coordinates.
function staggerStages(items){
 const columns=new Map();
 for(const item of items){
  if(!item.column)continue;
  if(!columns.has(item.column))columns.set(item.column,[]);
  const height=item.pill.style.display==='none'?0:item.pill.offsetHeight||32;
  columns.get(item.column).push({...item,height:height+64});
 }
 for(const column of columns.values()){
  const total=column.reduce((sum,row)=>sum+row.height,0);
  let y=-(total+column[0].height)/2;
  for(const row of column){
   y+=row.height;
   row.root.style.translate='0px '+y+'px';
  }
 }
}

// Place ranked labels first. Never use a translated child as the next
// layout's origin. Offset each complete visual and its clickable content.
export function placeStages(items){
 const occupied=[];
 const ordered=items.filter(i=>!i.stacked).sort((a,b)=>
   (a.pin.happeningRank??Infinity)-(b.pin.happeningRank??Infinity)||
   String(a.pin.id).localeCompare(String(b.pin.id)));
 for(const {pin,pill,root,glyph} of ordered){
   const {x,y}=point(pin);
   const named=pill.style.display!=='none';
   const half=Math.max(20,named?(pill.offsetWidth||120)/2:0,(glyph.offsetWidth||0)/2)+5;
   const top=y-25-(named?(pill.offsetHeight||32)+12:0);
   const bottom=y+22;
   const near=occupied.filter(b=>b.left<x+half && b.right>x-half);
   let dy=0;
   if(near.some(b=>b.top<bottom && b.bottom>top)){
     const offsets=near.flatMap(b=>[b.top-bottom-4,b.bottom-top+4]).sort((a,b)=>Math.abs(a)-Math.abs(b));
     dy=offsets.find(d=>near.every(b=>bottom+d<=b.top||top+d>=b.bottom))??0;
   }
   root.style.translate=dy?'0px '+dy+'px':'none';
   occupied.push({left:x-half,right:x+half,top:top+dy,bottom:bottom+dy});
 }
}

export function layoutEventPins(pins,map,day,venues,rankings=null,styleFor) {
 if(!pins.length)return;
 const zoom=map.getZoom(),neighborhood=zoom>=15;
 const items=venuePlacements(pins,day,zoom).map(({pin,group,index,labelY,stacked,fixed,column})=>{
  const {el,event}=pin;
  const compact=fixed?group.length>1:stacked&&!neighborhood;
  el.style.display=compact&&index!==0?'none':'';
  pin.compactEvents=compact&&index===0?group:null;
  const root=el.firstElementChild;
  const pill=root.querySelector('.wu-pill'),tail=root.querySelector('.wu-tail');
  const glyph=root.querySelector('.wu-tm-attached-emoji');
  el.style.translate='none';
  if(fixed){
   root.querySelector('.wu-ticket-corner')?.remove();
  }else if(pin.compactEvents){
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
  const rank=rankings || pin.rankSignature ? ticketLabels(pin,pill,rankings,styleFor) : null;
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
  // Once a shared pin expands, each note needs its own title, even
  // when the venue has already used its one ranking slot.
  const expanded=stacked&&neighborhood;
  const visible=expanded || (rankings?!!rank:!stacked);
  pill.style.display=visible?'':'none';
  pill.classList?.toggle('wu-expanded-title',expanded&&!rank);
  // Leave 3px above the visible emoji, independent of its 40px hit area.
  pill.style.marginBottom=stacked?'':'calc(var(--wu-map-emoji, 24px) * .5 - 17px)';
  tail.style.display='none';
  // Scale the ticket with its bubble, leaving the parent hit target unchanged.
  if(fixed){
   paintVenue(pin,group,day,glyph,pill,rank);
   return {pin,pill,tail,glyph,stacked,root,column};
  }
  const ticket=ticketCorner(root,pill,glyph,pin.compactEvents,pin.compactEvents
   ?group.every(row=>ticketmasterOnDay(row.pin.event,day)):ticketmasterOnDay(event,day));
  // A collapsed group has no single show clock.
  if(ticket)timeTicketIcon(ticket,pin.compactEvents?null:pin.lead||event,day);
  return {pin,pill,tail,glyph,stacked,root,column,expanded:expanded?group:null};
 });
 // Keep ranked names distinct even before neighborhood zoom.
 if(!neighborhood && rankings)placeStages(items.filter(i=>i.pin.happeningRank && Number.isFinite(point(i.pin).x)));
 if(neighborhood){
  // For real overlays use projected pixels, including collisions across
  // nearby streets. The geographic marker and its popup anchor never move.
  if(items.every(item=>Number.isFinite(point(item.pin).x)))placeStages(items);
  else staggerStages(items);
  // Wrapped titles need additional room. Preserve the 44px baseline
  // spacing for single lines and keep the group centered at the pin.
  const blocks=new Map();
  for(const {pin,expanded,root,pill} of items){
   if(!expanded)continue;
   if(!blocks.has(expanded))blocks.set(expanded,[]);
   const anchor=point(expanded[0].pin),pos=point(pin);
   blocks.get(expanded).push({root,dx:anchor.x-pos.x||0,dy:anchor.y-pos.y||0,
    height:Math.max(44,(pill.offsetHeight||0)+(root.querySelector('.wu-ticket-corner')?22:8))});
  }
  for(const block of blocks.values()){
   let y=-block.reduce((sum,row)=>sum+row.height,0)/2;
   for(const {root,height,dx,dy} of block){
    root.style.translate=dx+'px '+(dy+y+height/2)+'px';
    y+=height;
   }
  }
 }
 if(rankings)return;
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
 for(const {pill,tail,box,label,stacked,root,glyph} of items){
  if(!label.width)continue;
  const area={left:label.left-5,right:label.right+8,top:label.top-8,bottom:label.bottom+3};
  if(stacked){
   // Keep stacked names on the right even when clipped by the viewport.
   occupied.push(area);
   continue;
  }
  if(occupied.some(b=>b!==box&&overlaps(area,b))){
   pill.style.display=tail.style.display='none';
   // Collision suppression happens after the initial name layout.
   const strip=root.querySelector('.wu-production-icons');
   if(strip)glyph.firstElementChild.appendChild(strip);
   if(root.querySelector('.wu-ticket-corner'))ticketCorner(root,pill,glyph,false,true);
  }else occupied.push(area);
 }
}

export function eventChoices(rows,day,formatTime,open){
 const list=document.createElement('div');
 list.style.cssText='max-height:40vh;overflow:auto;width:205px;color:#101b2a;font:600 14px system-ui;';
 const heading=document.createElement('div');
 heading.textContent=performanceVenue(rows[0]?.pin.event||{}) ? rows[0].pin.event.venueName : rows.length+' events here';
 heading.style.padding='4px 6px 10px';
 list.appendChild(heading);
 for(const {pin,times} of rows){
  const button=document.createElement('button');
  button.type='button';
  button.style.cssText='display:block;width:100%;background:white;border:0;border-top:1px solid #d7e5ea;padding:10px 6px;min-height:44px;text-align:left;cursor:pointer;color:inherit;font:inherit;white-space:normal;';
  button.textContent=pin.icon+' '+pin.event.name+(ticketmasterOnDay(pin.event,day)?' 🎟️':'');
  const detail=document.createElement('div');
  detail.style.cssText='font-size:12px;color:#006574;margin-top:4px';
  detail.textContent=[performanceVenue(pin.event)?pin.category:pin.event.venueName,times.map(time=>formatTime(time)).join(' · ')].filter(Boolean).join(' · ');
  button.appendChild(detail);
  button.onclick=e=>{e.stopPropagation();open(pin.id);};
  list.appendChild(button);
 }
 return list;
}
