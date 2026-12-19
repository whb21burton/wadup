import {setBadgeTime} from './activity-progress.js';
import {venueIndicator} from './event-icons.js';
import {EVENT_VENUES} from './event-venues.js';
import {businessVenueClock} from './business-dashboard.js';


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

// PAC NYC lists this production as stage theatre. The catalog only
// supplies Miscellaneous / Holiday. Keep this correction venue-specific.
export function isPerelmanCarol(event) {
  return event.venueName==='Perelman Performing Arts Center' && event.city==='New York' &&
    event.state==='NY' && event.name==='A Christmas Carol' && event.segment==='Miscellaneous' &&
    event.genre==='Holiday';
}

// Each production pin already contains all of its performance times.
// Repeated icons are intentional when two distinct productions share a genre.
export function productionIcon(pin) {
  if(isPerelmanCarol(pin.event))return '🎭';
  const {name,genre,subGenre}=pin.event;
  if(/\bopera\b/i.test([genre,subGenre].join(' ')) || /^opera$/i.test(name))return '🎼';
  if(pin.icon==='🎼')return '🎼';
  if(pin.icon==='😂'||pin.icon==='🎵')return pin.icon;
  if(pin.category==='Theater'||pin.icon==='🩰')return '🎭';
  return venueIndicator(pin.icon);
}

// A production with a matinee and an evening performance has one slot.
// Select the active performance first, then advance to the next start.
export function productionBadges(rows,day,local) {
  return rows.flatMap(row=>{
    const badge=venueBadge(row.pin.lead?[{pin:{...row.pin,event:row.pin.lead}}]:[row],day,local);
    return badge?[{...badge,icon:productionIcon(row.pin),name:row.pin.event.name}]:[];
  });
}

// Keep the schedule order stable. Each performance uses its own time range.
function timeShowIcon(node,badge,instant=Date.now()){
  node.dataset.timedIcon='';
  node.hidden=false;
  setBadgeTime(node,badge,instant);
}

const ticketClocks=new WeakMap();
export function timeTicketIcon(node,event,day,instant=Date.now()){
  if(!event){timeShowIcon(node,null,instant);return;}
  const minute=Math.floor(instant/60000);
  let clock=ticketClocks.get(event);
  if(clock?.minute!==minute){
    clock={minute,local:businessVenueClock(event,new Date(instant))};
    ticketClocks.set(event,clock);
  }
  const {local}=clock;
  const badge=venueBadge([{pin:{event}}],day,local);
  timeShowIcon(node,badge,instant);
  if(!badge && local)node.hidden=true;
}

const expirations=new WeakMap();
export function tickProductions(root,instant=Date.now()){
  let changed=false;
  for(const strip of root.querySelectorAll('.wu-production-icons')){
    if(instant>=expirations.get(strip)){
      expirations.delete(strip);
      changed=true;
    }
  }
  return changed;
}

export function paintVenue(pin,rows,day,glyph,pill,rank,instant=Date.now()) {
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
  const minute=Math.floor(instant/60000);
  if(pin.clockMinute!==minute){
    pin.localClock=businessVenueClock(pin.event,new Date(instant));
    pin.clockMinute=minute;
  }
  const badges=productionBadges(rows,day,pin.localClock);
  const target=pill.style.display==='none'?art:pill;
  let strip=pin.showStrip;
  if(!strip){
    strip=pin.showStrip=document.createElement('span');
    strip.className='wu-production-icons';
    strip.setAttribute('aria-hidden','true');
    strip.style.cssText='position:absolute;display:flex;gap:.15em;width:100%;height:1.1em;line-height:1.1;white-space:nowrap;cursor:pointer;opacity:1;filter:none;';
  }
  if(!badges.length){
    strip.remove();
    return;
  }
  strip.style.fontSize=rank?'15px':'12px';

  if(strip.parentNode!==target)target.appendChild(strip);
  const now=badges[0].now;
  let nextChange=Infinity;
  const moving=b=>b.start!=null && b.start<=now && b.end>now;
  // Untimed and upcoming icons keep their compact horizontal row. A live
  // show travels on a separate line so it cannot cover another performance.
  let lane=badges.some(b=>!moving(b))?1:0;
  badges.forEach((badge,i)=>{
    let node=strip.children[i];
    if(!node){
      node=document.createElement('span');
      node.style.cssText='font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;opacity:1;filter:none;';
      strip.appendChild(node);
    }
    if(node.textContent!==badge.icon)node.textContent=badge.icon;
    node.title=badge.name;
    timeShowIcon(node,badge,instant);
    node.dataset.moving=moving(badge)?'yes':'no';
    node.style.top=moving(badge)?(-1.1*lane++)+'em':'';
    if(badge.end>now)nextChange=Math.min(nextChange,badge.end);
  });
  while(strip.children.length>badges.length)strip.lastElementChild.remove();
  if(Number.isFinite(nextChange))expirations.set(strip,minute*60000+nextChange-now);
  else expirations.delete(strip);
  pin.el.setAttribute('aria-label',[pin.event.venueName,...badges.map(b=>b.name)].join(', '));
}
