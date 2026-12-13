import {collectVenueResearch} from '../lib/fresh-website-research.js';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {acquireCommunitySource,collectReviewedWebsiteHtml,createReviewedTransport,observeDunlapEvent} from '../scripts/regional-reviewed-transport.mjs';

const origin='https://www.sequatchie.com';
const detail=origin+'/2026/12/12/512478/historic-dunlap-cruise-in-16/';
const policy={id:'dunlap-chamber',origin,url:origin+'/calendar/',path_pattern:'^/(calendar/|20[0-9]{2}/[0-9]{2}/[0-9]{2}/[0-9]+/[a-z0-9-]+/)$'};
const job={lease:'fixture'};
const page='<h1>Historic Dunlap Cruise-In</h1><p>15643 Rankin Ave</p><p>Dec 12, 2026 12:00 PM CST to 4:00 PM CST</p>';
const response=(body,type='text/html')=>new Response(body,{headers:{'content-type':type}});

test('the supervisor transport refuses a cross-origin or off-scope request before permit and fetch',async()=>{
 const actions=[];
 const worker=createReviewedTransport({client:async action=>{actions.push(action);return {allowed:true,source:policy};},fetcher:async()=>assert.fail('Must not fetch')});
 assert.equal((await worker.visitor(job,'https://elsewhere.example/calendar/')).reason,'policy');
 assert.equal((await worker.visitor(job,origin+'/admin')).reason,'policy');
 assert.deepEqual(actions,['source_scope']);
});

test('permitted detail receives a robots gate, no auth data, and accurate Central time',async()=>{
 const calls=[],ids=[];
 const worker=createReviewedTransport({
   client:async(action,data)=>{
     if(action==='source_scope')return {allowed:true,source:policy};
     if(action==='source_permit')return {allowed:true,id:data.url};
     ids.push(data);
     return {recorded:true};
   },
   fetcher:async(url,options)=>{
     calls.push(url.href);
     assert.equal(options.redirect,'manual');
     assert.equal(Object.keys(options.headers).sort().join(','),'Accept,User-Agent');
     return url.pathname==='/robots.txt'?response('User-agent: *\nAllow: /','text/plain'):response(page);
   },
 });
 const evidence=await worker.visitor(job,detail);
 assert.equal(evidence.status,'permitted');
 assert.deepEqual(calls,[origin+'/robots.txt',detail]);
 const event=observeDunlapEvent(evidence.html,new URL(detail));
 assert.deepEqual([event.date,event.start,event.end,event.timeZone],['2026-12-12','12:00','16:00','America/Chicago']);
 assert.equal(worker.metrics.requests,2);
 assert.equal(ids.length,2);
});

test('robots denial and an OFF reservation both prevent venue requests',async()=>{
 let n=0;
 const worker=createReviewedTransport({client:async action=>action==='source_scope'?{allowed:true,source:policy}:{allowed:true,id:'robots'},
  fetcher:async()=>{n++;return response('User-agent: *\nDisallow: /2026','text/plain');}});
 assert.equal((await worker.visitor(job,detail)).reason,'robots');
 assert.equal(n,1);
 const stopped=createReviewedTransport({client:async action=>action==='source_scope'?{allowed:true,source:policy}:{stopped:true},
  fetcher:async()=>assert.fail('An OFF request must not reach the source')});
 assert.equal((await stopped.visitor(job,detail)).status,'held');
});

test('community extraction holds incorrect date, unknown timezone, or private details',()=>{
 assert.equal(observeDunlapEvent(page.replace('Dec 12','Dec 13'),new URL(detail)),null);
 assert.equal(observeDunlapEvent(page.replaceAll('CST','EST'),new URL(detail)),null);
 assert.equal(observeDunlapEvent(page.replace('15643 Rankin Ave','No address'),new URL(detail)),null);
});

