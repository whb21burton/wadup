import {parseAllianceShowtimes,parseFoxShowings,parseSignalSchedule,parseTivoliSchedule} from './venue-schedule.js';

const channels=new Set(['site','calendar','embedded','rendered','pdf','flyer','ticket']);
const seriesTypes=new Set(['business_hours','live_music','trivia','karaoke','activity','happy_hour','special']);
const entertainment=new Set(['live_music','trivia','karaoke','activity']);
const titleEntertainment=title=>/\btrivia\b/i.test(title)?'trivia':/\bkaraoke\b/i.test(title)?'karaoke':
  /\b(?:live music|concert)\b/i.test(title)?'live_music':'activity';
const statusNames={eventcancelled:'canceled',eventcanceled:'canceled',canceled:'canceled',cancelled:'canceled',
  eventpostponed:'postponed',postponed:'postponed',eventrescheduled:'rescheduled',rescheduled:'rescheduled',
  eventscheduled:'scheduled',scheduled:'scheduled'};
const weekdays=['sun','mon','tue','wed','thu','fri','sat'];
const dealDiscount=discount=>{
  if(!discount||typeof discount.appliesTo!=='string'||!discount.appliesTo.trim())return null;
  const appliesTo=discount.appliesTo.trim().slice(0,100);
  if(Number.isInteger(discount.percent)&&discount.percent>0&&discount.percent<=100)return {appliesTo,percent:discount.percent};
  if(Number.isInteger(discount.cents)&&discount.cents>0&&discount.cents<=1000000)return {appliesTo,cents:discount.cents};
  return null;
};
const clocks=new Map();
const clean=(s,length=180)=>typeof s==='string'?s.replace(/\s+/g,' ').trim().slice(0,length):'';
const normalized=s=>clean(s,500).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const keyFor=(venue,name,date,time)=>JSON.stringify([venue,normalized(name),date,time]);
const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d??'')&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;

function https(value,base){
  if(typeof value!=='string'||!value.trim())return null;
  try{
    const u=new URL(value,base);
    if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port)return u;
  }catch{}
  return null;
}

function time(value){
  const input=clean(value).toLowerCase();
  const clock=input.match(/^(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\.?$/);
  if(clock){
    if(Number(clock[1])<1||Number(clock[1])>12)return null;
    return String(Number(clock[1])%12+(clock[3]==='p'?12:0)).padStart(2,'0')+':'+(clock[2]??'00');
  }
  const hhmm=input.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
  return hhmm?hhmm[1]+':'+hhmm[2]:null;
}

function localAt(ms,zone){
  if(!clocks.has(zone))clocks.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
  const parts=Object.fromEntries(clocks.get(zone).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));
  return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute;
}

function normalizeStart(value,zone,explicitStart){
  const raw=clean(value);
  const m=raw.match(/^(\d{4}-\d{2}-\d{2})[T ](.+)$/);
  const date=m?.[1]??raw;
  if(!validDate(date))return null;
  const suffix=m?.[2];
  const match=suffix?.match(/^((?:[01]\d|2[0-3]):[0-5]\d)(?::[0-5]\d(?:\.\d{1,3})?)?(Z|[+-][0-2]\d:[0-5]\d)$/);
  if(match){
    const offset=match[2];
    if(offset!=='Z'&&Number(offset.slice(1,3))*60+Number(offset.slice(4))>840)return null;
    const ms=Date.parse(date+'T'+match[1]+offset);
    if(!Number.isFinite(ms))return null;
    const local=localAt(ms,zone);
    return {date:local.slice(0,10),time:local.slice(11),instant:new Date(ms).toISOString()};
  }
  const hm=time(suffix??explicitStart);
  if(!hm)return null;
  const local=date+'T'+hm, nominal=Date.parse(local+'Z');
  const offsets=new Set([-86400000,0,86400000].map(delta=>Date.parse(localAt(nominal+delta,zone)+'Z')-(nominal+delta)));
  const instants=[...offsets].map(offset=>nominal-offset).filter(ms=>localAt(ms,zone)===local);
  return instants.length===1?{date,time:hm,instant:new Date(instants[0]).toISOString()}:null;
}

