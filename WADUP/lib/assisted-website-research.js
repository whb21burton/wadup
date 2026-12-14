import {researchWebsite} from './website-research.js';

const proposalTypes=new Set(['event','series','closed_day','complex','offsite']);
const privateResult='private_review';
const normalize=value=>value.replace(/\s+/g,' ').trim();
const nonweekly=/\b(?:every other week|every other (?:sun|mon|tues|wednes|thurs|fri|satur)day|of (?:each|the|every) month|once a month|monthly)\b|\b(?:first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th)\s+(?:sun|mon|tues|wednes|thurs|fri|satur)day\b/i;

const ordinalValues={first:1,second:2,third:3,fourth:4,fifth:5,last:-1,'1st':1,'2nd':2,'3rd':3,'4th':4,'5th':5};
const ordinalTerms='first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th';
const dayTerms='Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday';
const monthlyRule=new RegExp(String.raw`\b((?:${ordinalTerms})(?:(?:\s*(?:,|&|and)\s*)(?:${ordinalTerms}))*)\s+(${dayTerms})\b`,'gi');
const alternatingRule=new RegExp(String.raw`\b(?:every other (${dayTerms})|every two weeks|every other week|alternating weeks|fortnightly)\b`,'i');
const weekdayKey=value=>String(value??'').slice(0,3).toLowerCase();

function supportedRecurrence(observation,context){
  const days=Array.isArray(observation.days)?observation.days.map(weekdayKey):[];
  if(observation.recurrence==='monthly'){
    const expected=Array.isArray(observation.monthOrdinals)?[...new Set(observation.monthOrdinals)].sort((a,b)=>a-b):[];
    return days.length===1&&expected.length>0&&[...context.matchAll(monthlyRule)].some(rule=>{
      const observed=[...new Set(rule[1].toLowerCase().match(new RegExp(ordinalTerms,'g')).map(key=>ordinalValues[key]))].sort((a,b)=>a-b);
      return weekdayKey(rule[2])===days[0]&&JSON.stringify(observed)===JSON.stringify(expected);
    });
  }
  const match=context.match(alternatingRule);
  const anchorDay=observation.anchorDate&&new Date(observation.anchorDate+'T00:00:00Z').getUTCDay();
  return Boolean(match&&days.length===1&&(!match[1]||weekdayKey(match[1])===days[0])&&
    (!observation.anchorDate||dayTerms.split('|')[anchorDay]?.slice(0,3).toLowerCase()===days[0]));
}

function slotTime(value){
  const text=String(value??'').trim().replace(/\./g,'').toLowerCase();
  const clock=text.match(/^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?$/i);
  if(!clock)return null;
  const hour=Number(clock[1]);
  if(clock[3]&&(hour<1||hour>12)||!clock[3]&&(hour>23||clock[2]===undefined))return null;
  return String(clock[3]?hour%12+(clock[3]==='pm'?12:0):hour).padStart(2,'0')+':'+(clock[2]??'00');
}

const compact=value=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const discountPattern=/\bhalf[\s‑–-]*price\b|\b(\d{1,3})\s*(?:%|percent\b)\s*off\b|\$\s*(\d{1,5}(?:\.\d{1,2})?)\s*off\b|\b(\d{1,6})\s*(?:¢|cents\b)\s*off\b/gi;

function supportedDiscount(discount,excerpt){
  if(!discount||typeof discount.appliesTo!=='string'||!compact(discount.appliesTo))return false;
  const {percent,cents}=discount;
  if((percent===undefined)===(cents===undefined))return false;
  if(percent!==undefined&&(!Number.isInteger(percent)||percent<=0||percent>100)||
     cents!==undefined&&(!Number.isInteger(cents)||cents<=0))return false;
  const offers=[...excerpt.matchAll(discountPattern)];
  return offers.some((match,index)=>{
    const observedPercent=match[1]?Number(match[1]):/^half/i.test(match[0])?50:null;
    const observedCents=match[2]?Math.round(Number(match[2])*100):match[3]?Number(match[3]):null;
    if(percent!==undefined ? percent!==observedPercent : cents!==observedCents)return false;
    const end=match.index+match[0].length;
    const next=offers[index+1]?.index??excerpt.length;
    const previousEnd=index?offers[index-1].index+offers[index-1][0].length:0;
    const label=compact(discount.appliesTo);
    const after=excerpt.slice(end,Math.min(next,end+72)).split(/[$;|\n]/,1)[0];
    if(compact(after).includes(label))return true;
    // A preceding label is accepted only when it directly introduces this deal.
    const before=excerpt.slice(Math.max(previousEnd,match.index-72),match.index).trimEnd();
    return compact(before).endsWith(label);
  });
}

