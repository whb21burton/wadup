import {setTimeout as delay} from 'node:timers/promises';
import htmlParser from 'next/dist/compiled/node-html-parser/index.js';
import {readBounded,robotsAllows} from './venue-research.mjs';

const entities={amp:'&',nbsp:' ',quot:'"',apos:"'",lt:'<',gt:'>'};
const clean=value=>String(value??'').replace(/<[^>]+>/g,' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(entity,key)=>{
  const token=key.toLowerCase();
  if(!token.startsWith('#'))return entities[token]??entity;
  const code=token.startsWith('#x')?Number.parseInt(token.slice(2),16):Number(token.slice(1));
  return code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):entity;
}).replace(/\s+/g,' ').trim();
const safeDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().startsWith(value);
const clock=(hour,minute,period)=>String(Number(hour)%12+(period.toUpperCase()==='PM'?12:0)).padStart(2,'0')+':'+minute;

const verifiedBranch={
  'sequatchie-brewery':/15662\s+Rankin\s+Avenue/i,
  'cookie-jar-cafe':/1887\s+Kelly\s+Cross\s+Road/i,
};
const visibleText=html=>html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
  .replace(/<\/?(?:h[1-6]|p|div|li|br|section)\b[^>]*>/gi,'\n').split('\n').map(clean).filter(Boolean).join('\n');

function breweryHours(text){
  const result=[];
  for(const [,day,slot] of text.matchAll(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday):\s*(.+)/gi)){
    const hours=slot.match(/^\s*(\d{1,2}(?::\d{2})?\s*[AP]M)\s*[-–]\s*(\d{1,2}(?::\d{2})?\s*[AP]M)\s*$/i);
    if(hours)result.push({type:'series',kind:'business_hours',title:'Business hours',recurrence:'weekly',days:[day],startTime:hours[1],endTime:hours[2]});
    else if(/^\s*closed\s*$/i.test(slot))result.push({type:'closed_day',day});
    else if(/\b(?:summer|winter)\b/i.test(slot))result.push({type:'complex',title:day+' seasonal hours',reason:'seasonal_hours_require_dates'});
  }
  return result;
}

export function observedLinks(html,base){
  return [...html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].slice(0,400).flatMap(([,href,text])=>{
    try{
      const url=new URL(href.replaceAll('&amp;','&'),base);
      url.hash='';
      return [{href:url.href,label:clean(text).slice(0,160)}];
    }catch{return [];}
  });
}

export function observeDunlapEvent(html,url){
  const title=clean(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const match=url.pathname.match(/^\/(\d{4})\/(\d{2})\/(\d{2})\//);
  const date=match?.slice(1).join('-');
  const body=clean(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' '));
  const hours=body.match(/\b(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)\s+(?:CST|CDT|CT)\s+to\s+(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)\s+(?:CST|CDT|CT)\b/i);
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const dayLabel=match?months[Number(match[2])-1]+' '+Number(match[3])+', '+match[1]:null;
  if(!title||!safeDate(date)||!hours||!dayLabel||!body.includes(dayLabel)||!/15643 Rankin Ave/i.test(body))return null;
  const start=clock(...hours.slice(1,4)),end=clock(...hours.slice(4,7));
  if(end<=start)return null;
  return {title,venue:'15643 Rankin Ave, Dunlap, TN',date,start,end,timeZone:'America/Chicago',
    public:true,permissionVerified:true,sourceUrl:url.href};
}

const standardBodyBytes=512*1024;
const expandedBodyBytes=2*1024*1024;
const maxHtmlTags=12_000;

export async function collectReviewedWebsiteHtml(response,{expanded=false}={}){
  const maximum=expanded?expandedBodyBytes:standardBodyBytes;
  const body=await readBounded(response,maximum,{bodyLimit:maximum});
  if(body.bytes<=standardBodyBytes)return {...body,sourceBytes:body.bytes,compacted:false};

  // Bound parser work separately from the decoded response size. Discard inert
  // subtrees before the existing evidence parser sees the compacted document.
  let count=0;
  for(const _tag of body.text.matchAll(/<[a-z][a-z0-9:_-]*(?=[\s/>])/gi)){
    if(++count>maxHtmlTags)return {reason:'expanded_markup_limit',sourceBytes:body.bytes};
  }
  const document=htmlParser.parse(body.text,{comment:false,blockTextElements:{script:false,style:false,noscript:false,pre:true}});
  for(const node of document.querySelectorAll('script,style,noscript,template,svg,[hidden],[aria-hidden="true"]'))node.remove();
  // Heavy styling and application attributes do not carry schedule evidence.
  // Retain links, time metadata, and visible text inside the original structure.
  const retainedAttributes=new Set(['href','datetime']);
  for(const node of document.querySelectorAll('*')){
    if(/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\b/i.test(node.getAttribute('style')??'')){
      node.remove();
      continue;
    }
    for(const attribute of Object.keys(node.rawAttributes??{})){
      if(!retainedAttributes.has(attribute.toLowerCase()))node.removeAttribute(attribute);
    }
  }
  const text=document.toString();
  const bytes=Buffer.byteLength(text);
  if(bytes>standardBodyBytes)return {reason:'compacted_html_limit',sourceBytes:body.bytes};
  return {text,bytes,sourceBytes:body.bytes,compacted:true};
}

function matchPostalAddress(html,scope,normalize){
  const addresses=[];
  for(const block of html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)){
    if(block[1].length>32_000)continue;
    let values;
    try{values=[JSON.parse(block[1])];}catch{continue;}
    for(let n=0;values.length&&n<160;n++){
      const value=values.shift();
      if(!value||typeof value!=='object')continue;
      if(value['@type']==='PostalAddress'&&typeof value.streetAddress==='string'&&typeof value.addressLocality==='string')addresses.push(value);
      for(const part of Object.values(value))if(part&&typeof part==='object')values.push(part);
    }
  }
  return addresses.length>0&&addresses.every(address=>normalize(address.streetAddress).includes(normalize(scope.branch_address))&&
    normalize(address.addressLocality)===normalize(scope.locality));
}

