import {readFile,writeFile,open,unlink,rename} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {isIP} from 'node:net';

const project='abershsbvasnmexgaeje';
const kinds=new Set(['identity','hours','menu','cover','gallery','activity','special','event','hot_deal','freshness']);
const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const maxBody=512*1024;
const pendingReview=new Set(['cover','gallery','hot_deal']);
const dayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const eastDay=date=>dayFormatter.format(date);
const localPolicy=new URL('./venue-research-sources.json',import.meta.url);
const safeText=(value,length=140)=>typeof value==='string'?value.trim().slice(0,length):'';
const norm=value=>safeText(value,400).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,'');
const types=node=>Array.isArray(node['@type'])?node['@type']:[node['@type']];

function sourceUrl(value){
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||isIP(url.hostname)||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url.hostname)||
      /\.(local|internal|localhost|test)$/.test(url.hostname))return null;
    return url;
  }catch{return null;}
}

function parseMetadata(document){
  const nodes=[];
  function add(value,depth=0){
    if(depth>5||!value||nodes.length>=100)return;
    if(Array.isArray(value)){for(const node of value.slice(0,100))add(node,depth+1);return;}
    if(typeof value!=='object')return;
    nodes.push(value);
    add(value['@graph'],depth+1);
    add(value.mainEntity,depth+1);
    add(value.itemListElement,depth+1);
  }
  for(const [,body] of document.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)){
    try{add(JSON.parse(body));}catch{}
  }
  return nodes;
}

