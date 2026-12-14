import { COFFEE_SUBCATEGORY } from './map-category-refinement.js';

export const ACTIVITY_GROUPS = [
  {id:'indoor',label:'Indoor Activities',subcategories:[
    {id:'Bowling',label:'🎳 Bowling'},
    {id:'Games & Experiences',label:'🎮 Games & Experiences'},
    {id:'Arts & Crafts',label:'🎨 Arts & Crafts'},
    {id:'Museums',label:'🏛️ Museums'},
    {id:'Rock Climbing',label:'🧗 Rock Climbing'},
  ]},
  {id:'outdoor',label:'Outdoor Activities',subcategories:[
    {id:'Hiking',label:'🥾 Hiking'},
    {id:'Kayaking & Paddleboarding',label:'🚣 Kayaking & Paddleboarding'},
    {id:'Whitewater Rafting',label:'🌊 Whitewater Rafting'},
    {id:'Scenic Spots',label:'🌄 Scenic Spots'},
  ]},
];

export const ACTIVITY_SUBCATEGORIES = ACTIVITY_GROUPS.flatMap(group=>group.subcategories);
export const EXPERIENCE_SCOPES = [...ACTIVITY_SUBCATEGORIES.map(({id})=>id),'must-see',COFFEE_SUBCATEGORY];

export function discoveryExcluded({name,category,subcategory,type}={}) {
  const label=String(name??'').toLowerCase().replace(/[_-]+/g,' ');
  const kinds=[category,subcategory,type].map(value=>String(value??'').toLowerCase().replace(/[_-]+/g,' ').trim());
  const gameGolf=/\b(?:mini(?:ature)?\s+golf|top\s*golf|virtual golf|golf simulator)\b/.test([label,...kinds].join(' '));
  return kinds.some(kind=>/^(?:disc golf(?: course)?|dog park|neighbou?rhood park|community park|playground|park)$/i.test(kind)) ||
    /\bdisc golf\b/.test(label) ||
    !gameGolf&&(kinds.some(kind=>/^(?:golf|golf course|golf club)$/.test(kind))||/\b(?:golf course|golf club)\b/.test(label));
}

export function activityTypeFromSource(value) {
  const type=String(value??'').toLowerCase().replace(/[_-]+/g,' ').trim();
  if (/\bbowling\b/.test(type)) return 'Bowling';
  if (/\b(?:miniature golf|mini golf|top\s*golf|virtual golf|escape room|arcade|gaming venue|axe throwing|amusement center|amusement attraction|trampoline park|laser tag|billiards|pool hall|go kart|skating rink)\b/.test(type)) return 'Games & Experiences';
  if (/\b(?:arts and crafts|pottery|painting class|craft class|art studio)\b/.test(type)) return 'Arts & Crafts';
  if (/\bmuseum\b/.test(type)) return 'Museums';
  if (/\b(?:rock climbing|climbing gym)\b/.test(type)) return 'Rock Climbing';
  if (/\b(?:hiking|trailhead)\b/.test(type)) return 'Hiking';
  if (/\bwhitewater rafting\b/.test(type)) return 'Whitewater Rafting';
  if (/\b(?:kayak(?:ing)?|paddleboard(?:ing)?)\b/.test(type)) return 'Kayaking & Paddleboarding';
  if (/\b(?:waterfall|viewpoint|scenic overlook)\b/.test(type)) return 'Scenic Spots';
  return null;
}

export function experienceOptions(venue) {
  const categories=venue?.categories?.length?venue.categories:[venue?.category];
  const subcategories=venue?.subcategories?.length?venue.subcategories:[venue?.subcategory];
  return [
    ...(categories.includes('activities')?ACTIVITY_SUBCATEGORIES.filter(sub=>subcategories.includes(sub.id)):[]),
    ...(categories.includes('restaurant')&&subcategories.includes(COFFEE_SUBCATEGORY)?[{id:COFFEE_SUBCATEGORY,label:'☕ Coffee & Cafés'}]:[]),
    ...(categories.includes('must-see')?[{id:'must-see',label:'Must-See experience'}]:[]),
  ];
}

export function rankExperiences(venues,scope) {
  const sorted=[...venues].sort((a,b)=>{
    const aScore=Number(a.experienceScores?.[scope]?.score)||0;
    const bScore=Number(b.experienceScores?.[scope]?.score)||0;
    return bScore-aScore||a.name.localeCompare(b.name)||a.id.localeCompare(b.id);
  });
  let priorScore, rank=null;
  return sorted.map((venue,index)=>{
    const score=Number(venue.experienceScores?.[scope]?.score)||0;
    if (score>0 && score!==priorScore) rank=index+1;
    priorScore=score;
    return {...venue,_areaRank:score>0?rank:null};
  });
}