test('scoped calendar adapter recovers five reference slots from explicit venue-local times',async()=>{
  const origin='https://www.puckettsrestaurant.com';
  const branch=origin+'/chattanooga', calendar=branch+'/music';
  const scope={id:'pucketts-chattanooga',origin,url:origin+'/',path_pattern:'^/chattanooga(?:/music(?:/[-a-z]+)?)?$'};
  const shows=[['Jason Lyles Duo','11'],['Justin &amp; Tab','12'],['The Briars','18'],['Jessamyn Rains','19'],['Josh Driver','26']];
  const row=(name,day,address='2 West Aquarium Way',start='7:30 PM')=>'<article class="eventlist-event"><a class="eventlist-title-link">'+name+
    ' - 12.'+day+'.26</a><time datetime="2026-12-'+day+'" class="event-time-localized-start">'+start+'</time>'+
    '<time class="event-time-localized-end" datetime="2026-12-'+day+'">9:00 PM</time><span>'+address+
    '</span><a href="https://www.yelp.com/dining">Reservations</a></article>';
  const fixture=shows.map(([title,day])=>row(title,day)).join('')+
    row('The Briars','18')+row('Wrong Branch','16','Nashville')+row('Past Event','05')+row('Incomplete','20','2 West Aquarium Way','TBA');
  const transport=createReviewedTransport({
    client:async(action,data)=>action==='source_scope'?{allowed:true,source:scope}:{allowed:true,id:data.url},
    fetcher:async url=>url.pathname==='/robots.txt'?response('User-agent: *\nAllow: /','text/plain'):
      response(url.href===branch?'<p>2 West Aquarium Way</p><a href="/chattanooga/music/alex-christy">Jan 2</a>':fixture),
  });
  const result=await collectVenueResearch({homepage:branch,location:'Chattanooga',allowedOrigins:[origin],maxPages:2,
    checkedOn:'2026-12-11',visit:url=>transport.visitor(job,url),venue:{id:'pucketts-chattanooga',timeZone:'America/New_York',officialHosts:['www.puckettsrestaurant.com']}});
  assert.deepEqual(result.findings.events.map(item=>[item.title,item.date,item.time,item.endInstant,item.ticketUrl]),
    shows.map(([name,day])=>[name.replace('&amp;','&'),'2026-12-'+day,'19:30','2026-12-'+String(Number(day)+1).padStart(2,'0')+'T02:00:00.000Z',null]));
  assert.equal(result.findings.suppressedDuplicates,1);
  assert.equal(transport.metrics.requests,3);
  assert.equal(result.findings.holds[0].title,'Incomplete');
  const nextDay=await collectVenueResearch({homepage:branch,location:'Chattanooga',allowedOrigins:[origin],maxPages:2,
    checkedOn:'2026-12-12',visit:url=>transport.visitor(job,url),venue:{id:'pucketts-chattanooga',timeZone:'America/New_York',officialHosts:['www.puckettsrestaurant.com']}});
  assert.deepEqual(nextDay.findings.events.map(item=>item.date),['2026-12-12','2026-12-18','2026-12-19','2026-12-26']);
  assert.deepEqual(result.paths.map(item=>item.url),[branch,calendar]);
  assert.equal(transport.metrics.requests,5);
});

