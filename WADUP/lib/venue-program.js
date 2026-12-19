import {businessVenueClock} from './business-dashboard.js';

// A shared map point isn't evidence that two theaters share a ticket desk.
export function stageKey(event){
  if(event.venueId)return JSON.stringify(['id',event.venueId]);
  const name=event.venueName?.trim().toLowerCase().replace(/\s+/g,' ');
  if(!name)return JSON.stringify(['show',event.id]);
  const street=event.address?.toLowerCase().replace(/[.,]/g,'').replace(/\bstreet\b/g,'st')
    .replace(/\bwest\b/g,'w').replace(/\b(\d+)(st|nd|rd|th)\b/g,'$1').replace(/\bavenue\b/g,'ave').replace(/\s+/g,' ').trim();
  return JSON.stringify([name,event.city,event.state,street&&event.city?street:[event.lat,event.lng]]);
}

export function scheduled(show,day){
  return show.dateStr===day && !show.canceled && !show.cancelled &&
    !/^cancell?ed$/i.test(show.status||'');
}

const minutes=t=>/^\d\d:\d\d/.test(t||'')?Number(t.slice(0,2))*60+Number(t.slice(3,5)):null;

// Venue-local wall time. Never turn a missing end into a live duration.
export function nextPerformance(shows,day,local){
  const now=!local||day>local.date ? -1 : day===local.date ? minutes(local.time) :
    (Date.parse(local.date)-Date.parse(day))/60000+minutes(local.time);
  let next,live,unknown,untimed;
  for(const show of shows){
    if(!scheduled(show,day))continue;
    const start=minutes(show.timeStr);
    let end=minutes(show.program?.end||show.endStr);
    if(start==null){untimed??=show;continue;}
    if(start>now){
      if(!next||start<minutes(next.timeStr))next=show;
    }else if(end!=null){
      if(end<start)end+=1440;
      if(end>now&&(!live||start>minutes(live.timeStr)))live=show;
    }else if(!unknown||start>minutes(unknown.timeStr))unknown=show;
  }
  return next||live||unknown||untimed;
}

// Only the next eligible performance competes for a rank. Keep the entire
// day's schedule for the popup, including earlier starts and repeat shows.
export function venuePrograms(events,day,eligible,visible,now=new Date()){
  const groups=new Map();
  for(const event of events){
    const key=stageKey(event);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(event);
  }
  const results=[];
  for(const bill of groups.values()){
    const choices=bill.filter(eligible);
    if(!choices.length)continue;
    const shows=choices.flatMap(e=>e.showings||[e]).filter(s=>visible(s,day));
    if(!shows.length)continue;
    const lead=nextPerformance(shows,day,venueClock(choices[0],now));
    if(!lead)continue;
    const event=choices.find(e=>e===lead||e.showings?.includes(lead));
    results.push({event,lead,bill});
  }
  return results;
}

// Drawing and ranking can ask for the same local clock many times per frame.
const clocks=new WeakMap();
export function venueClock(event,now=new Date()){
  const minute=Math.floor(now.getTime()/60000);
  let value=clocks.get(event);
  if(!value || value.minute!==minute || value.lat!==event.lat || value.lng!==event.lng){
    value={minute,lat:event.lat,lng:event.lng,local:businessVenueClock(event,now)};
    clocks.set(event,value);
  }
  return value.local;
}
