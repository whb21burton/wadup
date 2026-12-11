const weekdays=['mon','tue','wed','thu','fri','sat','sun'];
const textKey=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const containsPhrase=(text,phrase)=>(' '+textKey(text)+' ').includes(' '+textKey(phrase)+' ');
const literalDay=/^(mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:r(?:sday)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)$/i;
const time24=/^(?:[01]\d|2[0-3]):[0-5]\d$/;

function parseHours(line){
  const [,days,period]=line.match(/^(.+?):\s*(closed|\d\d:\d\d\s*[-–]\s*\d\d:\d\d)$/i)??[];
  if(!period)return null;
  const dayTokens=days.split(/\s*(?:,|[-–])\s*/);
  if(dayTokens.some(day=>!literalDay.test(day)))return null;
  const indices=dayTokens.map(day=>weekdays.indexOf(day.slice(0,3).toLowerCase()));
  const isRange=/[-–]/.test(days);
  if(isRange&&(indices.length!==2||indices[0]>indices[1]))return null;
  const covered=isRange?weekdays.slice(indices[0],indices[1]+1):indices.map(index=>weekdays[index]);
  if(period.toLowerCase()==='closed')return covered.map(day=>[day,'closed']);
  const [start,end]=period.split(/\s*[-–]\s*/);
  if(!time24.test(start)||!time24.test(end)||start>=end)return null;
  return covered.map(day=>[day,start+'–'+end]);
}

const website=value=>{
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&!url.search&&url.href===value?value:null;
  }catch{return null;}
};
const phone=value=>/^(\+?1[ -]?)?\(?[2-9]\d\d\)?[ .-]?[2-9]\d\d[ .-]?\d{4}$/.test(value)
  ?'+1'+value.replace(/\D/g,'').slice(-10):null;
const currentKey=(field,value)=>field==='phone'?phone(String(value)):field==='website'?website(value):textKey(value);

// The policy and captures must come from reviewed sources and the collection layer.
// Model-generated notes cannot supply a policy, identity match, or direct database write.
export function validateVenueProfileCaptures({venue,policies,captures}){
  const staged=[],held=[],unchanged=[];
  if(venue.protected===true)return {staged,held:[{reason:'owner_or_admin_protected'}],unchanged};
  const facts=new Map(), seenHours=new Map();
  let hoursSource,invalidHours=false;
  const add=(field,value,sourceUrl)=>{
    if(!facts.has(field))facts.set(field,new Map());
    facts.get(field).set(currentKey(field,value),{field,value,sourceUrl});
  };

  for(const doc of captures){
    const policy=policies.find(entry=>entry.url===doc.url&&entry.venueId===venue.id);
    if(!policy||policy.reuse!=='verified_facts'||doc.access!=='permitted'||!website(doc.url)){
      held.push({sourceUrl:doc.url,reason:'source_permission'});continue;
    }
    if(policy.sharedBranch||!policy.branchAddress||!policy.locality||!doc.address
      ||!containsPhrase(doc.address,policy.branchAddress)||!containsPhrase(doc.address,policy.locality)){
      held.push({sourceUrl:doc.url,reason:'branch_identity'});continue;
    }
    if(policy.profileUrl&&website(policy.profileUrl)&&new URL(policy.profileUrl).origin===new URL(doc.url).origin){
      add('website',policy.profileUrl,doc.url);
    }
    if(policy.locationChange)held.push({field:'address',sourceUrl:doc.url,reason:'location_change'});
    else if(/^\d{1,7} /.test(doc.address)&&doc.address.length<=180){
      const pieces=doc.address.split(',').map(part=>part.trim());
      const cityIndex=pieces.findIndex((part,index)=>index>0&&textKey(part)===textKey(policy.locality));
      if(cityIndex>0)add('address',pieces.slice(0,cityIndex).join(', '),doc.url);
      else held.push({field:'address',sourceUrl:doc.url,reason:'unsupported_address_format'});
    }
    if(doc.phone){
      const dial=phone(doc.phone);
      if(dial)add('phone',dial,doc.url);
      else held.push({field:'phone',sourceUrl:doc.url,reason:'unsupported_phone'});
    }
    if(!doc.hours?.length)continue;
    hoursSource??=doc.url;
    if(!policy.timeZone||!Array.isArray(doc.hours)||doc.hours.length>14){invalidHours=true;continue;}
    for(const line of doc.hours){
      const slots=typeof line==='string'&&parseHours(line);
      if(!slots){invalidHours=true;continue;}
      for(const [day,value] of slots){
        if(seenHours.has(day)&&(seenHours.get(day).value!==value||seenHours.get(day).timeZone!==policy.timeZone))invalidHours=true;
        else seenHours.set(day,{value,timeZone:policy.timeZone});
      }
    }
  }
  if(hoursSource){
    const zones=new Set([...seenHours.values()].map(item=>item.timeZone));
    if(invalidHours||zones.size!==1)held.push({field:'hours',sourceUrl:hoursSource,reason:'conflicting_or_complex_hours'});
    else add('hours',weekdays.filter(day=>seenHours.has(day)).map(day=>day+' '+seenHours.get(day).value).join('; ')+
      ' ('+[...zones][0]+')',hoursSource);
  }

  for(const [field,values] of facts){
    if(values.size!==1){held.push({field,sourceUrl:values.values().next().value.sourceUrl,reason:'conflicting_values'});continue;}
    const [key,fact]=values.entries().next().value;
    const current=venue.fields?.[field];
    if(current&&currentKey(field,current)!==key){held.push({...fact,reason:'existing_value'});continue;}
    (current?unchanged:staged).push(fact);
  }
  return {staged,held,unchanged};
}