test('scoped discovery parses only bounded local detail links and leaves them private for verification',async()=>{
  const scope={...policy,id:'dunlap-chamber-directory',role:'venue_discovery',url:origin+'/directory/',path_pattern:'^/directory/$'};
  const dir='<h3><a href="/connections/51477-sequatchie-valley-brewing-co/">Sequatchie Valley Brewing Co.</a></h3>'+
    '<h3><a href="/connections/51477-sequatchie-valley-brewing-co/">Same link again</a></h3>'+
    '<h3><a href="https://unreviewed.example/connections/246-unapproved/">Ignore</a></h3>';
  const urls=[];
  const transport=createReviewedTransport({
    client:async(action,data)=>action==='source_scope'?{allowed:true,source:scope}:{allowed:true,id:data.url},
    fetcher:async url=>{urls.push(url.href);return url.pathname==='/robots.txt'?response('User-agent: *\nAllow: /','text/plain'):response(dir);},
  });
  const result=await acquireCommunitySource(job,transport);
  assert.equal(result.status,'held');
  assert.equal(result.reason,'verify_directory_leads');
  assert.equal(result.leads.length,1);
 assert.equal(result.leads[0].name,'Sequatchie Valley Brewing Co.');
  assert.equal(result.leads[0].sourceUrl,origin+'/connections/51477-sequatchie-valley-brewing-co/');
  assert.deepEqual(urls,[origin+'/robots.txt',scope.url]);
});


test('Byway event uses the dated index and explicit Central showtimes, and decodes the title',async()=>{
 const origin='https://sequatchievalleyscenicbyway.com';
 const scope={id:'sequatchie-byway-events',role:'local_events',url:origin+'/events/2026-12-12/',time_zone:'America/Chicago'};
 const href=origin+'/event/cruise-in-toy-drive-finale/';
 const html='<h1>Cruise-In Toy Drive &#038; Finale</h1><p>December 12</p><p>12:00 pm - 4:00 pm</p><p>15643 Rankin Ave</p>';
 const result=await acquireCommunitySource({input:{}},{
   scopeFor:async()=>scope,
   visitor:async(job,url)=>url===scope.url?{status:'permitted',links:[{href}]}:{status:'permitted',html},
 });
 assert.equal(result.status,'completed');
 assert.deepEqual(result.discoveries.map(({title,date,start,end,timeZone})=>[title,date,start,end,timeZone]),
   [['Cruise-In Toy Drive & Finale','2026-12-12','12:00','16:00','America/Chicago']]);
});


test('weekday closures retain evidence without publishing conflicting open hours',async()=>{
 const origin='https://www.svbrewco.com',scope={id:'sequatchie-brewery',origin,url:origin+'/',path_pattern:'^/$'};
 const website='<p>15662 Rankin Avenue</p><p>Monday: 4PM-8PM</p><p>Wednesday: Closed</p>';
 const transport=createReviewedTransport({
   client:async(action,data)=>action==='source_scope'?{allowed:true,source:scope}:{allowed:true,id:data.url},
   fetcher:async url=>url.pathname==='/robots.txt'?response('User-agent: *\nAllow: /','text/plain'):response(website),
 });
 const options={homepage:scope.url,location:'Dunlap',allowedOrigins:[origin],maxPages:1,checkedOn:'2026-12-11',
   venue:{id:scope.id,timeZone:'America/Chicago',officialHosts:['www.svbrewco.com']}};
 const results=await collectVenueResearch({...options,visit:url=>transport.visitor(job,url)});
 assert.deepEqual(results.findings.closedDays.map(item=>[item.day,item.evidence.url]),[['wed',scope.url]]);
 const conflict=await collectVenueResearch({...options,visit:async()=>({status:'permitted',branchVerified:true,document:{
   format:'notes',channel:'site',access:'permitted',observations:[
     {type:'closed_day',day:'wed'},
     {type:'series',kind:'business_hours',title:'Business hours',recurrence:'weekly',days:['tue','wed'],startTime:'4 PM',endTime:'8 PM'},
   ],
 }})});
 assert.deepEqual(conflict.findings.closedDays,[]);
 assert.deepEqual(conflict.findings.series[0].days,['tue']);
 assert.equal(conflict.findings.holds[0].reason,'conflicting_closed_day');
});

