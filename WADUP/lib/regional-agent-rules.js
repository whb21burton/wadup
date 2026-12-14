import {CATEGORY_CHIPS,CATEGORY_LABELS,EMOJI_OPTIONS} from './data.js';
import {researchWebsite} from './website-research.js';
import {discoveryExcluded} from './experience-categories.js';

const canonical=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const siteUrl=value=>{
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url.href:null;}
  catch{return null;}
};
const planned=(result,reason,payload={})=>({result,reason,publicWrite:false,...payload});

export function chainEligibility({independent=false,kind,worldwideLocations,decision,override}={}){
  if(override==='allow'||override==='exclude')return override;
  if(decision==='allow'||decision==='exclude')return decision;
  if(independent)return 'allow';
  if(kind==='major_fast_food')return 'exclude';
  if(kind==='regional_sit_down'&&Number.isInteger(worldwideLocations)&&worldwideLocations>0&&worldwideLocations<=50)return 'allow';
  return 'review';
}

export function pointInTerritory(coords,bounds){
  return Number.isFinite(coords?.lat)&&Number.isFinite(coords?.lng)&&Boolean(bounds)&&
    coords.lat>=bounds.south&&coords.lat<bounds.north&&coords.lng>=bounds.west&&coords.lng<bounds.east;
}

const categories=new Set(Object.keys(CATEGORY_LABELS).filter(category=>category!=='outdoors'));
const labelsByCategory = Object.fromEntries(CATEGORY_CHIPS.map(chip=>[
  chip.id==='bars'?'nightlife':chip.id,new Set((chip.subcategories??[]).map(sub=>typeof sub==='string'?sub:sub.id??sub.label)),
]));

export function rehearseRegionalRole(role,input){
  if(role==='website_research')return planned('review','source_evidence',researchWebsite(input));
  if(role==='venue_discovery'){
    const {venue,bounds,existing=[]}=input;
    if(!input.permissionVerified||!siteUrl(venue?.sourceUrl)||!pointInTerritory(venue,bounds)||venue.closed){
      return planned('held','source_territory_or_closure');
    }
    if(existing.some(row=>(venue.sourceId&&venue.sourceId===row.sourceId)||
      (canonical(venue.address)&&canonical(venue.address)===canonical(row.address)&&canonical(venue.name)===canonical(row.name)))){
      return planned('held','existing_venue');
    }
    if(discoveryExcluded(venue))return planned('held','excluded_activity_type');
    const eligibility=chainEligibility(venue.chain);
    return planned(eligibility==='allow'?'review':'held','chain_'+eligibility,{venue});
  }
  if(role==='categorization'){
    if(input.ownerCategory||input.adminCategory)return planned('held','owner_category',{
      category:input.adminCategory||input.ownerCategory,emoji:input.adminEmoji||null,
    });
    const {category,subcategory,emoji}=input;
    if(discoveryExcluded({name:input.name,category,subcategory,type:input.type}))return planned('held','excluded_activity_type');
    if(category==='must-see'&&!subcategory){
      const sourceUrl=siteUrl(input.sourceUrl);
      const reason=String(input.reason??'').trim().slice(0,500);
      return planned('held','must_see_admin_review',{category,subcategory:null,sourceUrl:input.permissionVerified?sourceUrl:null,reviewReason:reason||null});
    }
    if(!categories.has(category)||(subcategory&&!labelsByCategory[category]?.has(subcategory))||(emoji&&!EMOJI_OPTIONS.includes(emoji))){
      return planned('held','category_approval_required',{category,subcategory});
    }
    const secondary=input.secondary??[];
    if(!Array.isArray(secondary)||secondary.length>4||secondary.some(item=>!item||!categories.has(item.category)||
        item.category==='must-see'||item.subcategory&&!labelsByCategory[item.category]?.has(item.subcategory)||
        discoveryExcluded({subcategory:item.subcategory}))){
      return planned('held','category_approval_required',{category,subcategory});
    }
    const sourceUrl=siteUrl(input.sourceUrl);
    const evidence=typeof input.evidenceSummary==='string'?input.evidenceSummary.trim().slice(0,400):'';
    if(input.uncertain||!input.permissionVerified||!sourceUrl||!evidence||
       ([subcategory,...secondary.map(item=>item.subcategory)].includes('Southern')&&
        !/\b(?:southern (?:cuisine|cooking|food|menu|restaurant)|meat[- ]and[- ]three|soul food)\b/i.test(evidence))){
      return planned('held','classification_evidence_required',{category,subcategory:subcategory??null});
    }
    return planned('review','approved_taxonomy',{category,subcategory:subcategory??null,
      secondary,emoji:input.adminEmoji||emoji||null,sourceUrl,evidence});
  }
  if(role==='schedule_and_deals'){
    if(input.conflict||!input.permissionVerified)return planned('held','verify_source_conflict');
    if(input.ownerWithdrawn)return planned('held','owner_withdrawal');
    if(!['happy_hour','special','event','activity'].includes(input.kind))return planned('held','unsupported_schedule');
    const eligible=input.kind==='happy_hour'||input.kind==='special';
    const discountKnown=Number.isFinite(input.discountPercent)&&input.discountPercent>=50&&input.discountPercent<=100;
    const pendingHotDeal=eligible&&(discountKnown||input.exceptionRequested===true);
    return planned('review','pending_schedule_review',{pendingHotDeal,marker:null});
  }
  if(role==='maintenance'){
    const {change,verifiedOpen,permissionVerified,sourceUrl}=input;
    if(!permissionVerified||!siteUrl(sourceUrl)||!['opening','closure','temporary_closure','relocation','name_change','opening_cancelled','availability_check'].includes(change)){
      return planned('held','source_or_change_unverified');
    }
    return planned('review',change,{keepHidden:change==='opening_cancelled'||change==='opening'&&!verifiedOpen,retainHistory:true});
  }
  if(role==='local_events'){
    const existing=new Set(input.existing??[]);
    const discoveries=[];
    let duplicates=0, held=0;
    for(const event of (input.events??[]).slice(0,100)){
      if(!event.public||!event.permissionVerified||!siteUrl(event.sourceUrl)||!event.venue||
        !/^\d{4}-\d{2}-\d{2}$/.test(event.date??'')||!/^([01]\d|2[0-3]):[0-5]\d$/.test(event.start??'')){
        held++;continue;
      }
      const key=[canonical(event.venue),canonical(event.title),event.date,event.start].join('|');
      if(!canonical(event.title)){held++;continue;}
      if(existing.has(key)){duplicates++;continue;}
      existing.add(key);discoveries.push({...event,key,route:'categorization'});
    }
    return planned('review','community_event_evidence',{discoveries,duplicates,held});
  }
  throw Error('Unknown regional agent');
}

export function selectManagerAssignments(assignments,{now,capacity,paidAllowed=false}){
  if(!Number.isFinite(now)||!Number.isInteger(capacity)||capacity<1||capacity>12)throw Error('Invalid manager limits');
  const selected=new Map();
  for(const task of [...assignments].sort((a,b)=>a.due-b.due||a.id.localeCompare(b.id))){
    if(selected.size===capacity)break;
    if(task.paused||task.running||task.due>now||task.attempts>=3||task.metered&&(!paidAllowed||!task.budgetVerified))continue;
    selected.set(task.id,task);
  }
  return [...selected.values()];
}
