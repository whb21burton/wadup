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

export function layoutEventStacks(pins,map,day,open,formatTime){
 const close=map.getZoom()>=17;
 // Combine overlapping screen targets only for presentation, retaining every venue.
 const clusters=[];
 for(const rows of eventGroups(pins,day)){
  const pos=rows[0].pin.el.style;
  const x=parseFloat(pos.left), y=parseFloat(pos.top);
  const near=clusters.find(c=>Math.abs(c.x-x)<(close?190:58)&&Math.abs(c.y-y)<(close?119:38));
  if(near)near.items.push(...rows);
  else clusters.push({x,y,items:rows});
 }
 for(const {items:group} of clusters){
  const first=group[0].pin;
  for(const {pin} of group){
   const root=pin.el;
   root.style.translate='none';
   root.style.display=pin===first?'':'none';
   root.firstElementChild.style.display=group.length===1&&close?'flex':'none';
   if(pin!==first||group.length===1&&close)root.querySelector('.event-stack')?.remove();
  }
  if(group.length===1&&close)continue;
  const el=first.el;
  const signature=JSON.stringify([day,close,group.map(({pin,times})=>[pin.id,pin.event.name,times])]);
  const prior=el.querySelector('.event-stack');
  if(prior?.dataset.signature===signature)continue;
  prior?.remove();
  const stack=document.createElement('div');
  stack.className='event-stack';
  stack.dataset.signature=signature;
  stack.style.cssText='pointer-events:auto;background:white;color:#101b2a;border:1.5px solid #4cdee9;border-radius:16px;box-shadow:0 3px 10px #001d3130;overflow:hidden;font:600 13px system-ui;box-sizing:border-box;';
  const mixed=group.some(r=>r.pin.event.venueName!==first.event.venueName);
  const venue=mixed?'Nearby':first.event.venueName||'Events';
  const button=(label,fn)=>{
   const b=document.createElement('button');
   b.type='button';
   b.style.cssText='display:block;background:white;color:inherit;width:100%;border:0;cursor:pointer;font:inherit;min-height:44px;padding:6px 10px;white-space:normal;text-align:left;';
   b.setAttribute('aria-label',label);
   b.onclick=e=>{e.stopPropagation();fn();};
   return b;
  };
  stack.onclick=e=>e.stopPropagation();
  stack.addEventListener('pointerover',e=>e.stopPropagation());
  if(!close){
   const b=button(venue+' · '+group.length+' events',()=>{
    map.setCenter({lat:first.lat,lng:first.lng});
    map.setZoom(17);
   });
   b.textContent='🎟️ '+group.length;
   b.style.whiteSpace='nowrap';
   b.style.minHeight='34px';
   stack.append(b);
  }else{
   stack.style.width='min(220px,65vw)';
   const head=document.createElement('div');
   head.style.cssText='background:#092432;color:white;padding:7px 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
   head.textContent=venue+' · '+group.length+' events';
   stack.append(head);
   const list=document.createElement('div');
   list.style.cssText='max-height:min(32vh,220px);overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;';
   for(const {pin,times} of group){
    const time=times.map(formatTime).join(' · ')||'Time TBD';
    const row=button(pin.event.name+' '+time,()=>open(pin.id));
    row.style.borderTop='1px solid #d7e5ea';
    const title=document.createElement('div');
    title.style.cssText='white-space:nowrap;text-overflow:ellipsis;overflow:hidden;';
    title.textContent=pin.event.name;
    const sub=document.createElement('div');
    sub.style.cssText='font-size:11px;color:#006574;margin-top:1px;';
    sub.textContent=(mixed?pin.event.venueName+' · ':'')+time;
    row.append(title,sub);list.append(row);
   }
   stack.append(list);
  }
  el.append(stack);
  window.google.maps.OverlayView.preventMapHitsAndGesturesFrom?.(stack);
 }
}
