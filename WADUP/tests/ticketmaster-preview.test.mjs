import test from 'node:test';
import assert from 'node:assert/strict';
import {cachedEvents,signalFixtures,sampleDestination,previewEnabled,signalVenue,inRadius} from '../lib/ticketmaster-cache.js';
import {renderEventPopup} from '../lib/event-popup.js';
import {mergeOfficialEventRows} from '../lib/reconcile-venue-performances.js';
import {matchEventVenue} from '../lib/event-venues.js';
const day='2026-12-18', rows=signalFixtures(day);
const show=r=>({...r,id:'tm_'+r.tm_id,dateStr:r.date_str,timeStr:r.time_str});
test('sample mode never reads the cache and matches The Signal',async()=>{
  assert.equal(previewEnabled(),false);
  const data=await cachedEvents(null,day,'2026-12-20',[],true);
  assert.equal(data.length,12);
  assert.equal(new Set(data.map(r=>r.tm_id)).size,12);
  assert.ok(data.every(r=>matchEventVenue(r)?.id===signalVenue.id && inRadius(r,35.0456,-85.3096)));
});
test('each performance has its own local ticket and selected date',()=>{
  const group={...show(rows[0]),showings:rows.slice(0,2).map(show)};
  const html=renderEventPopup(group,day,'🎵',null);
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(m=>m[1]),rows.slice(0,2).map(r=>sampleDestination(r.tm_id)));
  assert.match(html,/6:30.*\$25.*9:00.*\$35/s);
  assert.doesNotMatch(renderEventPopup(group,'2026-12-19','',null),/href/);
  assert.equal(sampleDestination('sample-'+day+'-late?url=x'),null);
});
test('no purchase links for sold out or TBA',()=>{
  for(const [i,r] of rows.slice(2).entries()){
    const html=renderEventPopup({...show(r),venueWebsite:signalVenue.website},day,'',null);
    assert.doesNotMatch(html,/href/);
    assert.match(html,i?/Time TBD/:/Sold out/);
  }
});
test('official and ticket listings merge without removing later performances',()=>{
  const official={venueId:signalVenue.id,venueName:signalVenue.name,location:signalVenue.location,name:rows[0].name,dateStr:day,timeStr:'18:30:00',officialUrl:'https://www.axs.com/events/1234/test'};
  const all=mergeOfficialEventRows([official],rows);
  assert.equal(all.length,4);
  assert.equal(all.find(r=>r.is_official).official_url,official.officialUrl);
  assert.ok(all.some(r=>r.tm_id===rows[1].tm_id));
});
test('cache paging, URL rejection and failure reporting',async()=>{
  const calls=[];
  const db={from(name){assert.equal(name,'tm_events_cache');return this},select(){return this},gte(){return this},lte(){return this},order(){return this},
    range(a,b){calls.push([a,b]);return {data:Array.from({length:a?1:400},(_,i)=>({...rows[0],tm_id:String(a+i),url:'javascript:bad'}))}}};
  const data=await cachedEvents(db,day,day,[30,40,-90,-80]);
  assert.equal(data.length,401);
  assert.deepEqual(calls,[[0,399],[400,799]]);
  assert.ok(data.every(r=>!r.url));
  db.range=()=>({error:true});
  await assert.rejects(cachedEvents(db,day,day,[]),/unavailable/);
});
test('preview without sample selection never queries live cache',async()=>{
 const previous=globalThis.window;
 globalThis.window={location:{hostname:'another.vercel.app',search:''}};
 try {assert.deepEqual(await cachedEvents(null,day,day,[]),[]);}
 finally {if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});
test('DEV requires explicit samples while production cannot opt in',()=>{
 const old=process.env.NEXT_PUBLIC_SUPABASE_URL;
 const previous=globalThis.window;
 try {
  process.env.NEXT_PUBLIC_SUPABASE_URL='https://abershsbvasnmexgaeje.supabase.co';
  globalThis.window={location:{hostname:'dev.wadup.app',search:''}};
  assert.equal(previewEnabled(),false);
  window.location.search='?tmPreview=signal';
  assert.equal(previewEnabled(),true);
  window.location.search='?tmPreview=off';
  assert.equal(previewEnabled(),false);
  window.location={hostname:'wadup.app',search:'?tmPreview=signal'};
  assert.equal(previewEnabled(),false);
  window.location.hostname='dev.wadup.app';
  process.env.NEXT_PUBLIC_SUPABASE_URL='https://other.example';
  assert.equal(previewEnabled(),false);
 } finally {
  if(old===undefined)delete process.env.NEXT_PUBLIC_SUPABASE_URL;else process.env.NEXT_PUBLIC_SUPABASE_URL=old;
  if(previous===undefined)delete globalThis.window;else globalThis.window=previous;
 }
});
