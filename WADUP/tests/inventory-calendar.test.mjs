import test from 'node:test';
import assert from 'node:assert/strict';
import {dedupeNearbyVenues} from '../lib/nearby-venues.js';
import {readIdPages,mergeCalendarPerformers} from '../lib/calendar-map-data.js';

test('geographic candidates preserve alias preference across grid edges and separate branches',()=>{
  const rows=[
    {id:'alias',name:'The Good Food Restaurant',lat:35.00099,lng:-85.30001,address:'1 River Road'},
    {id:'keeper',name:'Good Food',lat:35.00101,lng:-85.29999,address:'1 River Rd',google_place_id:'original'},
    {id:'other',name:'Good Food',lat:35.002,lng:-85.3,address:'2 River Road'},
    {id:'neighbor',name:'Different Venue',lat:35.001,lng:-85.3,address:'1 River Rd'},
    {id:'polarA',name:'Arctic Venue',lat:89.99,lng:1,address:'1 North Road'},
    {id:'polarB',name:'Arctic Venue Restaurant',lat:89.99,lng:1.1,address:'1 North Rd'},
  ];
  assert.deepEqual(dedupeNearbyVenues(rows).map(row=>row.id),['keeper','other','neighbor','polarA']);
});

test('calendar data follows all keyset pages beyond 1,000 and surfaces a failed page',async()=>{
  const items=Array.from({length:1401},(_,i)=>({id:String(i+1).padStart(4,'0')}));
  const calls=[];
  const fetchPage=cursor=>{
    calls.push(cursor);
    const start=cursor?Number(cursor):0;
    return {data:items.slice(start,start+137)};
  };
  assert.deepEqual(await readIdPages(fetchPage),items);
  assert.equal(calls.at(-1),'1401');
  await assert.rejects(readIdPages(cursor=>cursor?{error:{message:'read failed'}}:{data:items.slice(0,1)}),/read failed/);
});

test('performer matching removes only the corresponding showtime and retains other tickets',()=>{
  const first={venue_id:'v',start_time:'2026-12-09 18:00:00',event_type:'live_music',title:'Live Jazz',ticket_url:'https://example.test/first'};
  const second={...first,start_time:'2026-12-09 21:00:00',ticket_url:'https://example.test/second'};
  const series=[{id:'show',member:'member',venue_id:'v',kind:'live_music',title:'Live Jazz',starts_on:'2026-12-09',
    ends_on:'2026-12-09',weekdays:[],start_time:'18:00',end_time:'20:00',ticket_url:'https://example.test/performer'}];
  const merged=mergeCalendarPerformers([first,second],series,'2026-12-09','2026-12-09');
  assert.equal(merged.length,2);
  assert.equal(merged[0],second);
  assert.equal(merged[1].ticket_url,'https://example.test/performer');
});
