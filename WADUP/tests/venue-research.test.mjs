import test from 'node:test';
import assert from 'node:assert/strict';
import {robotsAllows,runManual} from '../scripts/venue-research.mjs';

const venue='00000000-4000-4000-8000-000000000001';
const source='https://example.org/location';
const now=new Date('2026-12-09T16:00:00Z');
const job=(kind,index=1)=>({id:'00000000-4000-4000-8001-00000000000'+index,lease:'00000000-4000-4000-8002-00000000000'+index,
  venue_id:venue,name:'Fixture Venue',kind,sources:[source],expires_at:'2026-12-09T17:00:00Z'});
const packet=(...jobs)=>({version:1,project:'abershsbvasnmexgaeje',mode:'manual',jobs});
const policy={sources:[{url:source,venueId:venue,kinds:['identity','hot_deal','hours','freshness'],license:'Public facts for review',permissionNote:'Fixture'}]};
const html='<script type="application/ld+json">'+JSON.stringify({'@type':'Restaurant',name:'Fixture Venue',
  address:{streetAddress:'100 Fixture St'},telephone:'423-555-0123',
  makesOffer:{name:'Fixture offer',price:'10',priceCurrency:'USD'},
  openingHoursSpecification:{dayOfWeek:['Monday'],opens:'16:00',closes:'21:00'}})+'</script>';
const response=(body,type='text/plain')=>new Response(body,{headers:{'content-type':type}});

test('robots uses the matching agent and longest path rule',()=>{
  const rules='User-agent: *\nDisallow: /private\nUser-agent: WadupResearch\nDisallow: /\nAllow: /location$';
  assert.equal(robotsAllows(rules,new URL(source)),true);
  assert.equal(robotsAllows(rules,new URL(source+'/other')),false);
});

test('one read serves separate field work, repeat uses cooldown, and a Hot Deal stays held',async()=>{
  const ledger={requests:[]};
  const calls=[];
  const fetcher=async url=>{calls.push(url.href);return url.pathname==='/robots.txt'
    ?response('User-agent: *\nAllow: /'):response(html,'text/html');};
  const input=packet(job('identity'),job('hours',2),job('hot_deal',3));
  const first=await runManual(input,policy,ledger,{now,fetcher});
  assert.deepEqual(first.results.map(x=>x.status),['completed','completed','held']);
  assert.ok(first.results[2].evidence[0].facts.some(f=>f.field==='offerLead'));
  assert.equal(first.results[0].evidence[0].facts.find(f=>f.field==='address').value,'100 Fixture St');
  assert.equal(first.results[1].evidence[0].facts[0].field,'openingHours');
  assert.deepEqual(calls,['https://example.org/robots.txt',source]);
  const repeat=await runManual(input,policy,ledger,{now,fetcher});
  assert.deepEqual(repeat.results.map(x=>x.status),['held','held','held']);
  assert.equal(repeat.metrics.requests,0);
});

test('unknown sources, expired packets, and robots restrictions fail closed',async()=>{
  const ledger={requests:[]};
  const seen=[];
  const fetcher=async url=>{seen.push(url.href);return response('User-agent: *\nDisallow: /location');};
  const changed={...job('identity'),sources:['https://unlisted.example.org/location']};
  assert.equal((await runManual(packet(changed),policy,ledger,{now,fetcher})).results[0].status,'held');
  assert.deepEqual(seen,[]);
  await assert.rejects(()=>runManual(packet({...job('identity'),expires_at:'2026-12-09T15:00:00Z'}),policy,ledger,{now,fetcher}),/expired/);
  const result=await runManual(packet(job('identity')),policy,ledger,{now,fetcher});
  assert.equal(result.results[0].status,'held');
  assert.deepEqual(seen,['https://example.org/robots.txt']);
});

test('store request cap counts body requests and fails redirected pages without following',async()=>{
  const ledger={requests:[
    {url:'https://example.org/date-one',host:'example.org',at:now.toISOString(),kind:'source',state:'checked'},
    {url:'https://example.org/date-two',host:'example.org',at:now.toISOString(),kind:'source',state:'checked'},
  ]};
  const seen=[];
  const limited=await runManual(packet(job('identity')),policy,ledger,{now,fetcher:async(url)=>{
    seen.push(url.href);return response('User-agent: *\nAllow: /');
  }});
  assert.equal(limited.results[0].status,'held');
  assert.deepEqual(seen,['https://example.org/robots.txt']);
  let sourceFetches=0;
  const redirected=await runManual(packet(job('identity')),policy,{requests:[]},{now,fetcher:async(url,options)=>{
    if(url.pathname==='/robots.txt')return response('User-agent: *\nAllow: /');
    sourceFetches++;assert.equal(options.redirect,'manual');
    return new Response('',{status:302,headers:{location:'https://unapproved.example.org/new'}});
  }});
  assert.equal(sourceFetches,1);
  assert.equal(redirected.results[0].status,'held');
});
test('a temporary packet limit does not cache a denial for a later packet',async()=>{
  const ledger={requests:[]},cache={robots:new Map(),bodies:new Map()};
  const seen=[];
  const fetcher=async url=>{
    seen.push(url.href);
    return url.pathname==='/robots.txt'?response('User-agent: *\nAllow: /'):response(html,'text/html');
  };
  const input=packet(job('identity'));
  const early=await runManual(input,policy,ledger,{now,fetcher,cache,permit:async()=>({reason:'budget'})});
  assert.equal(early.results[0].status,'held');
  assert.equal(cache.robots.size,0);
  const late=await runManual(input,policy,ledger,{now,fetcher,cache,permit:async()=>({id:'permit'})});
  assert.equal(late.results[0].status,'completed');
  assert.deepEqual(seen,['https://example.org/robots.txt',source]);
});