function price(value){
  if(!value||typeof value!=='object'||!/^([A-Z]{3})$/.test(value.currency??''))return null;
  const amount=v=>{
    const s=String(v??'');
    if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(s))return null;
    const [units,cents='']=s.split('.');
    return Number(units)*100+Number(cents.padEnd(2,'0'));
  };
  const low=amount(value.low??value.amount),high=amount(value.high??value.amount??value.low);
  if(low===null||high===null||low>high)return null;
  return {lowCents:low,highCents:high,currency:value.currency};
}

function ticket(value,base,venue){
  const u=https(value,base);
  if(!u||!venue.ticketHosts?.includes(u.hostname))return null;
  if(u.pathname==='/'||/^\/(search|events|tickets|shows)\/?$/i.test(u.pathname))return null;
  return u.href;
}

function nodesFrom(value,depth=0){
  if(depth>6||!value)return [];
  if(Array.isArray(value))return value.slice(0,300).flatMap(x=>nodesFrom(x,depth+1));
  if(typeof value!=='object')return [];
  return [value,...['@graph','mainEntity','itemListElement','subEvent','item'].flatMap(key=>nodesFrom(value[key],depth+1))];
}

function structured(value,venue){
  return nodesFrom(value).filter(node=>[node['@type']].flat().some(t=>typeof t==='string'&&/(?:Event|Festival)$/.test(t)))
    .flatMap(node=>{
      const location=typeof node.location==='string'?node.location:node.location?.name;
      if((node.location||venue.sharedSchedule)&&!venue.aliases?.map(normalized).includes(normalized(location)))return [];
      const offers=Array.isArray(node.offers)?node.offers.length===1?node.offers[0]:null:node.offers;
      return [{type:'event',title:node.name,start:node.startDate,end:node.endDate,sourceId:node.identifier,
        state:node.eventStatus,priorStart:node.previousStartDate,ticket:offers?.url,
        price:offers?{amount:offers.price,low:offers.lowPrice,high:offers.highPrice,currency:offers.priceCurrency}:null}];
    });
}

function jsonLd(html){
  const objects=[];
  for(const [,body] of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)){
    try{objects.push(JSON.parse(body));}catch{}
  }
  return objects;
}

function iCalendar(data,venue){
  const events=[];
  const rows=data.replace(/\r?\n[ \t]/g,'').split(/\r?\n/);
  let event=null;
  const text=s=>s?.replace(/\\([,;\\])/g,'$1').replace(/\\n/gi,' ');
  for(const line of rows){
    if(line==='BEGIN:VEVENT'){event={};continue;}
    if(line==='END:VEVENT'){
      if(event?.SUMMARY){
        if([event.DTSTART?.zone,event.DTEND?.zone].some(zone=>zone&&zone!==venue.timeZone)){events.push({type:'complex',title:text(event.SUMMARY),reason:'calendar_time_zone'});event=null;continue;}
        const toLocal=s=>s?.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(Z?)$/,'$1-$2-$3T$4:$5:$6$7');
        if(event.RRULE||event.EXDATE)events.push({type:'complex',title:text(event.SUMMARY),reason:'calendar_recurrence'});
        else events.push({type:'event',title:text(event.SUMMARY),start:toLocal(event.DTSTART?.value),end:toLocal(event.DTEND?.value),
          sourceId:event.UID,state:event.STATUS,ticket:event.URL});
      }
      event=null;continue;
    }
    if(!event)continue;
    const m=line.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/);
    if(!m)continue;
    if(['SUMMARY','UID','STATUS','URL','RRULE','EXDATE'].includes(m[1]))event[m[1]]=m[3];
    if(['DTSTART','DTEND'].includes(m[1]))event[m[1]]={value:m[3],zone:m[2].match(/TZID=([^;]+)/)?.[1]};
  }
  return events;
}


