const fold=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

export function rankWebsiteLinks({links,location,base,allowedOrigins,lessons=[],branchVerified=false}){
  const locality=fold(location);
  const approved=new Set(lessons.map(lesson=>lesson.strategy));
  const unique=new Map();
  for(const {label,href,channel} of links){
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
    const content=text+' '+path;
    const isCalendar=/\b(?:schedule|calendar|music|shows?|entertainment|events?)\b/.test(content);
    const isSpecial=/\b(?:specials?|happy hour)\b/.test(content);
    const isFaq=/\bfaq\b/.test(content);
    const isServiceHours=/\b(?:box office|kitchen|phone|tickets?|holiday)\b/.test(content);
    const venueHours=!isServiceHours && /^(?:hours|business hours|opening hours|operating hours|hours and location|hours location)$/.test(text);
    const section=url.pathname.split('/').filter(Boolean).at(-1)??'';
    const calendarLabel=/^(?:(?:view|see) )?(?:(?:full|upcoming|all) )?(?:(?:live|concert|event|music|entertainment) )?(?:events|shows|concerts|calendar|schedule)(?: (?:calendar|schedule))?$/.test(text);
    const calendarPath=/^(?:-?events|all-events|shows|concerts|calendar|schedule|music|live-music|(?:concert|music|event|entertainment)-(?:calendar|schedule))$/i.test(section)
      || /\/(?:events|calendar)\/(?:list|month|week)\/?$/i.test(url.pathname);
    const venueSpecials=/^(?:all |weekly |daily )?(?:specials|happy hours?)$/.test(text);
    const scopedScore=calendarLabel||calendarPath?110:venueSpecials?105:isCalendar?95:isSpecial?90:isFaq&&approved.has('check_faq')?85:
      approved.has('check_linked_documents')&&/\.pdf$/i.test(url.pathname)?80:
      approved.has('check_embeds')&&channel==='embedded'?75:venueHours?70:0;
    const score=branchVerified?scopedScore:exact?(approved.has('exact_branch')?120:100):named?80:
      directory?(approved.has('follow_location_menu')?60:45):doc?25:0;
    if(score>(unique.get(url.href)?.score??0))unique.set(url.href,{url:url.href,label,score,channel:channel??'html'});
  }
  return [...unique.values()].sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url));
}

// The supplied adapter reads approved visible pages. It owns access checks,
// redirect policy, request pacing and resource restrictions.
export async function navigateVenueWebsite({homepage,location,allowedOrigins,visit,lessons=[],maxPages=3,collectAfterBranch=false}){
  const home=new URL(homepage);
  if(home.protocol!=='https:'||home.username||home.password||!allowedOrigins.includes(home.origin)||!Number.isInteger(maxPages)||maxPages<1||maxPages>6){
    throw Error('Choose an approved homepage and a page limit from 1 to 6.');
  }
  const started=performance.now();
  const visited=new Set();
  const paths=[];
  const documents=[];
  const frontier=[{url:home.href,label:'Homepage',score:Infinity,from:null}];
  let branch=null;
  while(frontier.length&&paths.length<maxPages){
    const next=frontier.shift();
    if(visited.has(next.url))continue;
    visited.add(next.url);
    const page=await visit(next.url,{phase:branch?'research':'identity',channel:next.channel??'html'});
    paths.push({url:next.url,label:next.label,from:next.from,status:page.status,...(page.reason?{reason:page.reason}:{})});
    if(page.status!=='permitted')continue;
    if(page.branchVerified===true&&!branch){
      branch=next.url;
      if(!collectAfterBranch)break;
      // Do not follow other branches left in the identity-phase frontier.
      frontier.length=0;
    }
    if(branch&&page.document)documents.push({url:next.url,channel:next.channel??'html',document:page.document});
    const links=rankWebsiteLinks({links:page.links??[],location,base:next.url,allowedOrigins,lessons,branchVerified:!!branch});
    frontier.push(...links.filter(link=>!visited.has(link.url)).map(link=>({...link,from:next.url})));
    frontier.sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url));
  }
  return {home:home.href,branch,paths,documents,elapsedMs:Math.round(performance.now()-started)};
}
