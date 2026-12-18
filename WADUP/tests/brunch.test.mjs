import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarMapBrunches,calendarMapEvents,calendarMapHappyHours} from '../lib/schedule-publication.js';
import {buildVenueCalendar,calendarActivityIcon} from '../lib/venue-calendar.js';
import {popupActivityText,selectBadge} from '../lib/activity-progress.js';
import {researchWebsite} from '../lib/website-research.js';

const date='2026-12-18',sat='2026-12-19';
const venue={id:'v',timeZone:'America/New_York',officialHosts:['restaurant.example'],sources:[{channel:'site',url:'https://restaurant.example/location'}]};
const base={venue_id:'v',recurrence:'weekly',verified_at:date+'T12:00:00Z',starts_on:date};
const brunch={...base,id:'br',kind:'brunch',title:'Weekend Brunch',weekdays:[0,6],start_time:null,end_time:'14:00:00'};
const happy={...base,id:'hh',kind:'happy_hour',title:'Happy Hour · Bar area only',weekdays:[1,2,3,4,5],start_time:'16:00:00',end_time:'18:00:00'};
const args=[[venue],date,new Date(),date,()=>({date,time:'12:00'})];

test('separate operator sections surface both review candidates without inferring a start',()=>{
  for(const format of ['html','text']){
    const body='Hours Mon - Thu 11:30 AM - 10 PM\nBrunch\nSat - Sun: Until 2:00pm\nHappy Hour\nMon - Fri:4:00 PM-6:00 PM\nHappy Hour is served in our bar area';
    const doc={...venue.sources[0],format,access:'permitted',body:format==='html'?body.replaceAll('\n','<br>'):body};
    const review=access=>researchWebsite({venue,documents:[{...doc,access}],checkedOn:date});
    const result=review('permitted');
    assert.deepEqual(result.holds.map(h=>h.candidate).map(c=>[c.kind,c.days,c.start,c.end]),[
      ['brunch',['sat','sun'],null,'14:00'],['happy_hour',['mon','tue','wed','thu','fri'],'16:00','18:00']]);
    assert.match(result.holds[1].candidate.restrictions[0],/bar-area/);
    assert.equal(result.series.length,0);
    assert.equal(review('restricted').holds.length,0);
  }
});
test('happy hour and brunch stay separate on the selected date and respect the bar restriction',()=>{
  const rows=[brunch,happy];
  const hours=calendarMapHappyHours(rows,...args),brunches=calendarMapBrunches(rows,...args);
  assert.equal(hours.length,5);
  assert.equal(brunches.length,2);
  assert.equal(calendarMapEvents(rows,...args).length,0);
  const badge=(date,time)=>selectBadge({happyHours:hours,brunches,local:{date,time},selectedDate:date});
  assert.equal(popupActivityText(badge(date,'17:00')),'🕒 Happy Hour · 4 PM – 6 PM · Bar area only');
  assert.equal(badge(date,'18:00'),null);
  assert.equal(popupActivityText(badge(sat,'11:30')),'🍳 Brunch · Until 2 PM');
  assert.equal(badge(sat,'14:00'),null);
  const [meal]=buildVenueCalendar(sat,rows,[],[]);
  assert.equal(meal.start,undefined);
  assert.equal(meal.end,'14:00');
  assert.equal(calendarActivityIcon(meal),'🍳');
});
test('verified brunch service gets a timed badge, drink-only offers and canceled slots do not',()=>{
  const timed={...brunch,kind:'food_special',title:'Sunday brunch',weekdays:[0],start_time:'11:00'};
  const brunches=calendarMapBrunches([timed],...args);
  const badge=selectBadge({brunches,local:{date:'2026-12-20',time:'12:30'}});
  assert.equal(popupActivityText(badge),'🍳 Brunch · 11 AM – 2 PM');
  assert.equal((badge.now-badge.start)/(badge.end-badge.start),0.5);
  for(const patch of [{title:'Weekend brunch drinks'},{verified_at:null},{is_active:false},{occurrence_overrides:{'2026-12-20':'canceled'}}]){
    assert.equal(calendarMapBrunches([{...timed,...patch}],...args).length,0);
  }
});