function directFacts(document,job,source,day){
  const nodes=parseMetadata(document);
  const location=nodes.find(node=>norm(node.name)===norm(job.name)&&
    (node.address||types(node).some(type=>['LocalBusiness','Restaurant','BarOrPub','Museum','SportsActivityLocation'].includes(type))));
  const result=[];
  const fact=(field,value)=>{if(value)result.push({field,value});};
  if((job.kind==='identity'||job.kind==='freshness')&&location){
    fact('name',safeText(location.name));fact('website',source);
    const a=location.address;
    if(a&&typeof a==='object')fact('address',safeText(a.streetAddress));
    if(/^\+?[\d().\s-]{7,30}$/.test(location.telephone||''))fact('phone',safeText(location.telephone,32));
  }
  if((job.kind==='identity'||job.kind==='freshness')&&!location){
    const title=document.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
    const match=norm(job.name);
    if(match.length>=5&&norm(title).includes(match)){
      const phones=[...new Set([...document.matchAll(/href\s*=\s*["']tel:([+\d(). -]{7,30})["']/gi)]
        .map(([,number])=>number.replace(/[^+\d]/g,'')).filter(number=>number.replace(/\D/g,'').length>=10))];
      if(phones.length===1){fact('phone',phones[0]);fact('website',source);}
    }
  }
  if(job.kind==='hours'&&location){
    const rules=location.openingHoursSpecification;
    const hours=(Array.isArray(rules)?rules:[rules]).filter(rule=>rule&&typeof rule==='object'&&
      /^\d{2}:\d{2}(:\d{2})?$/.test(rule.opens||'')&&/^\d{2}:\d{2}(:\d{2})?$/.test(rule.closes||''))
      .slice(0,14).map(rule=>({days:[rule.dayOfWeek].flat().filter(day=>typeof day==='string').slice(0,7).map(day=>safeText(day,70)),
        opens:rule.opens,closes:rule.closes,validFrom:safeText(rule.validFrom,32),validThrough:safeText(rule.validThrough,32)}));
    if(hours.length)fact('openingHours',hours);
  }
  if(job.kind==='menu'&&location){
    const menu=typeof location.hasMenu==='string'?location.hasMenu:location.hasMenu?.url;
    let link;try{link=menu&&sourceUrl(new URL(menu,source).href);}catch{}
    if(link&&link.origin===new URL(source).origin)fact('menuUrl',link.href);
  }
  if(['activity','event','special','hot_deal'].includes(job.kind)){
    const seen=new Set();
    for(const node of nodes){
      if(!types(node).some(type=>String(type).endsWith('Event'))||norm(node.location?.name)!==norm(job.name))continue;
      const title=safeText(node.name),start=safeText(node.startDate,35),end=safeText(node.endDate,35);
      if(!title||!/^\d{4}-\d{2}-\d{2}/.test(start)||/cancelled|canceled|postponed/i.test(node.eventStatus||'')||start.slice(0,10)<day||seen.has(title+start))continue;
      seen.add(title+start);
      fact('datedEvent',{title,start,end});
      if(result.length===5)break;
    }
  }
  if((job.kind==='special'||job.kind==='hot_deal')&&location){
    for(const offer of [location.makesOffer].flat().filter(Boolean).slice(0,4)){
      const currency=safeText(offer.priceCurrency,3);
      const price=String(offer.price??'');
      if(!/^[A-Z]{3}$/.test(currency)||!/^\d{1,5}(\.\d{1,2})?$/.test(price))continue;
      fact('offerLead',{title:safeText(offer.name),advertisedPrice:price,currency,
        validFrom:safeText(offer.validFrom,35),expires:safeText(offer.priceValidUntil,35)});
    }
  }
  return result;
}

export function robotsAllows(document,url){
  const groups=[];
  let group={agents:[],rules:[]};
  for(const raw of document.split(/\r?\n/)){
    const line=raw.split('#',1)[0].trim();
    const match=/^(user-agent|allow|disallow)\s*:\s*(.*)$/i.exec(line);
    if(!match)continue;
    const [,field,value]=match;
    if(field.toLowerCase()==='user-agent'){
      if(group.rules.length){groups.push(group);group={agents:[],rules:[]};}
      group.agents.push(value.toLowerCase());
    }else if(group.agents.length&&value.startsWith('/'))group.rules.push({allowed:field.toLowerCase()==='allow',value});
  }
  groups.push(group);
  const agent='wadupresearch';
  const specificity=entry=>entry.agents.reduce((max,name)=>Math.max(max,name==='*'?0:agent.startsWith(name)?name.length:-1),-1);
  const level=Math.max(-1,...groups.map(specificity));
  if(level<0)return true;
  const path=url.pathname+url.search;
  const rules=groups.filter(entry=>specificity(entry)===level).flatMap(entry=>entry.rules);
  const matching=rules.filter(({value})=>{
    const end=value.endsWith('$');
    const expression=(end?value.slice(0,-1):value).split('*').map(part=>part.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&')).join('.*');
    return new RegExp('^'+expression+(end?'$':'')).test(path);
  }).sort((a,b)=>b.value.length-a.value.length||Number(b.allowed)-Number(a.allowed));
  return matching[0]?.allowed??true;
}

export async function readBounded(response,remaining,{bodyLimit=maxBody}={}){
  const limit=Math.min(bodyLimit,remaining);
  const bytes=Number(response.headers.get('content-length'));
  if(bytes>limit||!response.body){await response.body?.cancel();throw Error('Source was empty or exceeded the allowed size');}
  const reader=response.body.getReader();
  const chunks=[];
  let size=0;
  try{
    for(;;){
      const part=await reader.read();
      if(part.done)break;
      size+=part.value.byteLength;
      if(size>limit)throw Error('Source exceeded the allowed size');
      chunks.push(Buffer.from(part.value));
    }
  }finally{await reader.cancel().catch(()=>{});}
  return {text:Buffer.concat(chunks).toString('utf8'),bytes:size};
}

export async function runManual(packet,policy,ledger,{fetcher=fetch,now=new Date(),cache,permit,afterRequest}={}){
  if(packet?.version!==1||packet.project!==project||packet.mode!=='manual'||!Array.isArray(packet.jobs)||packet.jobs.length<1||packet.jobs.length>10)
    throw Error('Use a WADUP-DEV manual queue packet');
  const seen=new Set();
  for(const job of packet.jobs){
    if(!uuid.test(job.id)||!uuid.test(job.lease)||!uuid.test(job.venue_id)||!kinds.has(job.kind)||seen.has(job.id)||
      !Array.isArray(job.sources)||job.sources.length>20||!(Date.parse(job.expires_at)>now.getTime()))throw Error('Invalid or expired task packet');
    seen.add(job.id);
  }
  const hosts=Object.create(null);
  const last=Object.create(null);
  const robotRules=cache?.robots??new Map();
  const start=performance.now(),cpuStart=process.cpuUsage(),rssStart=process.memoryUsage().rss;
  const when=now.toISOString(),day=eastDay(now),today=+now;
  ledger.requests=ledger.requests.filter(entry=>Date.parse(entry.at)>today-45*86400000);
  for(const entry of ledger.requests){
    if(eastDay(new Date(entry.at))===day)hosts[entry.host]=(hosts[entry.host]||0)+1;
    if(entry.kind==='source')last[entry.url]=entry;
  }
  const policies=new Map((policy.sources||[]).map(rule=>[rule.venueId+"|"+rule.url,rule]));
  const before=ledger.requests.length;
  let bytes=0,peakRss=rssStart;
  const maximumBytes=2*1024*1024;
  const reusedBodies=cache?.bodies??new Map();
  const results=[];

  async function probe(url,kind,job){
    if(ledger.requests.length-before>=8||(hosts[url.hostname]||0)>=3||bytes>=maximumBytes)return {state:'deferred',reason:'local workload'};
    const ticket=permit?await permit({job,url:url.href,kind}):null;
    const id=ticket?.id;
    if(permit&&!id)return {state:['policy','lease','cooldown'].includes(ticket?.reason)?'held':'deferred',reason:ticket?.reason||'worker stopped'};
    let accepted=0;
    const entry={url:url.href,host:url.hostname,at:when,kind,state:'failed'};
    ledger.requests.push(entry);hosts[url.hostname]=(hosts[url.hostname]||0)+1;
    try{
      const response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(8000),headers:{
        'User-Agent':'WadupResearch/1.0 (manual public venue verification; wadup.app)','Accept':kind==='robots'?'text/plain':'text/html, application/xhtml+xml',
      }});
      if(!response.ok){
        await response.body?.cancel();
        if(kind==='robots'&&response.status===404)entry.state='missing';
        else if(response.status===429||response.status>=500)entry.state='failed';
        else entry.state='held';
        return {state:entry.state};
      }
      const mime=response.headers.get('content-type')||'';
      if(kind==='source'&&!/^text\/html\b|^application\/xhtml\+xml\b/i.test(mime)){
        await response.body?.cancel();entry.state='held';return {state:'held'};
      }
      if(kind==='robots'&&!/^text\/plain\b/i.test(mime)){
        await response.body?.cancel();entry.state='held';return {state:'held'};
      }
      const body=await readBounded(response,maximumBytes-bytes);
      accepted=body.bytes;bytes+=body.bytes;peakRss=Math.max(peakRss,process.memoryUsage().rss);
      entry.state='checked';
      return {state:'checked',text:body.text};
    }catch{ return {state:entry.state}; }
    finally{if(id)await afterRequest?.({id,outcome:entry.state,bytes:accepted});}
  }

  for(const job of packet.jobs){
    const out={id:job.id,lease:job.lease,status:'held',note:'No approved source for this venue and field.',evidence:[]};
    results.push(out);
    for(const value of [...new Set(job.sources)].slice(0,20)){
      const rule=policies.get(job.venue_id+"|"+value),url=sourceUrl(value);
      if(!url||!rule||!rule.kinds?.includes(job.kind)||rule.venueId!==job.venue_id||!rule.license||!rule.permissionNote)continue;
      if(out.evidence.length>=2)break;
      if(rule.asset){
        out.evidence.push({url:value,field:job.kind,checkedAt:when,license:rule.license,
          facts:[{field:'assetLicenseCandidate',value:rule.asset}]});
        out.note='Image evidence recorded for asset-specific review. Originality and current appearance must be checked before publication.';
        continue;
      }
      if(rule.dataset){
        out.evidence.push({url:value,field:job.kind,checkedAt:when,license:rule.license,
          facts:[{field:'licensedSnapshot',value:rule.dataset}]});
        out.note='Pinned licensed dataset evidence attached for field-level review.';
        continue;
      }
      let body=reusedBodies.get(value);
      if(!body){
        const previous=last[value];
        if(previous&&today-Date.parse(previous.at)<(previous.state==='checked'?7:30)*86400000){
          out.note='A previous source check is inside its cooldown.';continue;
        }
        const gate=robotRules.get(url.origin)??await probe(new URL('/robots.txt',url),'robots',job);
        if(gate.state!=='deferred')robotRules.set(url.origin,gate);
        if(gate.state!=='missing'&&(gate.state!=='checked'||!robotsAllows(gate.text,url))){
          out.note=gate.state==='deferred'?'Source access check deferred by request limits.':'Source access rules could not be cleared for this run.';continue;
        }
        body=await probe(url,'source',job);
        if(reusedBodies.size>=48)reusedBodies.delete(reusedBodies.keys().next().value);
        if(body.state!=='deferred')reusedBodies.set(value,body);
      }
      if(body.state!=='checked'){
        out.status=body.state==='failed'?'failed':'held';
        out.note=body.state==='deferred'?'Source request deferred by workload limits.':'Source unavailable, redirected, or limited by request policy.';continue;
      }
      const facts=directFacts(body.text,job,value,day);
      out.evidence.push({url:value,field:job.kind,checkedAt:when,license:rule.license,facts});
      if(pendingReview.has(job.kind)||job.kind==='activity'||job.kind==='special')
        out.note='Source checked; recurrence, offer terms or image rights need independent review.';
      else if(facts.length){out.status='completed';out.note='Field evidence collected for private review.';}
      else out.note='Official source checked; no matching structured facts.';
    }
    if(pendingReview.has(job.kind))out.status='held';
    if(out.status==='completed')out.note='Field evidence collected for private review.';
    if(out.status==='failed'&&out.evidence.some(item=>item.facts.length)&&!pendingReview.has(job.kind))out.status='held';
  }
  const cpu=process.cpuUsage(cpuStart);
  return {version:1,project,mode:'manual',results,metrics:{
    milliseconds:Math.round(performance.now()-start),cpuMilliseconds:Math.round((cpu.user+cpu.system)/1000),
    rssStartBytes:rssStart,rssPeakSampleBytes:Math.max(peakRss,process.memoryUsage().rss),rssEndBytes:process.memoryUsage().rss,
    requests:ledger.requests.length-before,acceptedBodyBytes:bytes,
  }};
}

async function main(){
  const [manual,packetFile,reportFile,ledgerFile,policyFile]=process.argv.slice(2);
  if(manual!=='--manual'||!packetFile||!reportFile||!ledgerFile)
    throw Error('Usage: node venue-research.mjs --manual packet.json receipt.json ledger.json [source-policy.json]');
  if(new Set([packetFile,reportFile,ledgerFile].map(file=>resolve(file))).size!==3)
    throw Error('Packet, receipt and ledger must use different files');
  const lock=await open(ledgerFile+'.lock','wx');
  try{
    const readJson=async file=>JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));
    const [packet,policy,ledger]=await Promise.all([
      readJson(packetFile),readJson(policyFile??localPolicy),readJson(ledgerFile).catch(error=>{
        if(error.code==='ENOENT')return {requests:[]};throw error;
      }),
    ]);
    const result=await runManual(packet,policy,ledger);
    const ledgerTemp=ledgerFile+'.next';
    await writeFile(ledgerTemp,JSON.stringify(ledger,null,2)+'\n',{flag:'wx'});
    await rename(ledgerTemp,ledgerFile);
    await writeFile(reportFile,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    console.log(JSON.stringify({jobs:result.results.length,metrics:result.metrics},null,2));
  }finally{await lock.close();await unlink(ledgerFile+'.lock');}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