const hoursDay=String.raw`(?:sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?)`;
const hoursList=String.raw`${hoursDay}(?:\s*(?:[-–—,/]|\b(?:to|through|thru|and)\b)\s*${hoursDay})*`;
const hoursClock=String.raw`(?:\d{1,2}(?::[0-5]\d)?\s*[ap]\.?m\.?|(?:[01]\d|2[0-3]):[0-5]\d)`;
const dayHours=new RegExp(String.raw`\b(${hoursList})\b[\s:|]*(?:from\s+)?(${hoursClock})\s*(?:[-–—]|\bto\b)\s*(${hoursClock})(?![\w:])`,'gi');
const weekKeys=['sun','mon','tue','wed','thu','fri','sat'];

function explicitHoursDays(label){
  const words=[...label.matchAll(new RegExp(String.raw`\b${hoursDay}\b`,'gi'))];
  const days=new Set();
  for(const [index,word] of words.entries()){
    const day=weekdayKey(word[0]);
    const previous=words[index-1];
    if(previous&&/^\s*(?:[-–—]|to|through|thru)\s*$/i.test(label.slice(previous.index+previous[0].length,word.index))){
      const end=weekKeys.indexOf(day);
      for(let cursor=weekKeys.indexOf(weekdayKey(previous[0]));cursor!==end;){
        cursor=(cursor+1)%7;
        days.add(weekKeys[cursor]);
      }
    }
    days.add(day);
  }
  return days;
}

function matchesExplicitHours(observation,excerpt){
  const pairs=[...excerpt.matchAll(dayHours)].map(([,label,open,close])=>({
    days:explicitHoursDays(label),open:slotTime(open),close:slotTime(close),
  })).filter(pair=>pair.open&&pair.close);
  if(!pairs.length)return true;
  const open=slotTime(observation.startTime),close=slotTime(observation.endTime);
  return Array.isArray(observation.days)&&observation.days.every(value=>{
    const stated=pairs.filter(pair=>pair.days.has(weekdayKey(value)));
    // Leave meal-labelled, seasonal and other unparsed formats on the existing
    // review path. Reject a claimed time that conflicts with this day's cited range.
    return !stated.length||stated.some(pair=>pair.open===open&&pair.close===close);
  });
}

const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const authoredDates=/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4})\b)?/gi;
const isoDate=/\b20\d{2}-\d{2}-\d{2}\b/;
function authoredDayMatches(day,excerpt){
  const [,month,date]=day.split('-').map(Number);
  return [...excerpt.matchAll(authoredDates)].filter(match=>
    months.indexOf(match[1].slice(0,3).toLowerCase())+1===month&&Number(match[2])===date);
}

function hasAuthoredDateConflict(day,excerpt){
  const year=Number(day.slice(0,4));
  const weekday=dayTerms.split('|')[new Date(day+'T00:00:00Z').getUTCDay()];
  return authoredDayMatches(day,excerpt).some(match=>{
    const preceding=excerpt.slice(Math.max(0,match.index-12),match.index);
    const statedDay=preceding.match(new RegExp('\\b('+dayTerms+')\\s*,?\\s*$','i'))?.[1];
    return Boolean(match[3]&&Number(match[3])!==year||statedDay&&weekdayKey(statedDay)!==weekdayKey(weekday));
  });
}

function supportsDate(day,excerpt,times,checkedOn){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day??'')||hasAuthoredDateConflict(day,excerpt))return false;
  if(times.some(time=>time.datetime?.slice(0,10)===day)||excerpt.includes(day))return true;
  return authoredDayMatches(day,excerpt).some(match=>(match[3]??checkedOn.slice(0,4))===day.slice(0,4));
}

