import {researchWebsite} from './website-research.js';
import {schedulePolicyDate} from './schedule-publication.js';

const weekdays=['sun','mon','tue','wed','thu','fri','sat'];
const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const conflicts=entries=>entries.some((slot,i)=>
  i>0&&(slot.closed||entries[i-1].closed||entries[i-1].end>slot.start));

// Input hours are explicit periods transcribed from an independently permitted,
// branch-matched capture. The result is a private plan, never a calendar write.
export function previewResearchedHours({venue,records,checkedOn}){
  const weekly=new Map(),exceptions=new Map(),holds=[];
  if(venue.protected||venue.hasVerifiedHours||!schedulePolicyDate(checkedOn)){
    return {status:'held',holds:[{reason:'protected_or_unverified_listing'}]};
  }
  for(const record of records){
    const source=venue.sources?.find(policy=>policy.url===record.sourceUrl);
    const date=record.date?schedulePolicyDate(record.date):null;
    const day=weekdays.includes(record.day)?record.day:null;
    const closed=record.closed===true;
    if(!source||source.reuse!=='verified_facts'||!source.branchVerified||
      !venue.timeZone||record.timeZone!==venue.timeZone){
      holds.push({reason:'unverified_source_or_time_zone',sourceUrl:record.sourceUrl});continue;
    }
    if((record.date?!date||record.day:!day)||typeof record.closed!=='boolean'||
      (closed?(record.start!=null||record.end!=null):(!clock.test(record.start)||!clock.test(record.end)||record.start>=record.end))){
      holds.push({reason:'ambiguous_date_or_period',sourceUrl:record.sourceUrl});continue;
    }
    const key=date??day;
    const slots=date?exceptions:weekly;
    if(!slots.has(key))slots.set(key,[]);
    const periods=slots.get(key);
    if(!periods.some(old=>old.closed===closed&&old.start===(record.start??null)&&old.end===(record.end??null))){
      periods.push({closed,start:record.start??null,end:record.end??null,sourceUrl:record.sourceUrl});
    }
  }
  for(const [key,periods] of [...weekly,...exceptions]){
    periods.sort((a,b)=>(a.start??'').localeCompare(b.start??''));
    if(conflicts(periods))holds.push({reason:'conflicting_periods',key});
  }
  if(holds.length||(!weekly.size&&!exceptions.size)){
    return {status:'held',holds:holds.length?holds:[{reason:'no_verified_periods'}]};
  }
  return {status:'private_preview',timeZone:venue.timeZone,checkedOn,
    weekly:Object.fromEntries(weekly),exceptions:Object.fromEntries(exceptions),
    unknownWeekdays:weekdays.filter(day=>!weekly.has(day)),
  };
}

export function previewResearchedSchedule({venue,documents,checkedOn,existing=[]}){
  if(venue.protected)return {status:'held',holds:[{reason:'protected_listing'}],series:[],events:[]};
  const sources=(venue.sources??[]).filter(policy=>policy.reuse==='verified_facts'&&policy.branchVerified);
  const result=researchWebsite({venue:{...venue,sources},documents,checkedOn,existing});
  const ordinary=result.series.filter(item=>['trivia','karaoke','live_music','activity'].includes(item.kind)
    &&item.discounts.length===0 && !item.price);
  const holds=[...result.holds,...result.series.filter(item=>!ordinary.includes(item)).map(item=>({
    title:item.title,reason:'requires_schedule_or_deal_review',evidence:item.evidence,
  }))];
  return {status:'private_preview',series:ordinary,events:result.events,
    holds,cancellations:result.cancellations,duplicates:result.suppressedDuplicates,coverage:result.coverage};
}
