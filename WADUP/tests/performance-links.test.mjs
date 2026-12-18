import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fetchSongbirdsEvents} from '../lib/songbirdsEvents.mjs';
import {displayDestination,resolveSlots} from '../lib/performance-links.mjs';
import {fetchOfficialSchedule} from '../lib/venue-schedule-fetch.js';
import {parseSignalSchedule} from '../lib/venue-schedule.js';

const id='chattanooga-songbirds';
const ticket='https://eventim.us/gyasi27';
const cold={status:'publish',timezone:'America/New_York',all_day:false,title:'The Cold Stares',
  start_date:'2027-01-15 19:00:00',url:'https://venue.songbirds.org/event/thecoldstares27/',website:ticket};
const good='https://eventim.us/thecoldstares27';
const run=events=>fetchSongbirdsEvents(id, async (_url,opts)=>{
  assert.equal(opts.redirect,'error');
  return Response.json({total_pages:1,events});
},new Date('2026-12-18T11:00:00Z'));

test('retained slot + erroneous destination, including an isolated first page',async()=>{
  for(const events of [[cold],[cold,{...cold,title:'Gyasi',start_date:'2027-03-06 19:00:00',url:'https://venue.songbirds.org/event/gyasi27/'}]]){
    const rows=await run(events);
    assert.equal(rows[0].officialUrl,null);
    assert.ok(rows[0].ticketHold);
    if(rows[1])assert.equal(rows[1].officialUrl,ticket);
  }
  assert.equal(displayDestination(id,cold.title,'2027-01-15',ticket),null);
  assert.equal((await run([{...cold,website:good}]))[0].officialUrl,good);
  for(const website of ['https://bit.ly/Example',good+'?redirect=elsewhere',good.replace('27','26')])
    assert.equal((await run([{...cold,website}]))[0].officialUrl,null);
});
test('conflicting repetitions never pick the newest and a repeated one-time URL is held',async()=>{
  const corrected={...cold,website:good};
  for(const events of [[cold,corrected],[corrected,cold]])assert.ok((await run(events))[0].ticketHold);
  const two=await run([corrected,{...corrected,start_date:'2027-01-15 21:00:00'}]);
  assert.equal(two.length,2);
  assert.ok(two.every(r=>r.ticketHold));
  assert.ok(resolveSlots(two).every(r=>r.ticketHold));
});
test('only scoped HTTPS slash canonicalization, never a second hop',async()=>{
  for(const target of ['/shows/','/other','//evil.example/shows/','http://www.thesignaltn.com/shows/',
    '/shows/?next=https://other.example/','/shows','https://u@www.thesignaltn.com/shows/']){
    const calls=[];
    const result=await fetchOfficialSchedule('chattanooga-the-signal',async (url,opts)=>{
      calls.push(url);assert.equal(opts.redirect,'manual');
      return new Response(null,{status:301,headers:{location:target}});
    });
    assert.equal(calls.length,target==='/shows/'?2:1);
    assert.equal(result.reason,'HTTP 301');
  }
});
test('nested/malformed Signal card cannot take the next card ticket',()=>{
  const nested='<article class="eventlist-event"><a href="/tickets/wrong" class="eventlist-title-link">Wrong</a>'+
    '<article class="eventlist-event"><a href="/tickets/right" class="eventlist-title-link">Right</a>'+
    '<time class="event-time-localized" datetime="2027-02-01">9:00 PM</time></article>';
  assert.deepEqual(parseSignalSchedule(nested,{id:'signal'}),[]);
});
test('Tabernacle pagination cannot establish a complete capture',async()=>{
  const event={'@type':'MusicEvent',name:'Fixture',startDate:'2099-10-10T19:00:00',url:'https://www.ticketmaster.com/event/ABCD'};
  const result=await fetchOfficialSchedule('atlanta-tabernacle',async()=>new Response(
    '<script type="application/ld+json">'+JSON.stringify(event)+'</script><button>Load more events</button>'));
  assert.equal(result.rows.length,1);assert.equal(result.status,'partial');assert.equal(result.complete,false);
});
test('atomic writer guards the evidence itself and reports conflicts',()=>{
  const sql=readFileSync(new URL('../sql/official-venue-snapshots.sql',import.meta.url),'utf8');
  assert.match(sql,/performances\.official_url is not distinct from excluded\.official_url/);
  assert.match(sql,/get diagnostics accepted = row_count/);
  assert.match(sql,/performance evidence conflict/);
});

import {boundTicket} from '../lib/ticket-verifier.js';
import {reconcileVenuePerformances} from '../lib/reconcile-venue-performances.js';
test('structured ID and date must be attached to the same event and cannot be supplied by footer or neighbor',()=>{
 const target='https://www.ticketmaster.com/event/ABCD';
 const e={'@type':'MusicEvent',name:'Sample Show',url:target,startDate:'2027-01-03T19:30:00'};
 const html=x=>'<script type="application/ld+json">'+JSON.stringify(x)+'</script>'+target;
 const slot={name:'Sample Show',date_str:'2027-01-03',time_str:'19:30:00'};
 assert.equal(boundTicket(html([e]),target,slot),true);
 assert.equal(boundTicket(html([{...e,name:'Other Act'},{...e,url:target+'Z'}]),target,slot),false);
 assert.equal(boundTicket(html({...e,startDate:'2027-01-04T19:30:00'}),target,slot),false);
});
test('different provider identity never displaces a stronger direct link on name and time alone',()=>{
 const slot={venueId:'test',name:'Band',dateStr:'2027-01-05',timeStr:'19:00',officialUrl:good};
 const url='https://www.ticketmaster.com/event/ABCD';
 const provider={...slot,url,ticket_verification:{url,status:'working',expires_at:'2099-01-01'}};
 const [show]=reconcileVenuePerformances([slot],[provider]).performances;
 assert.equal(show.purchaseUrl,good);assert.equal(show.ticketConflict,true);
});

test('shortened sales URLs, substrings and different event years cannot verify a performer',()=>{
 assert.equal(displayDestination(id,'Pretty Star','2027-01-08','https://eventim.us/star27x'),null);
 assert.equal(displayDestination(id,'Starlight','2027-01-08','https://eventim.us/star27'),null);
 assert.equal(displayDestination(id,'Sample Band','2027-01-08','https://bit.ly/SampleBand'),null);
 const offer='https://eventrise.com/songbirds/remedytreejameskee27';
 assert.equal(displayDestination(id,'Remedy Tree and James Kee','2027-01-08',offer),offer);
});
test('a single same-origin canonical slash hop reads the structured listing without marking it complete',async()=>{
 const calls=[];
 const result=await fetchOfficialSchedule('chattanooga-the-signal',async (url,opts)=>{
   calls.push({url,signal:opts.signal,redirect:opts.redirect});
   if(calls.length===1)return new Response(null,{status:301,headers:{Location:'/shows/'}});
   const event={'@type':'MusicEvent',name:'Test',startDate:'2099-03-04T19:30:00-05:00',location:{name:'The Signal'},url:'/shows/detail/test-1234'};
   return new Response('<script type="application/ld+json">'+JSON.stringify(event)+'</script>');
 });
 assert.equal(calls.length,2);assert.equal(calls[0].signal,calls[1].signal);
 assert.equal(calls[1].url,'https://www.thesignaltn.com/shows/');
 assert.equal(result.rows.length,1);assert.equal(result.complete,false);
});