function hasConflictingCardDate(observation,cited,document){
  const day=String(observation.start??'').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
  const title=compact(String(observation.title??''));
  const headings=cited.flatMap(block=>block.headings??[]);
  if(!title||!headings.some(heading=>compact(heading)===title))return false;
  const blocks=[...document.blocks.values()];
  const firstPosition=cited[0].position;
  const lastPosition=cited.at(-1).position;
  const card=blocks.slice(Math.max(0,firstPosition-20),lastPosition+1)
    .findLast(block=>/^h[1-6]$/.test(block.kind)&&compact(block.text)===title);
  const previous=card&&blocks[card.position-1];
  if(!previous||previous.kind!==card.kind)return false;
  // A standalone date heading can be part of this card. An adjacent event title is not.
  const heading=previous.text.replace(new RegExp('^(?:'+dayTerms+')\s*,?\s*','i'),'').trim();
  return [...heading.matchAll(authoredDates)].some(match=>match[0]===heading)&&
    hasAuthoredDateConflict(day,previous.text);
}

function supportsClock(expected,day,excerpt,times){
  if(!expected)return false;
  if(times.some(time=>time.datetime?.slice(0,10)===day&&time.datetime.slice(11,16)===expected&&
    !/\bdoors?\b/i.test(time.text??'')))return true;
  const clocks=[...excerpt.matchAll(/\b(?:[01]\d|2[0-3]):[0-5]\d\b(?!\s*[ap]\.?m)|\b\d{1,2}(?::[0-5]\d)?\s*[ap]\.?m\.?/gi)];
  const shown=clocks.some(match=>{
    const preceding=excerpt.slice(Math.max(0,match.index-22),match.index);
    return slotTime(match[0])===expected&&!/\bdoors?(?:\s+open)?\s*(?:at\s*)?[:–-]?\s*$/i.test(preceding);
  });
  if(shown)return true;
  return [...excerpt.matchAll(/\b(\d{1,2}(?::[0-5]\d)?)\s*(?:[-–—]|to)\s*(\d{1,2}(?::[0-5]\d)?)\s*([ap]\.?m\.?)/gi)]
    .some(match=>!/\bdoors?(?:\s+open)?\s*(?:at\s*)?[:–-]?\s*$/i.test(excerpt.slice(Math.max(0,match.index-22),match.index))&&
      slotTime(match[1]+match[3])===expected);
}

function supportedShowtime(observation,excerpt,cited,checkedOn){
  const day=String(observation.start??'').slice(0,10);
  const startTime=slotTime(observation.startTime??String(observation.start??'').match(/T(\d{2}:\d{2})/)?.[1]);
  const times=cited.flatMap(block=>Array.isArray(block.times)?block.times:[]);
  if(!supportsDate(day,excerpt,times,checkedOn)||!supportsClock(startTime,day,excerpt,times))return false;
  const state=String(observation.state??'').toLowerCase().match(/cancel+ed|postponed|rescheduled/)?.[0];
  if(state&&!new RegExp(state==='canceled'||state==='cancelled'?'\\bcancel+ed\\b':'\\b'+state+'\\b','i').test(excerpt))return false;
  // A donation may be recorded as a term, never as a mandatory admission price.
  if(observation.price&&/\b(?:suggested|optional|requested)\s+(?:\$\s*\d+(?:\.\d+)?\s+)?donation\b/i.test(excerpt))return false;
  if(!observation.end)return true;
  const match=String(observation.end).match(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/);
  return Boolean(match&&(match[1]===day||supportsDate(match[1],excerpt,times,checkedOn))&&supportsClock(match[2],match[1],excerpt,times));
}

