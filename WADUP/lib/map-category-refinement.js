import {ordinaryMapEmoji} from './event-icons.js';

export const COFFEE_SUBCATEGORY = 'Coffee & Cafés';
export const MAP_RANK_LIMIT = 5;

// Only the active category owns filters. A direct tap on another category's
// schedule or subcategory starts with that choice and discards the old ones.
export function categorySelection(current, category, changes = {}) {
  const previous = current?.category === category ? current : null;
  return {
    category,
    subcategories: changes.subcategories ?? previous?.subcategories ?? [],
    schedule: changes.schedule ?? previous?.schedule ?? {},
  };
}

// Category and subcategory eligibility is checked before schedule matching.
export function filterCategorySchedule(venues, {music, happyHour}, getMusic, hasHappyHour) {
  if (!music && !happyHour) return venues;
  const matches = [];
  for (const venue of venues) {
    const show = music && getMusic(venue);
    if (show) matches.push({...venue, _music:show});
    else if (happyHour && hasHappyHour(venue)) matches.push(venue);
  }
  return matches;
}

export function isMapRanked(rank) {
  return Number.isInteger(rank) && rank >= 1 && rank <= MAP_RANK_LIMIT;
}

const barIcons = {
  'speakeasy':'🥃','dance club':'🪩','nightclub':'🪩','night club':'🪩','brewery':'🍺',
  'dive bar':'🍸','karaoke bar':'🎤','karaoke':'🎤','rooftop bar':'🌃','social bar':'🎮',
  'pool hall':'🎱','billiard hall':'🎱','billiards':'🎱',
};

export function seasonalSportsEmoji(localDate) {
  const month=Number(localDate?.slice(5,7));
  if(month>=9||month===1)return '🏈';
  if(month>=2&&month<=3)return '🏀';
  return month>=4&&month<=8?'⚾':'🏈';
}

export function nightlifeMapEmoji(venue, localDate, honorOverride=true) {
  const override=honorOverride&&ordinaryMapEmoji(venue.custom_emoji);
  if(override)return override;
  const tags=[venue.subcategory,...venue.subcategories||[]].map(value=>String(value||'').trim().toLowerCase());
  const first=tags.find(tag=>tag==='sports bar'||barIcons[tag]);
  return first==='sports bar'?seasonalSportsEmoji(localDate):barIcons[first]||'🍺';
}

const wallTime = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;
export function verifiedMusicStatus(events, date, local) {
  if(!local)return null;
  const today=local.date+'T'+local.time;
  const records=events.flatMap(row=>{
    if(row.verified_music!==true||row.event_type!=='live_music'||row.canceled)return [];
    const start=row.start_time?.replace(' ','T').slice(0,16);
    const end=row.end_time?.replace(' ','T').slice(0,16);
    if(!wallTime.test(start||''))return [];
    const knownEnd=wallTime.test(end||'')&&end>start;
    const live=knownEnd&&start<=today&&today<end;
    if(start.slice(0,10)!==date&&!(live&&date===local.date))return [];
    const status=live?'live':start>today?(date===local.date?'later':'scheduled'):knownEnd?'ended':'unconfirmed';
    return [{status,title:row.title,start:start.slice(11),end:knownEnd?end.slice(11):null}];
  });
  const order={live:0,later:1,scheduled:2,unconfirmed:3,ended:4};
  return records.sort((a,b)=>order[a.status]-order[b.status]||a.start.localeCompare(b.start))[0]||null;
}

export const MUSIC_STATUS_LABEL = {
  live:'Live Now',later:'Later Today',scheduled:'Scheduled',ended:'Earlier Today',unconfirmed:'End time unconfirmed',
};

// Reserve glyphs and required ranked names before placing optional labels.
export function crowdedVenueLabels(labels,glyphs) {
  const overlaps=(a,b)=>a.left<b.right+2&&a.right>b.left-2&&a.top<b.bottom+2&&a.bottom>b.top-2;
  const grid=new Map();
  const cellSize=48;
  function cells(rect) {
    const keys=[];
    for(let y=Math.floor((rect.top-2)/cellSize);y<=Math.floor((rect.bottom+2)/cellSize);y++)
      for(let x=Math.floor((rect.left-2)/cellSize);x<=Math.floor((rect.right+2)/cellSize);x++)keys.push(x+':'+y);
    return keys;
  }
  const occupy=(item,keys)=>{
    for(const key of keys){
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key).push(item);
    }
  };
  for(const glyph of glyphs)occupy(glyph,cells(glyph.box));
  for(const label of labels)if(label.required)occupy(label,cells(label.box));
  const hidden=new Set();
  for(const item of labels.filter(label=>!label.required).sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))){
    const keys=cells(item.box);
    if(keys.some(key=>grid.get(key)?.some(other=>other.id!==item.id&&overlaps(item.box,other.box)))){
      hidden.add(item.id);
    }else occupy(item,keys);
  }
  return hidden;
}
