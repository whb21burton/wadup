import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createReviewedTransport,observeDunlapEvent} from '../scripts/regional-reviewed-transport.mjs';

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