test('unusable public pages produce explicit outcomes and never follow redirects or retry',async()=>{
 const cases=[
   [()=>new Response(null,{status:301,headers:{location:'https://elsewhere.example/'}}),'redirect_requires_review'],
   [()=>new Response(null,{status:403}),'access_restricted'],
   [()=>new Response(null,{status:429}),'source_rate_limited'],
   [()=>response('<script>document.write("Wait")</script>'),'empty_visible_page'],
   [()=>response('data','application/pdf'),'unsupported_content_type'],
 ];
 for(const [make,reason] of cases){
   const calls=[];
   const transport=createReviewedTransport({
     client:async(action,data)=>action==='source_scope'?{allowed:true,source:policy}:{allowed:true,id:data.url},
     fetcher:async url=>{calls.push(url.href);return url.pathname==='/robots.txt'?response('User-agent: *\nAllow: /','text/plain'):make();},
   });
   const result=await transport.visitor(job,detail);
   assert.equal(result.status,'held');
   assert.equal(result.reason,reason);
   assert.deepEqual(calls,[origin+'/robots.txt',detail]);
 }
});

test('directory builds one private batch for exact approved sources and keeps unmatched names as leads',async()=>{
 const origin='https://www.dunlapmercantile.com',url=origin+'/restaurants';
 const listings=['cookie-jar-cafe','sequatchie-valley-brewing-company','same-name-unreviewed'].map(name=>
   '<h2><a href="/restaurants/'+name+'">'+name+'</a></h2>').join('');
 const result=await acquireCommunitySource({id:123,input:{}},{
   scopeFor:async()=>({id:'dunlap-visitor-guide',role:'venue_discovery',area:'dunlap',url}),
   visitor:async()=>({status:'permitted',html:listings+listings}),
 });
 assert.equal(result.leads.length,3);
 assert.deepEqual(result.intake.map(packet=>[packet.role,packet.inputs.website_research.sourceScope,packet.inputs.provenance.discoveryPacket]),
   [['categorization','cookie-jar-cafe',123],['categorization','sequatchie-brewery',123]]);
});

test('linked profile extraction requires the reviewed street and locality on the approved page',async()=>{
  const scope={id:'woodshop',url:origin+'/',origin,path_pattern:'^/(about)?$',branch_address:'5500 Saint Elmo',locality:'Chattanooga'};
  const transport=createReviewedTransport({
    client:async(action,data)=>action==='source_scope'?{allowed:true,source:scope}:{allowed:true,id:data.url},
    fetcher:async url=>url.pathname==='/robots.txt'?response('User-agent: *\nAllow: /','text/plain'):
      response(url.pathname==='/about'?'<p>5500 St. Elmo Ave, Chattanooga</p>':'<p>5500 St. Elmo Ave, Nashville</p>'),
  });
  assert.equal((await transport.visitor(job,scope.url)).document,null);
  const scoped=await transport.visitor(job,origin+'/about');
  assert.equal(scoped.branchVerified,true);
  assert.equal(scoped.address,null);
  assert.equal(scoped.document.access,'permitted');
});

test('an advertised robots crawl delay holds before any body request',async()=>{
  const urls=[];
  const transport=createReviewedTransport({
    client:async(action,data)=>action==='source_scope'?{allowed:true,source:policy}:{allowed:true,id:data.url},
    fetcher:async url=>{
      urls.push(url.pathname);
      return response('User-agent: *\nAllow: /\nCrawl-delay: 10','text/plain');
    },
  });
  const result=await transport.visitor(job,policy.url);
  assert.equal(result.reason,'robots_crawl_delay_requires_review');
  assert.deepEqual(urls,['/robots.txt']);
});