// The operator supplies permitted visible text and separately generated proposals.
// A matching excerpt is a review aid, never evidence that the proposed facts are correct.
export function reviewAssistedWebsiteProposals({venue,documents,proposals,checkedOn,existing=[],verifyTicket}){
  const permitted=new Map(documents.filter(doc=>doc.access==='permitted'
    &&venue.sources?.some(source=>source.url===doc.url&&source.channel===doc.channel)
    &&(Array.isArray(doc.blocks)?doc.blocks.length<=400:true)
    &&(typeof doc.visibleText==='string'&&doc.visibleText.length<=100_000 || Array.isArray(doc.blocks)))
    .map(doc=>[doc.url,{...doc,visibleText:normalize(doc.visibleText??''),
      blocks:Array.isArray(doc.blocks)?new Map(doc.blocks.map((block,position)=>[block?.id,{...block,position}]).filter(([id,block])=>
        typeof id==='string'&&typeof block.text==='string'&&block.text.length<=1600)):null}]));
  const grouped=new Map(),citations=[],rejected=[];

  for(const [index,proposal] of proposals.slice(0,100).entries()){
    const doc=permitted.get(proposal?.url);
    const excerpt=typeof proposal?.excerpt==='string'?normalize(proposal.excerpt):'';
    let observation=proposal?.observation;
    const ids=proposal?.blockIds;
    const cited=doc?.blocks&&Array.isArray(ids)&&ids.length>0&&ids.length<=12&&new Set(ids).size===ids.length
      ?ids.map(id=>doc.blocks.get(id)):[];
    if(!doc){rejected.push({index,reason:'unverified_evidence_page'});continue;}
    if(doc.blocks&&(!cited.length||!cited.every((block,index)=>block&&(!index||block.position>cited[index-1]?.position)))){
      rejected.push({index,reason:'invalid_evidence_block_ids',blockCount:Array.isArray(ids)?ids.length:0});continue;
    }
    const evidenceText=doc.blocks?normalize(cited.map(block=>block.text).join(' ')):doc.visibleText;
    if(excerpt.length<15||excerpt.length>500||!evidenceText.includes(excerpt)){
      rejected.push({index,reason:'unverified_excerpt'});continue;
    }
    if(!proposalTypes.has(observation?.type)){
      rejected.push({index,reason:'unsupported_observation'});continue;
    }
    if(observation.type==='series'&&observation.kind==='business_hours'&&!matchesExplicitHours(observation,evidenceText)){
      rejected.push({index,reason:'unsupported_business_hours'});continue;
    }
    if(observation.type==='closed_day'&&(isoDate.test(excerpt)||[...excerpt.matchAll(authoredDates)].length)){
      rejected.push({index,reason:'dated_closure_not_weekly'});continue;
    }
    const scheduleContext=[evidenceText,...cited.flatMap(block=>Array.isArray(block.headings)?block.headings:[])].join(' ');
    if(observation.type==='series'&&observation.recurrence==='weekly'&&nonweekly.test(scheduleContext)){
      rejected.push({index,reason:'nonweekly_evidence_for_weekly_series'});continue;
    }
    if(observation.type==='series'&&['monthly','alternating_week'].includes(observation.recurrence)&&
      (!supportedRecurrence(observation,scheduleContext)||observation.anchorDate&&!supportsDate(
        observation.anchorDate,evidenceText,cited.flatMap(block=>block.times??[]),''))){
      rejected.push({index,reason:'unsupported_recurrence_details'});continue;
    }
    if(observation.discounts!==undefined&&(!Array.isArray(observation.discounts)||
      observation.discounts.length>12||observation.discounts.some(discount=>!supportedDiscount(discount,excerpt)))){
      rejected.push({index,reason:'unsupported_discount'});continue;
    }
    if(Array.isArray(observation.offerPrices)&&observation.offerPrices.some(item=>{
      const amount=String(item?.amount??'');
      if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(amount)||typeof item?.item!=='string'||!item.item.trim())return true;
      const numeric=Number(amount);
      return !item.item.trim().split(/\s+/).every(word=>excerpt.toLowerCase().includes(word.toLowerCase()))||
        ![...excerpt.matchAll(/\$\s*(\d+(?:\.\d{1,2})?)(?!\d|\.\d)/g)].some(match=>Number(match[1])===numeric)&&
        ![...excerpt.matchAll(/\b(\d+)\s*(?:¢|cents\b)/gi)].some(match=>Number(match[1])/100===numeric);
    })){rejected.push({index,reason:'unsupported_offer_price'});continue;}
    if((observation.type==='offsite'||observation.type==='event'||observation.type==='series'&&observation.kind!=='business_hours')&&doc.blocks){
      const after=[...doc.blocks.values()][cited.at(-1)?.position+1];
      const headings=cited.at(-1)?.headings??[];
      const locationContinuation=after&&
        JSON.stringify(after.headings??[])===JSON.stringify(headings)&&/^(?:at|on)\s/i.test(after.text);
      const locationContext=[scheduleContext,locationContinuation?after.text:''].join(' ');
      const namedLocation=locationContext.match(/\b(?:at|on) (?:the )?([A-Z][\p{L}'’-]*(?: [A-Z][\p{L}'’-]*){0,4} (?:Square|Park|Plaza|Library|Stadium|Arena|Theatre|Theater|Museum|Books|Bookstore))\b/u)?.[1];
      if(namedLocation&&!normalize(venue.label??'').toLowerCase().includes(namedLocation.toLowerCase())){
        rejected.push({index,reason:observation.type==='offsite'?'offsite_event_excluded':'schedule_venue_attribution_unverified'});continue;
      }
    }
    if(observation.type==='offsite'){rejected.push({index,reason:'offsite_location_unverified'});continue;}
    const ticket=observation.ticket;
    if(ticket&&(typeof ticket!=='string'||!excerpt.includes(ticket)&&!cited.some(block=>Array.isArray(block?.links)&&block.links.some(link=>link?.url===ticket&&/\b(?:tickets?|admission)\b/i.test(link.text))))){
      rejected.push({index,reason:'unverified_ticket_link'});continue;
    }
    if(venue.upcomingOnly&&observation.type==='event'&&/^\d{4}-\d{2}-\d{2}/.test(observation.start??'')&&
      observation.start.slice(0,10)<checkedOn){rejected.push({index,reason:'expired_showtime'});continue;}
    if(doc.blocks&&observation.type==='event'&&(!supportedShowtime(observation,excerpt,cited,checkedOn)||
        hasConflictingCardDate(observation,cited,doc))){
      rejected.push({index,reason:'unverified_dated_showtime'});continue;
    }
    const ticketLinks=block=>(block.links??[]).filter(link=>/\b(?:tickets?|admission)\b/i.test(link.text));
    const ticketBlocks=ticket?cited.filter(block=>ticketLinks(block).length):[];
    if(observation.type==='event'&&new Set(ticketBlocks.flatMap(block=>ticketLinks(block).map(link=>link.url))).size>1){
      const expected=slotTime(observation.startTime??String(observation.start??'').match(/T(\d{2}:\d{2})/)?.[1]);
      const matchesTime=value=>[...value.matchAll(/\b\d{1,2}(?::[0-5]\d)?\s*[AP]\.?M\.?/gi)].some(match=>slotTime(match[0])===expected);
      const slot=ticketBlocks.some(block=>{
        const links=ticketLinks(block);
        const selected=links.find(link=>link.url===ticket);
        return selected&&expected&&(matchesTime(selected.text)||links.length===1&&
          (matchesTime(block.text)||block.times?.some(value=>value.datetime?.slice(11,16)===expected)));
      });
      if(!slot){rejected.push({index,reason:'ticket_showtime_attribution_unverified'});continue;}
    }
    if(ticket&&verifyTicket&&!verifyTicket(ticket,observation)){
      rejected.push({index,reason:'unapproved_ticket_destination'});
      if(!doc.blocks||observation.type!=='event')continue;
      // Ground the showtime independently. An unapproved link never follows it.
      const {ticket:_withheld,...withoutTicket}=observation;
      observation=withoutTicket;
    }
    if(!grouped.has(doc.url))grouped.set(doc.url,{url:doc.url,channel:doc.channel,access:'permitted',format:'notes',observations:[]});
    grouped.get(doc.url).observations.push(observation);
    citations.push({index,url:doc.url,excerpt,observation,...(doc.blocks?{blockIds:ids}:{})});
  }
  return {status:privateResult,citations,rejected,findings:researchWebsite({venue,checkedOn,existing,documents:[...grouped.values()]})};
}
