import test from 'node:test';
import assert from 'node:assert/strict';
import {suppressTicketDuplicates} from '../lib/ticket-quality.js';
import {performanceVenue,productionIcon,isPerelmanCarol} from '../lib/performance-venue.js';
import {venueIndicator} from '../lib/event-icons.js';

const game={name:'New York Rangers vs. Nashville Predators',segment:'Sports',genre:'Hockey',
  venue_name:'Madison Square Garden',city:'New York',state:'NY',date_str:'2026-12-18',time_str:'19:00:00',tm_id:'main'};
const offer={...game,name:'NY Rangers vs Nashville Predators Premium Seating',tm_id:'premium'};
test('one hockey game even when premium is first, keep the regular ticket',()=>{
  for(const rows of [[game,offer],[offer,game]])assert.deepEqual(suppressTicketDuplicates(rows),[game]);
  assert.deepEqual(suppressTicketDuplicates([offer]),[offer]);
});
test('separate matches, venues, dates and uncertain starts stay separate',()=>{
  for(const patch of [{venue_name:'Other Arena'},{time_str:'20:00'},{time_str:''},{date_str:'2026-12-19'},
    {name:'NY Rangers vs Boston Bruins Premium Seating'},{genre:'Soccer'}])
    assert.equal(suppressTicketDuplicates([game,{...offer,...patch}]).length,2);
});
test('the tent stays a venue icon only, PAC holiday show is theatre',()=>{
  const event={venueName:'Perelman Performing Arts Center',city:'New York',state:'NY',name:'A Christmas Carol',
    segment:'Miscellaneous',genre:'Holiday'};
  assert.equal(performanceVenue(event),'arts');
  assert.equal(isPerelmanCarol(event),true);
  assert.equal(productionIcon({event,icon:'🎪'}),'🎭');
  assert.equal(productionIcon({event:{...event,name:'Festival'},icon:'🎪'}),'🎟️');
  assert.equal(venueIndicator('🎪'),'🎟️');
  assert.equal(performanceVenue({venueName:'Outdoor Amphitheater'}),'outdoor');
});

import {venuePlacements} from '../lib/event-stack.js';
test('different stages on a campus share a display column but keep separate programs',()=>{
 const stage=(name,id)=>({id,lat:33.9869191,lng:-84.0907288,el:{style:{}},
  event:{venueName:name,name:id,dateStr:'2026-12-18',timeStr:'19:00'}});
 for(const [a,b] of [['Gas South Arena','Gas South Theater'],['Center Stage Theater','Vinyl']]){
  const rows=venuePlacements([stage(a,'one'),stage(b,'two'),stage(a,'three')],'2026-12-18');
  assert.equal(rows.length,2);
  assert.equal(rows[0].column.length,2);
  assert.equal(rows[0].column,rows[1].column);
  for(const row of rows)assert.ok(row.group.every(r=>r.pin.event.venueName===row.pin.event.venueName));
 }
});
test('parking and dinner upgrades never take the performance ranking',()=>{
 const concert={name:'Scott Bradlees Postmodern Jukebox - The Future Is Vintage World Tour',segment:'Music'};
 const garage={name:'Garage - 1180 Peachtree St: Postmodern Jukebox',segment:'Miscellaneous'};
 const dinner={name:'The Nutcracker: Prelude Dinner at 5:30 PM ADD- ON',segment:'Miscellaneous'};
 const band={name:'Garage Rock Dinner Show',segment:'Music'};
 assert.deepEqual(suppressTicketDuplicates([garage,concert,dinner,band]),[concert,band]);
});
test('ONEUS uses the operator ticket when both providers list the show',()=>{
 const tm={tm_id:'vvG1zZ_oSx1ht6',name:'2026 ONEUS World Tour: Full Moon'};
 const web={...tm,tm_id:'rZ7HnEZ1Af1oqf'};
 assert.deepEqual(suppressTicketDuplicates([web,tm]),[tm]);
 assert.deepEqual(suppressTicketDuplicates([web]),[web]);
});