export function createReviewedTransport({client,fetcher=fetch,pause=delay,expandedWebsiteHtml=false}){
  const scopes=new Map(),robots=new Map(),metrics={requests:0,bytes:0};
  function permittedUrl(scope,value){
    try{
      const url=new URL(value);
      if(url.origin!==scope.origin||url.username||url.password||url.search||url.hash||!new RegExp(scope.path_pattern).test(url.pathname))return null;
      return url;
    }catch{return null;}
  }
  async function scopeFor(job){
    if(scopes.has(job.lease))return scopes.get(job.lease);
    const answer=await client('source_scope',{lease:job.lease});
    const scope=answer.allowed?answer.source:null;
    if(scope)scopes.set(job.lease,scope);
    return scope;
  }
  async function read(job,url,robot){
    const input={url:url.href,lease:job.lease};
    let permit=await client('source_permit',input);
    if(permit.reason==='spacing'){await pause(1100);permit=await client('source_permit',input);}
    if(!permit.allowed)return {status:'held',reason:permit.reason??'worker stopped'};
    metrics.requests++;
    let outcome='failed',bytes=0;
    try{
      const response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(8000),headers:{
        'User-Agent':'WadupResearch/1.0 (supervised public evidence; wadup.app)',
        Accept:robot?'text/plain':'text/html, application/xhtml+xml',
      }});
      if(robot&&response.status===404){outcome='missing';return {status:outcome};}
      const mime=response.headers.get('content-type')??'';
      if(!response.ok||!(robot?/^text\/plain\b/i:/^(?:text\/html|application\/xhtml\+xml)\b/i).test(mime)){
        await response.body?.cancel();
        outcome='held';
        const reason=response.status>=300&&response.status<400?'redirect_requires_review':
          [401,403,451].includes(response.status)?'access_restricted':response.status===429?'source_rate_limited':
          !response.ok?'source_http_error':'unsupported_content_type';
        return {status:outcome,reason,httpStatus:response.status};
      }
      const expanded=expandedWebsiteHtml&&!robot&&job.role==='website_research';
      const body=await collectReviewedWebsiteHtml(response,{expanded});
      if(body.reason){outcome='held';return {status:outcome,reason:body.reason,sourceBytes:body.sourceBytes};}
      bytes=body.bytes;
      metrics.bytes+=bytes;
      if(!robot&&!visibleText(body.text)){
        outcome='held';
        return {status:outcome,reason:'empty_visible_page'};
      }
      outcome='checked';
      return {status:outcome,html:body.text,sourceBytes:body.sourceBytes,compacted:body.compacted};
    }catch(error){return {status:outcome,reason:/exceed|limit|budget/i.test(error.message)?'response_too_large':'source_fetch_failed'};}
    finally{await client('source_result',{id:permit.id,result:outcome,bytes});}
  }
  async function visitor(job,value){
    const scope=await scopeFor(job);
    const url=scope&&permittedUrl(scope,value);
    if(!url)return {status:'held',reason:'policy'};
    // Do not trust an origin rule borrowed from a different job's result.
    const key=job.lease+':'+url.origin;
    let rule=robots.get(key);
    if(!rule){
      rule=await read(job,new URL('/robots.txt',url),true);
      robots.set(key,rule);
    }
    if(rule.status!=='missing'&&(rule.status!=='checked'||!robotsAllows(rule.html,url)))return {status:'held',reason:'robots'};
    // This transport does not implement publisher-specific pacing.
    if(rule.status==='checked'&&/^\s*crawl-delay\s*:/im.test(rule.html))return {status:'held',reason:'robots_crawl_delay_requires_review'};
    const page=await read(job,url,false);
    if(page.status!=='checked')return page;
    const links=observedLinks(page.html,url).filter(link=>permittedUrl(scope,link.href));
    const branchVerified=scope.id==='pucketts-chattanooga'&&url.pathname.replace(/\/$/,'')==='/chattanooga'&&
      /2\s+West\s+Aquarium\s+Way/i.test(clean(page.html));
    if(branchVerified){
      // The reviewed branch calendar remains usable when the homepage only renders individual cards.
      const calendar=permittedUrl(scope,new URL('/chattanooga/music',url).href);
      if(calendar)links.unshift({href:calendar.href,label:'Full music calendar'});
    }
    const adapter=scope.id==='pucketts-chattanooga'&&/^\/chattanooga\/music\/?$/.test(url.pathname)
      ?'pucketts-chattanooga-calendar':undefined;
    const visible=clean(visibleText(page.html));
    const branchIdentity=value=>' '+value.toLowerCase().replace(/\bsaint\b/g,'st').replace(/\bave\b/g,'avenue').replace(/\brd\b/g,'road')
      .replace(/[.,]/g,' ').replace(/\s+/g,' ').trim()+' ';
    const normalized=branchIdentity(visible);
    const approvedAddress=scope.branch_address&&scope.locality
      &&normalized.includes(branchIdentity(scope.branch_address))
      &&normalized.includes(branchIdentity(scope.locality))?scope.branch_address:null;
    // Some legitimate locations place their contact address in a PostalAddress
    // object. Accept a complete reviewed match only with no conflicting address.
    const officialAddress=(scope.branch_address&&scope.locality&&!approvedAddress)?
      matchPostalAddress(page.html,scope,branchIdentity):false;
    const address=url.href===scope.url?verifiedBranch[scope.id]?.exec(visible)?.[0]:null;
    const verified=Boolean(address||approvedAddress||officialAddress);
    let document={access:'permitted',format:'html',channel:'site',body:page.html,adapter};
    if(verified&&scope.id==='sequatchie-brewery')document={...document,format:'notes',observations:breweryHours(visibleText(page.html))};
    if((verifiedBranch[scope.id]||scope.branch_address)&&!verified&&!branchVerified)document=null;
    return {status:'permitted',links,branchVerified:branchVerified||verified,html:page.html,document,address,
      sourceBytes:page.sourceBytes,compacted:page.compacted};
  }
  return {scopeFor,visitor,metrics};
}

