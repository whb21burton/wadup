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
