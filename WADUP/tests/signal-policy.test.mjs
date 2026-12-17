import test from 'node:test';
import assert from 'node:assert/strict';
import {affiliateTicketUrl,officialTicketLink,ticketDestination} from '../lib/ticket-quality.js';
import {fetchOfficialSchedule} from '../lib/venue-schedule-fetch.js';
const tm='https://www.ticketmaster.com/event/TEST123?slot=a%26b';
const id='7691820';
const wrapper='https://ticketmaster.evyy.net/c/7691820/264167/4272?u='+encodeURIComponent(tm);
test('one wrapper, original query, independent AXS destination',()=>{
 assert.equal(ticketDestination(wrapper),tm);
 assert.equal(affiliateTicketUrl(tm,id),wrapper);
 assert.equal(affiliateTicketUrl(wrapper,id),wrapper);
 const axs='https://www.axs.com/events/12345/example';
 assert.equal(affiliateTicketUrl(axs,null),axs);
});
test('unknown tracking, bad destinations and wrong account cannot bypass the guard',()=>{
 for(const url of [wrapper+'&u=x',wrapper+'&SharedId=x',wrapper.replace(id,'111'),wrapper.replace('https:','http:'),wrapper.split('?')[0]+'?u='+encodeURIComponent(wrapper),tm+'&irclickid=x']){
  assert.equal(affiliateTicketUrl(url,id),null);
  assert.equal(officialTicketLink(url,'',id),null);
 }
 assert.equal(officialTicketLink(tm,'',null),null);
});
test('protected preview suppresses real ticket actions',()=>{
 globalThis.window={location:{hostname:'example.vercel.app'}};
 try {assert.equal(officialTicketLink(tm,'',id),null);} finally {delete globalThis.window;}
});
const item={'@type':'MusicEvent',name:'Test Show',location:{name:'The Signal'},startDate:'2099-01-02T01:00:00Z',url:'/events/detail/test-show-123'};
const listing=items=>fetchOfficialSchedule('chattanooga-the-signal',async(url,opts)=>{
 assert.equal(url,'https://www.thesignaltn.com/shows');
 assert.equal(opts.redirect,'manual');
 return new Response('<script type="application/ld+json">'+JSON.stringify(items)+'</script>Load More');
});
test('separate starts, Eastern day rollover, deduplication, partial coverage',async()=>{
 const result=await listing([item,item,{...item,startDate:'2099-01-02T03:00:00Z',url:'/shows/detail/test-show-124'}]);
 assert.equal(result.complete,false);
 assert.equal(result.status,'partial');
 assert.deepEqual(result.rows.map(r=>r.timeStr),['20:00:00','22:00:00']);
 assert.equal(result.rows[0].dateStr,'2099-01-01');
 assert.equal(result.rows[0].officialUrl,'https://www.thesignaltn.com/shows/detail/test-show-123');
});
test('no credit for cancelled, ambiguous, undated or unrelated listings',async()=>{
 for(const items of [[item,{...item,eventStatus:'EventCancelled'}],[item,{...item,url:'/shows/detail/other-999'}],[{...item,location:'Elsewhere'},{...item,url:'https://example.org/shows/detail/test-123'},{...item,startDate:'2099-01-01'}]]){
  const result=await listing(items);
  assert.equal(result.status,'unknown');assert.equal(result.complete,false);assert.deepEqual(result.rows,[]);
 }
});