test('approved expanded collection compacts a large HTML page and preserves visible schedule evidence',async()=>{
 const html='<html><body><script>'+('x'.repeat(720_000))+'</script><!-- Fake concert at 9 PM -->'+
  '<template><p>Unpublished event</p></template><main><h1>Venue calendar</h1><p>Saturday at 8 PM</p>'+
  '<a href="/calendar/">See the complete calendar</a><p>10 Bluff View Ave., Chattanooga</p></main></body></html>';
 await assert.rejects(collectReviewedWebsiteHtml(response(html)),/exceeded/);
 const compact=await collectReviewedWebsiteHtml(response(html),{expanded:true});
 assert.equal(compact.sourceBytes,Buffer.byteLength(html));
 assert.ok(compact.bytes<300);
 assert.ok(compact.compacted);
 assert.match(compact.text,/Saturday at 8 PM/);
 assert.ok(compact.text.includes('href="/calendar/"'));
 assert.doesNotMatch(compact.text,/Unpublished event|Fake concert|xxxxxx/);
 await assert.rejects(collectReviewedWebsiteHtml(response('x'.repeat(2*1024*1024+1)),{expanded:true}),/exceeded/);
 const excessiveMarkup='<script>'+('x'.repeat(530_000))+'</script>'+('<p>one</p>'.repeat(12_001));
 assert.equal((await collectReviewedWebsiteHtml(response(excessiveMarkup),{expanded:true})).reason,'expanded_markup_limit');
 assert.equal((await collectReviewedWebsiteHtml(response('<p>'+('x'.repeat(530_000))+'</p>'),{expanded:true})).reason,'compacted_html_limit');

 const receipts=[];
 const worker=createReviewedTransport({expandedWebsiteHtml:true,client:async(action,data)=>{
  if(action==='source_scope')return {allowed:true,source:{...policy,branch_address:'10 Bluff View Avenue',locality:'Chattanooga'}};
  if(action==='source_permit')return {allowed:true,id:data.url};
  receipts.push(data);return {recorded:true};
 },fetcher:async url=>url.pathname==='/robots.txt'?response('User-agent: *\nAllow: /','text/plain'):response(html)});
 const acquired=await worker.visitor({...job,role:'website_research'},policy.url);
 assert.equal(acquired.branchVerified,true);
 assert.equal(acquired.sourceBytes,Buffer.byteLength(html));
 assert.equal(receipts.at(-1).bytes,compact.bytes);
});

test('structured branch evidence requires the reviewed street, locality, and no conflicting address',async()=>{
 const checked={...policy,branch_address:'10 Bluff View Avenue',locality:'Chattanooga'};
 const postal=place=>({ '@type':'PostalAddress',streetAddress:'10 Bluff View Ave.',addressLocality:place });
 const testPage=async addresses=>{
  const worker=createReviewedTransport({client:async(action,data)=>action==='source_scope'?{allowed:true,source:checked}:{allowed:true,id:data.url},
   fetcher:async url=>url.pathname==='/robots.txt'?response('User-agent: *\nAllow: /','text/plain'):
    response('<main><div>Friday 7–9 PM</div></main><script type="application/ld+json">'+JSON.stringify(addresses)+'</script>')});
  return (await worker.visitor(job,policy.url)).branchVerified;
 };
 assert.equal(await testPage([postal('Chattanooga')]),true);
 assert.equal(await testPage([postal('Chattanooga'),postal('Nashville')]),false);
 assert.equal(await testPage([postal('Nashville')]),false);
});

test('large inline styling is discarded without losing schedule links, times or headings',async()=>{
 const attr='x'.repeat(140);
 const noise=('<span class="demo" style="'+attr+'" data-irrelevant="'+attr+'"></span>').repeat(2300);
 const html='<main><h2>Calendar</h2>'+noise+'<p><time datetime="2026-12-15T17:00:00-05:00">5 PM</time> <a href="/events/observed">Details</a></p></main>';
 const body=await collectReviewedWebsiteHtml(new Response(html),{expanded:true});
 assert.ok(body.sourceBytes>512*1024);
 assert.ok(body.bytes<512*1024);
 assert.match(body.text,/<h2>Calendar<\/h2>/);
 assert.match(body.text,/datetime="2026-12-15T17:00:00-05:00"/);
 assert.match(body.text,/href="\/events\/observed"/);
 assert.doesNotMatch(body.text,/data-irrelevant|style=/);
});
