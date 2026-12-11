import {setTimeout as delay} from 'node:timers/promises';
import {readBounded,robotsAllows} from './venue-research.mjs';

const entities={amp:'&',nbsp:' ',quot:'"',apos:"'",lt:'<',gt:'>'};
const clean=value=>String(value??'').replace(/<[^>]+>/g,' ').replace(/&([a-z]+);/gi,(entity,key)=>entities[key]??entity).replace(/\s+/g,' ').trim();
const safeDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().startsWith(value);
const clock=(hour,minute,period)=>String(Number(hour)%12+(period.toUpperCase()==='PM'?12:0)).padStart(2,'0')+':'+minute;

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

export function createReviewedTransport({client,fetcher=fetch,pause=delay}){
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
        return {status:outcome};
      }
      const body=await readBounded(response,524288);
      bytes=body.bytes;
      metrics.bytes+=bytes;
      outcome='checked';
      return {status:outcome,html:body.text};
    }catch{return {status:outcome};}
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
    const page=await read(job,url,false);
    if(page.status!=='checked')return page;
    const links=observedLinks(page.html,url).filter(link=>permittedUrl(scope,link.href));
    const branchVerified=scope.id==='pucketts-chattanooga'&&url.pathname.replace(/\/$/,'')==='/chattanooga'&&
      /2\s+West\s+Aquarium\s+Way/i.test(clean(page.html));
    const adapter=scope.id==='pucketts-chattanooga'&&/^\/chattanooga\/music\/?$/.test(url.pathname)
      ?'pucketts-chattanooga-calendar':undefined;
    return {status:'permitted',links,branchVerified,html:page.html,document:{access:'permitted',format:'html',channel:'site',body:page.html,adapter}};
  }
  return {scopeFor,visitor,metrics};
}

export function observeDunlapDirectory(html,url){
  const candidates=new Map();
  for(const [,heading] of html.matchAll(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/gi)){
    const link=observedLinks(heading,url)[0];
    if(!link?.label)continue;
    const page=new URL(link.href);
    if(page.origin!==url.origin||page.search||!/^\/connections\/\d+-[a-z0-9-]+\/$/.test(page.pathname))continue;
    candidates.set(page.href,{name:link.label,sourceUrl:page.href});
    if(candidates.size>=25)break;
  }
  return [...candidates.values()];
}

export async function acquireCommunitySource(job,transport){
  const scope=await transport.scopeFor(job);
  if(!scope)return {status:'held',reason:'source_policy_required'};
  const page=await transport.visitor(job,scope.url);
  if(page.status!=='permitted')return {status:'held',reason:page.reason??'source_unavailable'};
  if(scope.role==='venue_discovery'){
    if(scope.id!=='dunlap-chamber-directory')return {status:'held',reason:'directory_adapter_required'};
    const leads=observeDunlapDirectory(page.html,new URL(scope.url));
    return {status:'held',reason:leads.length?'verify_directory_leads':'directory_no_verified_leads',
      sourceChecked:true,sourceUrl:scope.url,leads};
  }
  if(scope.role==='maintenance'){
    const body=clean(page.html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' '));
    const opening=body.match(/(February\s+18,\s+2026).{0,120}Grand Opening Day/i)?.[1];
    if(!opening)return {status:'held',reason:'maintenance_change_not_verified',sourceChecked:true};
    return {status:'completed',reason:'opening_history_verified',sourceChecked:true,
      evidence:{sourceUrl:scope.url,openingDate:'2026-02-18',historical:true}};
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