export function observeDunlapDirectory(html,url){
  const candidates=new Map();
  for(const [,heading] of html.matchAll(/<h[123]\b[^>]*>([\s\S]*?)<\/h[123]>/gi)){
    const link=observedLinks(heading,url)[0];
    if(!link?.label)continue;
    const page=new URL(link.href);
    const path=url.pathname==='/restaurants'?/^\/restaurants\/[a-z0-9-]+\/?$/:/^\/connections\/\d+-[a-z0-9-]+\/$/;
    if(page.origin!==url.origin||page.search||!path.test(page.pathname))continue;
    if(!candidates.has(page.href))candidates.set(page.href,{name:link.label,sourceUrl:page.href});
    if(candidates.size>=25)break;
  }
  return [...candidates.values()];
}

// Route only exact directory identities with a separately approved official source.
const approvedDirectorySources=new Map([
  ['https://www.dunlapmercantile.com/restaurants/sequatchie-valley-brewing-company',
    {category:'nightlife',subcategory:'Brewery',sourceScope:'sequatchie-brewery'}],
  ['https://www.dunlapmercantile.com/restaurants/cookie-jar-cafe',
    {category:'restaurant',sourceScope:'cookie-jar-cafe'}],
]);

function directoryIntake(leads,job,scope){
  return leads.flatMap(lead=>{
    const official=approvedDirectorySources.get(lead.sourceUrl.replace(/\/$/,''));
    if(!official)return [];
    const {sourceScope,...category}=official;
    return [{area:scope.area,subject:lead.name,sourceUrl:lead.sourceUrl,role:'categorization',
      inputs:{categorization:category,website_research:{sourceScope},provenance:{discoveryPacket:job.id,directory:scope.url}}}];
  });
}

