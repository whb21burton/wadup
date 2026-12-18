import {EVENT_VENUES} from './event-venues.js';
import {businessVenueClock} from './business-dashboard.js';
import {clearBadgeTime,setBadgeTime} from './activity-progress.js';

const glyphs={music:'🎸',arena:'🏟️',arts:'🏛️',outdoor:'🎪',theater:'curtains'};

// Classify the building independently of tonight's act. Music is opt-in
// through the dedicated venue registry, never inferred from a concert.
export function performanceVenue(event) {
  const name=(event.venueName||'').trim();
  if(!name || /\b(?:movies?|cinemas?|cineplex|multiplex|imax|amc|regal cinemas|cinemark|alamo drafthouse|film center|drive.in)\b/i.test(name))return null;
  if(/\bamphi(?:theat(?:er|re)|teatro)\b|\boutdoor concert (?:venue|stage)\b/i.test(name))return 'outdoor';
  if(/\b(?:stadium|arena|madison square garden)\b/i.test(name) && !/\btheat(?:er|re)\b/i.test(name))return 'arena';
  if(/\b(?:performing arts (?:cent(?:er|re)|hall)|cent(?:er|re) for (?:the )?performing arts|kennedy center)\b/i.test(name))return 'arts';
  const type=event.venueType||EVENT_VENUES.find(v=>v.id===event.venueId)?.type;
  if(Object.hasOwn(glyphs,type))return type;
  if(/\b(?:theat(?:er|re)|playhouse|opera house)\b/i.test(name) && event.segment!=='Film')return 'theater';
  return null;
}

export function venueBadge(rows,day,local) {
  const stamp=(date,time)=>Date.parse(date+'T'+time?.slice(0,5)+'Z');
  const now=local?stamp(local.date,local.time):NaN;
  const options=[];
  for(const {pin} of rows)for(const show of pin.event.showings||[pin.event]){
    if(show.dateStr!==day || show.canceled || show.cancelled || /^(canceled|cancelled)$/i.test(show.status))continue;
    const start=stamp(day,show.timeStr);
    const finish=show.program?.end||show.endStr;
    let end=finish?stamp(day,finish):NaN;
    if(end<start)end+=86400000;
    if(end<=now || (!Number.isFinite(end)&&local?.date>day))continue;
    const live=start<=now;
    options.push({icon:pin.icon,start:Number.isFinite(start)?start:null,end:end>start?end:null,now,
      priority:live && end>now?0:live?1:Number.isFinite(start)?2:3});
  }
  return options.sort((a,b)=>a.priority-b.priority || (a.priority===1?b.start-a.start:a.start-b.start))[0];
}

// Each production pin already contains all of its performance times.
// Repeated icons are intentional when two distinct productions share a genre.
export function productionIcon(pin) {
  const {name,genre,subGenre}=pin.event;
  if(/\bopera\b/i.test([genre,subGenre].join(' ')) || /^opera$/i.test(name))return '🎼';
  if(pin.icon==='🎼')return '🎼';
  if(pin.icon==='😂'||pin.icon==='🎵')return pin.icon;
  if(pin.category==='Theater'||pin.icon==='🩰')return '🎭';
  return pin.icon;
}

export function paintVenue(pin,rows,day,glyph,pill,rank,eventsView=false) {
  const type=performanceVenue(pin.event);
  let art=glyph.firstElementChild;
  if(art?.dataset.venueType!==type){
    art=document.createElement('span');
    art.dataset.venueType=type;
    art.style.cssText='position:relative;display:inline-flex;line-height:1;align-items:center;';
    if(type==='theater'){
      const img=document.createElement('img');
      img.src='/live-theater.webp';
      img.alt='Live theater';
      img.style.cssText='width:1.33em;height:1em';
      art.appendChild(img);
    }else art.textContent=glyphs[type];
    glyph.replaceChildren(art);
  }
  const minute=Math.floor(Date.now()/60000);
  if(pin.clockMinute!==minute){
    pin.localClock=businessVenueClock(pin.event);
    pin.clockMinute=minute;
  }
  const badge=eventsView?null:venueBadge(rows,day,pin.localClock);
  const stripTarget=pill.style.display==='none'?art:pill;
  let strip=pin.showStrip;
  if(eventsView){
    if(!strip){
      strip=pin.showStrip=document.createElement('span');
      strip.className='wu-production-icons';
      strip.setAttribute('aria-hidden','true');
      strip.style.cssText='position:absolute;left:50%;bottom:calc(100% + 2px);transform:translateX(-50%);white-space:nowrap;line-height:1.15;cursor:pointer;filter:none;opacity:1;';
    }
    strip.style.fontSize=rank?'15px':'12px';
    const icons=rows.map(row=>productionIcon(row.pin)).join(' ');
    if(strip.textContent!==icons)strip.textContent=icons;
    if(strip.parentNode!==stripTarget)stripTarget.appendChild(strip);
  }else strip?.remove();
  const target=rank?pill.firstElementChild:art;
  for(const node of [art,pill.firstElementChild]){
    if(!node)continue;
    clearBadgeTime(node);
    delete node.dataset.activityPosition;
    delete node.dataset.activityGlyph;
    if(node!==target||!badge)continue;
    node.style.position='relative';
    node.dataset.activityPosition=node===art?'emoji-corner':'corner';
    node.dataset.activityGlyph=badge.icon;
    if(badge.start!=null)setBadgeTime(node,badge);
  }
  pin.el.setAttribute('aria-label',[pin.event.venueName,...rows.map(r=>r.pin.event.name)].join(', '));
}