function blueMooseChattanooga(text){
  const sections=text.split(/\b(?:specials\s*&\s*events|hours|faq)\s*:?\s*\n/i);
  if(!/7035\s+Amin\s+Dr\b/i.test(text)||sections.length<4)return [];
  const specials=sections[1], faq=sections.at(-1);
  const rows=[...specials.matchAll(/^\s*(Singo)\s*\r?\n\s*Every\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+at\s+(\d{1,2}(?::\d{2})?\s*[AP]M)\b/gim)]
    .map(([,title,day,startTime])=>({type:'series',kind:'activity',activityType:'musical_bingo',title,recurrence:'weekly',days:[day],startTime}));
  // Treat two materially different Happy Hour descriptions as a lead even when
  // one is in the branch FAQ. Do not assign a discount or create a schedule.
  if(/happy hour/i.test(specials)){
    const reason=/happy hour/i.test(faq)?'conflicting_happy_hour_terms':'verify_happy_hour_terms';
    const published=specials.match(/(\d{1,2}(?::\d{2})?\s*[AP]M)\s*[-–—]\s*(\d{1,2}(?::\d{2})?\s*[AP]M)\s+Mon(?:day)?\s*[-–—]\s*Fri(?:day)?/i);
    const policies=[
      [/1\/2 off appetizers|half[- ]price appetizers/i,{appliesTo:'appetizers',percent:50}],
      [/1\/2 off liquor|half[- ]price liquor/i,{appliesTo:'liquor',percent:50}],
      [/\$2 off (?:all )?beer/i,{appliesTo:'beer',cents:200}],
    ];
    const candidate=published?{days:weekdays.slice(1,6),start:time(published[1]),end:time(published[2]),
      discounts:policies.filter(([pattern])=>pattern.test(specials)).map(([,discount])=>discount),
      restrictions:null}:null;
    rows.push({type:'complex',title:'Happy Hour',reason,candidate});
  }
  return rows;
}