export async function acquireCommunitySource(job,transport){
  const scope=await transport.scopeFor(job);
  if(!scope)return {status:'held',reason:'source_policy_required'};
  const page=await transport.visitor(job,scope.url);
  if(page.status!=='permitted')return {status:'held',reason:page.reason??'source_unavailable'};
  if(scope.role==='venue_discovery'){
    if(!['dunlap-chamber-directory','dunlap-visitor-guide'].includes(scope.id))return {status:'held',reason:'directory_adapter_required'};
    const leads=observeDunlapDirectory(page.html,new URL(scope.url));
    const target=leads.find(lead=>lead.sourceUrl===job.input?.reviewedTarget);
    if(target)return {status:'completed',reason:'reviewed_directory_match',sourceChecked:true,sourceUrl:scope.url,target,leadCount:leads.length};
    const intake=directoryIntake(leads,job,scope);
    return {status:'held',reason:leads.length?'verify_directory_leads':'directory_no_verified_leads',
      sourceChecked:true,sourceUrl:scope.url,leads,intake};
  }
  if(scope.role==='maintenance'){
    const body=clean(page.html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' '));
    const opening=body.match(/(February\s+18,\s+2026).{0,120}Grand Opening Day/i)?.[1];
    if(!opening)return {status:'held',reason:'maintenance_change_not_verified',sourceChecked:true};
    return {status:'completed',reason:'opening_history_verified',sourceChecked:true,
      evidence:{sourceUrl:scope.url,openingDate:'2026-02-18',historical:true}};
  }
  if(scope.id==='sequatchie-byway-events'){
    const date=new URL(scope.url).pathname.match(/^\/events\/(\d{4}-\d{2}-\d{2})\/$/)?.[1];
    const detail=page.links.find(link=>/\/event\/cruise-in-toy-drive-finale\/$/.test(link.href));
    if(!safeDate(date)||!detail)return {status:'held',reason:'no_eligible_detail',sourceChecked:true};
    const found=await transport.visitor(job,detail.href);
    const body=visibleText(found.html??'');
    const dateLabel=new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
    const times=body.match(/\b(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)\s*[-–]\s*(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)\b/i);
    const title=clean(found.html?.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
    if(!title||!times||!body.includes(dateLabel)||!/15643\s+Rankin\s+Ave/i.test(body))return {status:'held',reason:'date_or_time_unverified',sourceChecked:true};
    const start=clock(...times.slice(1,4)),end=clock(...times.slice(4,7));
    if(end<=start)return {status:'held',reason:'date_or_time_unverified',sourceChecked:true};
    return {status:'completed',reason:'community_event_evidence',sourceChecked:true,hasEvents:true,events:1,
      discoveries:[{title,venue:'15643 Rankin Ave, Dunlap, TN',date,start,end,timeZone:scope.time_zone,public:true,permissionVerified:true,sourceUrl:detail.href}]};
  }
  // Reserve robots, the index and one current official detail within the
  // existing three requests per host/day. Incomplete coverage stays explicit.
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:scope.time_zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const candidates=page.links.filter(link=>{
    const m=new URL(link.href).pathname.match(/^\/(\d{4})\/(\d{2})\/(\d{2})\//);
    return m&&m.slice(1).join('-')>=today;
  });
  const unique=[...new Map(candidates.map(link=>[link.href,link])).values()];
  const selected=unique[0];
  if(!selected)return {status:'held',reason:'no_eligible_detail',sourceChecked:true,complete:false};
  const detail=await transport.visitor(job,selected.href);
  if(detail.status!=='permitted')return {status:'held',reason:detail.reason??'detail_unavailable',complete:false};
  const event=observeDunlapEvent(detail.html,new URL(selected.href));
  if(!event)return {status:'held',reason:'date_or_time_unverified',sourceChecked:true,complete:false};
  return {status:'completed',reason:'community_event_evidence',sourceChecked:true,hasEvents:true,
    complete:unique.length===1,events:1,duplicates:candidates.length-unique.length,discoveries:[event]};
}
