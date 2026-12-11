import {collectVenueResearch} from '../lib/fresh-website-research.js';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {acquireCommunitySource,createReviewedTransport,observeDunlapEvent} from '../scripts/regional-reviewed-transport.mjs';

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
      response(url.href===branch?'<p>2 West Aquarium Way</p><a href="/chattanooga/music">View Full Calendar</a>':fixture),
  });
  const result=await collectVenueResearch({homepage:branch,location:'Chattanooga',allowedOrigins:[origin],maxPages:2,
    checkedOn:'2026-12-11',visit:url=>transport.visitor(job,url),venue:{id:'pucketts-chattanooga',timeZone:'America/New_York',officialHosts:['www.puckettsrestaurant.com']}});
  assert.deepEqual(result.findings.events.map(item=>[item.title,item.date,item.time,item.endInstant,item.ticketUrl]),
    shows.map(([name,day])=>[name.replace('&amp;','&'),'2026-12-'+day,'19:30','2026-12-'+String(Number(day)+1).padStart(2,'0')+'T02:00:00.000Z',null]));
  assert.equal(result.findings.suppressedDuplicates,1);
  assert.equal(result.findings.holds[0].title,'Incomplete');
  assert.deepEqual(result.paths.map(item=>item.url),[branch,calendar]);
  assert.equal(transport.metrics.requests,3);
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
