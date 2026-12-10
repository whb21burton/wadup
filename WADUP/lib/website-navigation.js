const fold=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

export function rankWebsiteLinks({links,location,base,allowedOrigins,lessons=[]}){
  const locality=fold(location);
  const approved=new Set(lessons.map(lesson=>lesson.strategy));
  const unique=new Map();
  for(const {label,href} of links){
    if(typeof href!=='string'||typeof label!=='string')continue;
    let url;
    try{url=new URL(href,base);}catch{continue;}
    if(!allowedOrigins.includes(url.origin)||url.protocol!=='https:'||url.username||url.password)continue;
    if(/(?:\b(?:checkout|order online|buy|gift cards?|careers|login|sign in|reservation)\b)/i.test(label))continue;
    url.hash='';
    const text=fold(label),path=fold(url.pathname);
    const exact=locality&&text===locality;
    const named=locality&&(' '+text+' '+path+' ').includes(' '+locality+' ');
    const directory=/\b(?:locations|visit|find us)\b/.test(text);
    const doc=/\b(?:menus?|events?|calendar|specials?|entertainment|hours)\b/.test(text);
    const score=exact?(approved.has('exact_branch')?120:100):named?80:
      directory?(approved.has('follow_location_menu')?60:45):doc?25:0;
    if(score>(unique.get(url.href)?.score??0))unique.set(url.href,{url:url.href,label,score});
  }
  return [...unique.values()].sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url));
}

// The supplied adapter reads approved visible pages. It owns access checks,
// redirect policy, request pacing and resource restrictions.
export async function navigateVenueWebsite({homepage,location,allowedOrigins,visit,lessons=[],maxPages=3}){
  const home=new URL(homepage);
  if(home.protocol!=='https:'||home.username||home.password||!allowedOrigins.includes(home.origin)||!Number.isInteger(maxPages)||maxPages<1||maxPages>6){
    throw Error('Choose an approved homepage and a page limit from 1 to 6.');
  }
  const started=performance.now();
  const visited=new Set();
  const paths=[];
  const frontier=[{url:home.href,label:'Homepage',score:Infinity,from:null}];
  let branch=null;
  while(frontier.length&&paths.length<maxPages){
    const next=frontier.shift();
    if(visited.has(next.url))continue;
    visited.add(next.url);
    const page=await visit(next.url);
    paths.push({url:next.url,label:next.label,from:next.from,status:page.status});
    if(page.status!=='permitted')continue;
    if(page.branchVerified===true){
      branch=next.url;
      break;
    }
    const links=rankWebsiteLinks({links:page.links??[],location,base:next.url,allowedOrigins,lessons});
    frontier.push(...links.filter(link=>!visited.has(link.url)).map(link=>({...link,from:next.url})));
    frontier.sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url));
  }
  return {home:home.href,branch,paths,elapsedMs:Math.round(performance.now()-started)};
}
