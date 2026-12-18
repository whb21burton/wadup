import { ticketDestination } from './ticket-quality.js';
// A provider ID in navigation/footer text is not evidence for a different event card.
export function boundTicket(body,expected,row){
  const matches=[];
  function walk(node){
    if(Array.isArray(node)){node.forEach(walk);return;}
    if(!node||typeof node!=='object')return;
    if([node['@type']].flat().some(x=>typeof x==='string'&&/Event$/.test(x))){
      const direct=[node.url,node['@id'],...[node.offers].flat().map(o=>o?.url)]
        .map(ticketDestination).filter(Boolean);
      const equal=value=>value===expected;
      if(direct.some(equal)){
        const when=String(node.startDate??'');
        const name=s=>String(s??'').normalize('NFKD').toLowerCase().replace(/&amp;/g,'&').replace(/[^a-z0-9]/g,'');
        matches.push(direct.every(equal)&&!!node.name&&
          (!(row.date_str||row.dateStr)||when.slice(0,10)===(row.date_str||row.dateStr))&&
          (!(row.time_str||row.timeStr)||when.slice(11,16)===(row.time_str||row.timeStr).slice(0,5))&&
          (!row.name||name(row.name)===name(node.name))&&
          (!node.eventStatus||/EventScheduled$/.test(node.eventStatus)));
      }
      return;
    }
    Object.values(node).forEach(walk);
  }
  for(const script of body.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{walk(JSON.parse(script[1]));}catch{return false;}
  }
  return matches.length>0&&matches.every(Boolean);
}
export async function verifyTicket(row, previous, fetchPage = fetch) {
  const url=ticketDestination(row.url);
  if (!url) return null;
  if (previous?.url===url && Date.parse(previous.expires_at)>Date.now()) return previous;
  let status='unknown', reason='unconfirmed', failures=0;
  try {
    const response=await fetchPage(url,{redirect:'manual',signal:AbortSignal.timeout(4500),headers:{Accept:'text/html'}});
    reason='HTTP '+response.status;
    if ([404,410].includes(response.status)) {
      failures=previous?.url===url ? (previous.failures||0)+1 : 1;
      if(failures>=2) status='dead';
    } else if(response.redirected||[301,302,303,307,308].includes(response.status)) {
      reason='unverified redirect';await response.body?.cancel();
    } else if(response.ok) {
      const body=(await response.text()).slice(0,500000);
      if (/page not found|event not found|access denied|captcha/i.test(body)) reason='ambiguous page';
      else if(boundTicket(body,url,row))status='working';
      else reason='unverified performance identity';
    }
  } catch { reason='network or timeout'; }
  if(status==='unknown' && previous?.url===url && previous.status==='dead') {
    return {...previous,reason:`Previously confirmed dead; latest check ${reason}`,checked_at:new Date().toISOString(),expires_at:new Date(Date.now()+2*3600000).toISOString()};
  }
  return {url,status,reason,failures,checked_at:new Date().toISOString(),expires_at:new Date(Date.now()+(status==='unknown'?2:24)*3600000).toISOString()};
}