function puckettsCalendar(html,checkedOn){
  const rows=[];
  for(const [,article] of html.matchAll(/<article\b[^>]*class=["'][^"']*\beventlist-event\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)){
    if(!/2\s+(?:West|W\.?)\s+Aquarium\s+Way/i.test(article.replace(/<[^>]+>/g,' ')))continue;
    const heading=article.match(/<a\b[^>]*class=["'][^"']*\beventlist-title-link\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)?.[1];
    const title=clean(heading?.replace(/<[^>]+>/g,' ').replace(/&amp;/gi,'&').replace(/&#39;|&apos;/gi,"'")
      .replace(/\s*[-–—]\s*\d{1,2}\.\d{1,2}\.\d{2,4}\s*$/,''));
    if(!title)continue;
    const clocks=[...article.matchAll(/<time\b([^>]*)>([^<]*)<\/time>/gi)].flatMap(([,attrs,body])=>{
      const kind=attrs.match(/\bevent-time-localized-(start|end)\b/i)?.[1]?.toLowerCase();
      const date=attrs.match(/\bdatetime=["'](\d{4}-\d{2}-\d{2})["']/i)?.[1];
      const localTime=time(body.replace(/&(?:nbsp|#8239);/gi,' '));
      return kind&&validDate(date)&&localTime?[{kind,date,localTime}]:[];
    });
    const start=clocks.find(value=>value.kind==='start');
    if(!start){rows.push({type:'complex',title,reason:'verify_time_or_status'});continue;}
    if(start.date<checkedOn)continue;
    const end=clocks.find(value=>value.kind==='end');
    const state=/\bcancell?ed\b/i.test(title)?'canceled':/\bpostponed\b/i.test(title)?'postponed':undefined;
    const name=state?title.replace(/\s*[-–—:()]?\s*\b(?:cancell?ed|postponed)\b\s*[():-]?\s*/gi,' ').trim():title;
    rows.push({type:'event',title:name,start:start.date+'T'+start.localTime,end:end?end.date+'T'+end.localTime:undefined,state});
  }
  return rows;
}

// Many operator location pages put these after opening hours, outside JSON-LD.
// Preserve them for branch and terms review, never automatic publication.
function mealScheduleLeads(body) {
  const text=body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ')
    .replace(/&[nm]dash;|[–—]/gi,'-').replace(/\s+/g,' ');
  const day='(Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)';
  const clock='(\\d{1,2}(?::\\d{2})?\\s*[ap]\\.?m\\.?)';
  const pattern=new RegExp('\\b(happy hour|(?:weekend )?brunch)\\s*:?\\s*'+day+
    '(?:\\s*(?:-|through|to)\\s*'+day+')?\\s*:?\\s*(?:until\\s*|'+clock+'\\s*(?:-|to)\\s*)'+clock,'gi');
  const seen=new Set(),rows=[];
  for(const [,label,first,last,from,to] of text.matchAll(pattern)){
    const brunch=/brunch/i.test(label);
    const start=from?time(from):null,end=time(to);
    if(!end || (from&&!start))continue;
    const begin=weekdays.indexOf(first.slice(0,3).toLowerCase());
    const finish=last?weekdays.indexOf(last.slice(0,3).toLowerCase()):begin;
    const days=Array.from({length:1+(finish-begin+7)%7},(_,i)=>weekdays[(begin+i)%7]);
    const candidate={kind:brunch?'brunch':'happy_hour',days,start,end};
    if(!brunch && /happy hour.{0,60}\bbar area\b/i.test(text))candidate.restrictions=['Verify bar-area limitation'];
    const key=JSON.stringify(candidate);
    if(seen.has(key))continue;
    seen.add(key);
    rows.push({type:'complex',title:brunch?'Brunch':'Happy Hour',candidate,
      reason:brunch?'verify_brunch_terms':'verify_happy_hour_terms'});
    if(rows.length===30)break;
  }
  return rows;
}

function adapter(document,venue,checkedOn){
  const html=document.body??'';
  if(document.format==='text'&&document.adapter==='blue-moose-chattanooga')return blueMooseChattanooga(html);
  if(document.format==='text')return mealScheduleLeads(html);
  if(document.format==='notes')return Array.isArray(document.observations)?document.observations:[];
  if(document.format==='ical')return iCalendar(html,venue);
  if(document.format==='jsonld')return structured(document.data,venue);
  if(document.format!=='html')return [];
  if(document.adapter==='pucketts-chattanooga-calendar')return puckettsCalendar(html,checkedOn);
  const known=document.adapter==='signal'?parseSignalSchedule(html,venue):
    document.adapter==='tivoli'?parseTivoliSchedule(html,venue):
    document.adapter==='fox'?parseFoxShowings(html,venue.id):
    document.adapter==='alliance'&&document.production?parseAllianceShowtimes(html,document.production,venue.id):[];
  return [...structured(jsonLd(html),venue),...known.map(row=>({type:'event',title:row.name,start:row.dateStr+'T'+row.timeStr,ticket:row.officialUrl})),...mealScheduleLeads(html)];
}

export function findResearchLinks(html,sourceUrl,venue){
  const base=https(sourceUrl);
  if(!base||!venue.officialHosts.includes(base.hostname))return [];
  const options=new Map();
  for(const [,tag,href,label] of html.matchAll(/<(a|iframe)\b[^>]*(?:href|src)\s*=\s*["']([^"']+)["'][^>]*>([^<]*)/gi)){
    const u=https(href.replaceAll('&amp;','&'),base);
    if(!u||!venue.officialHosts.includes(u.hostname)&&!venue.ticketHosts?.includes(u.hostname)&&!venue.embeddedHosts?.includes(u.hostname))continue;
    if(!/events?|shows?|calendar|entertainment|music|specials?|menus?|happy.hour|\.pdf|tickets|hours/i.test(u.pathname+' '+label)&&tag.toLowerCase()!=='iframe')continue;
    u.hash='';
    options.set(u.href,{url:u.href,channel:tag.toLowerCase()==='iframe'?'embedded':u.pathname.endsWith('.pdf')?'pdf':'calendar',requiresPermissionCheck:true});
    if(options.size>=40)break;
  }
  return [...options.values()];
}

export function researchWebsite({venue,documents,checkedOn,existing=[]}){
  if(!venue?.id||!venue?.timeZone||!venue?.officialHosts?.length||!validDate(checkedOn)||!Array.isArray(documents)||!Array.isArray(existing)){
    throw Error('Verified venue, date, source documents and existing records are required');
  }
  localAt(0,venue.timeZone);
  const result={venueId:venue.id,verifiedOn:checkedOn,events:[],series:[],closedDays:[],cancellations:[],holds:[],coverage:[],existingMatches:[],suppressedDuplicates:0};
  const records=new Map(),repeats=new Map(),closedDays=new Map();
  const existingBySlot=new Map(existing.filter(row=>row.venueId===venue.id).map(row=>[keyFor(venue.id,row.title,row.date,row.time),row]));
  const protectedSources=new Map(existing.filter(row=>row.venueId===venue.id&&row.sourceId&&(row.ownerCorrected||row.withdrawn)).map(row=>[row.sourceId,row]));
  for(const document of documents.slice(0,40)){
    const url=https(document.url);
    const vetted=venue.sources?.some(x=>x.url===url?.href&&x.channel===document.channel);
    if(!url||!vetted||!channels.has(document.channel)||document.access!=='permitted'){
      result.coverage.push({url:document.url,status:!vetted?'unverified':document.access==='restricted'?'restricted':document.access==='inconclusive'?'inconclusive':'unverified'});
      continue;
    }
    if((document.body?.length??0)>4_000_000){result.coverage.push({url:url.href,status:'too_large'});continue;}
    let input;
    try{input=adapter(document,venue,checkedOn).slice(0,500);}
    catch{result.coverage.push({url:url.href,status:'parse_failed'});continue;}
    result.coverage.push({url:url.href,status:input.length?'checked':'inconclusive'});
    const evidence={url:url.href,channel:document.channel,verifiedOn:checkedOn,locator:clean(document.locator,220)||null};
    for(const raw of input){
      if(raw?.type==='closed_day'){
        const day=clean(raw.day).slice(0,3).toLowerCase();
        if(weekdays.includes(day)&&!closedDays.has(day))closedDays.set(day,{day,evidence});
        continue;
      }
      const title=clean(raw?.title);
      if(!title)continue;
      if(raw.type==='complex'){result.holds.push({title,reason:raw.reason||'schedule_review',route:'schedule_and_deals',evidence,...(raw.candidate?{candidate:{...raw.candidate,timeZone:venue.timeZone}}:{})});continue;}
      if(raw.type==='series'){
        const days=Array.isArray(raw.days)?[...new Set(raw.days.map(x=>String(x).slice(0,3).toLowerCase()))].sort((a,b)=>weekdays.indexOf(a)-weekdays.indexOf(b)):[];
        const start=time(raw.startTime),end=time(raw.endTime),type=raw.kind;
        const recurrence=raw.recurrence;
        const monthOrdinals=Array.isArray(raw.monthOrdinals)?[...new Set(raw.monthOrdinals)].sort((a,b)=>a-b):[];
        const anchorDate=validDate(raw.anchorDate)?raw.anchorDate:null;
        const offerPrices=Array.isArray(raw.offerPrices)?raw.offerPrices.slice(0,12).flatMap(offer=>{
          const label=clean(offer?.item,100),value=price(offer);
          return label&&value?[{item:label,...value}]:[];
        }):[];
        const untimedSpecial=type==='special'&&!raw.startTime&&!raw.endTime;
        if(!['weekly','monthly','alternating_week'].includes(recurrence)||!seriesTypes.has(type)||days.length===0||days.some(x=>!weekdays.includes(x))||
          recurrence==='monthly'&&(days.length!==1||!monthOrdinals.length||monthOrdinals.some(n=>![-1,1,2,3,4,5].includes(n)))||
          recurrence!=='monthly'&&monthOrdinals.length||recurrence!=='alternating_week'&&raw.anchorDate||raw.anchorDate&&!anchorDate||
          !start&&!untimedSpecial||raw.endTime&&!end){
          result.holds.push({title,reason:'schedule_review',route:'schedule_and_deals',evidence});continue;
        }
        const key=JSON.stringify([entertainment.has(type)?'entertainment':type,normalized(title),days,start,recurrence,monthOrdinals,anchorDate]);
        const activityType=raw.activityType==='musical_bingo'||type==='activity'&&/^(singo|musical bingo|music bingo)$/.test(normalized(title))?'musical_bingo':null;
        const discounts=Array.isArray(raw.discounts)?raw.discounts.slice(0,12).map(dealDiscount).filter(Boolean):[];
        const record={venueId:venue.id,title,kind:type,recurrence,days,start,end,endsNextDay:!!end&&end<start,timeZone:venue.timeZone,
          ...(recurrence==='monthly'?{monthOrdinals}:{}),...(recurrence==='alternating_week'?{anchorDate,anchorRequired:!anchorDate}:{}),
          ...(offerPrices.length?{offerPrices}:{}),
          price:price(raw.price),activityType,discounts,restrictions:clean(raw.restrictions,500)||null,evidence};
        if(repeats.has(key)){
          const previous=repeats.get(key);
          if(!previous||previous.end!==record.end||JSON.stringify(previous.price)!==JSON.stringify(record.price)||JSON.stringify(previous.discounts)!==JSON.stringify(record.discounts)||JSON.stringify(previous.offerPrices)!==JSON.stringify(record.offerPrices)||previous.restrictions!==record.restrictions){
            repeats.set(key,null);
            result.holds.push({title,reason:'conflicting_recurring_series',route:'schedule_and_deals',evidence});
          }else{
            if(previous.kind!==record.kind){
              const kind=titleEntertainment(title);
              repeats.set(key,{...previous,kind,activityType:previous.activityType??record.activityType});
            }
            result.suppressedDuplicates++;
          }
        }else repeats.set(key,record);
        continue;
      }
      if(raw.type!=='event')continue;
      const stateKey=raw.state?String(raw.state).split('/').pop().toLowerCase():'scheduled';
      const state=statusNames[stateKey];
      const start=normalizeStart(raw.start,venue.timeZone,raw.startTime);
      const end=raw.end?normalizeStart(raw.end,venue.timeZone):null;
      if(!state||!start||raw.end&&(!end||end.instant<=start.instant)){
        result.holds.push({title,reason:'verify_time_or_status',route:'schedule_and_deals',evidence});continue;
      }
      const id=keyFor(venue.id,title,start.date,start.time);
      const sourceId=clean(raw.sourceId,100)||null;
      const previous=records.get(id);
      const existingMatch=existingBySlot.get(id)||protectedSources.get(sourceId);
      if(existingMatch?.ownerCorrected||existingMatch?.withdrawn){
        result.holds.push({title,reason:existingMatch.withdrawn?'owner_withdrawal':'owner_correction',route:'schedule_and_deals',evidence});
        continue;
      }
      const booking=raw.ticketScope==='series'?null:ticket(raw.ticket,url,venue);
      const restrictions=clean(raw.restrictions,500);
      const row={id,venueId:venue.id,title,...start,endInstant:end?.instant??null,timeZone:venue.timeZone,status:state,sourceId,
        priorInstant:raw.priorStart?normalizeStart(raw.priorStart,venue.timeZone)?.instant??null:null,
        ticketUrl:booking,price:price(raw.price),...(restrictions?{restrictions}:{}),disposition:existingMatch?'reconcile':'candidate',evidence};
      if(existingMatch)result.existingMatches.push({id,existingId:existingMatch.id});
      if(previous){
        if(previous.status!==row.status){
          records.set(id,previous.status==='canceled'?previous:row.status==='canceled'?row:{...row,status:'conflict'});
          result.holds.push({title,reason:'conflicting_status',route:'schedule_and_deals',evidence});
        }else if((previous.ticketUrl&&row.ticketUrl&&previous.ticketUrl!==row.ticketUrl)||
            (previous.price&&row.price&&JSON.stringify(previous.price)!==JSON.stringify(row.price))||
            (previous.endInstant&&row.endInstant&&previous.endInstant!==row.endInstant)||
            (previous.restrictions&&row.restrictions&&previous.restrictions!==row.restrictions)){
          records.set(id,{...previous,ticketUrl:null,status:'conflict'});
          result.holds.push({title,reason:'conflicting_event_details',route:'schedule_and_deals',evidence});
        }else{
          records.set(id,{...previous,ticketUrl:previous.ticketUrl??row.ticketUrl,price:previous.price??row.price,endInstant:previous.endInstant??row.endInstant,
            ...(row.restrictions?{restrictions:row.restrictions}:{})});
          result.suppressedDuplicates++;
        }
      }else records.set(id,row);
    }
  }
  for(const event of records.values()){
    if(event.status==='canceled')result.cancellations.push(event);
    else if(event.status==='scheduled')result.events.push(event);
    else result.holds.push({title:event.title,reason:event.status,route:'schedule_and_deals',evidence:event.evidence});
  }
  result.series=[...repeats.values()].filter(Boolean).flatMap(row=>{
    if(row.kind!=='business_hours')return [row];
    const conflict=row.days.filter(day=>closedDays.has(day));
    for(const day of conflict)result.holds.push({title:'Business hours',reason:'conflicting_closed_day',day,route:'schedule_and_deals',evidence:row.evidence});
    const days=row.days.filter(day=>!closedDays.has(day));
    return days.length?[{...row,days}]:[];
  });
  const conflictedDays=new Set(result.holds.filter(item=>item.reason==='conflicting_closed_day').map(item=>item.day));
  result.closedDays=weekdays.filter(day=>closedDays.has(day)&&!conflictedDays.has(day)).map(day=>closedDays.get(day));
  result.events.sort((a,b)=>a.instant.localeCompare(b.instant)||a.id.localeCompare(b.id));
  result.existingMatches=[...new Map(result.existingMatches.map(x=>[x.id,x])).values()];
  return result;
}
