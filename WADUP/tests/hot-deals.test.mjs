import {getEventIcon} from '../lib/event-icons.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {applyActivityIndicator,chooseActivityIndicator,isActiveHotDeal} from '../lib/hot-deals.js';

test('activity switches between the existing marker glyph and visible label without an overlay element',()=>{
 const glyph={dataset:{}}, pill={dataset:{}};
 let showName=false;
 const marker={querySelector(selector){
   if(selector==='[data-activity-position]')return [glyph,pill].find(x=>x.dataset.activityPosition);
   return selector==='.wu-pill' ? showName?pill:null : glyph;
 }};
 applyActivityIndicator(marker,'deal');
 assert.deepEqual(glyph.dataset,{activity:'deal',activityGlyph:'🔥',activityPosition:'behind'});
 showName=true;
 applyActivityIndicator(marker,'deal');
 assert.deepEqual(glyph.dataset,{});
 assert.deepEqual(pill.dataset,{activity:'deal',activityGlyph:'🔥',activityPosition:'corner'});
 showName=false;
 applyActivityIndicator(marker,'trivia');
 assert.deepEqual(pill.dataset,{});
 assert.deepEqual(glyph.dataset,{activity:'trivia',activityGlyph:'🧠',activityPosition:'emoji-corner'});
 applyActivityIndicator(marker,null);
 assert.deepEqual(glyph.dataset,{});
});
test('weekly deals honor location weekday, start/end, expiry and the 90-day reconfirmation deadline',()=>{
 const offer={starts_on:'2026-12-09',ends_on:'2027-04-30',weekdays:[3],start_time:'14:00:00',end_time:'20:00:00'};
 const active=(date,time,confirmed='2026-12-09',deal=offer)=>isActiveHotDeal(deal,{date,time},confirmed);
 assert.equal(active('2026-12-09','13:59'),false);
 assert.equal(active('2026-12-09','14:00'),true);
 assert.equal(active('2026-12-09','20:00'),false);
 assert.equal(active('2026-12-10','14:00'),false);
 assert.equal(active('2027-03-10','14:00'),false);
 assert.equal(active('2027-03-10','14:00','2027-03-10'),true);
 assert.equal(active('2027-05-05','14:00','2027-05-05'),false);
});

test('simultaneous activities respect Hot Deals and then the soonest active ending',()=>{
 const date='2026-12-09';
 const events=[
  {event_type:'live_music',start_time:date+'T17:00',end_time:date+'T20:00'},
  {event_type:'trivia',start_time:date+'T17:30',end_time:date+'T19:00'},
  {event_type:'karaoke',start_time:date+'T19:00',end_time:date+'T19:30'},
  {event_type:'comedy',start_time:date+'T17:30',end_time:date+'T18:00'},
 ];
 const input={events,local:{date,time:'18:00'}};
 assert.equal(chooseActivityIndicator({...input,hasDeal:true}),'deal');
 assert.equal(chooseActivityIndicator({events:[],hasDeal:true,local:null}),'deal');
 assert.equal(chooseActivityIndicator({events:[],hasDeal:false,local:null}),null);
 assert.equal(chooseActivityIndicator(input),'trivia');
 assert.equal(chooseActivityIndicator({...input,local:{date,time:'19:10'}}),'karaoke');
});

test('scheduled venue markers share activity glyphs and respect an unpublished end',()=>{
 const event={event_type:'karaoke',start_time:'2026-12-09T20:00:00',end_time:null};
 assert.equal(getEventIcon('karaoke'),'🎤');
 assert.equal(getEventIcon('comedy'),'😂');
 assert.equal(chooseActivityIndicator({events:[event],local:{date:'2026-12-09',time:'19:00'},scheduledKind:'karaoke'}),'karaoke');
 assert.equal(chooseActivityIndicator({events:[event],local:{date:'2026-12-09',time:'20:15'}}),'karaoke');
 assert.equal(chooseActivityIndicator({events:[event],local:{date:'2026-12-10',time:'00:01'}}),null);
 const wednesday={date:'2026-12-09',time:'20:15'};
 assert.equal(chooseActivityIndicator({events:[event],local:wednesday,selectedDate:'2026-12-10',scheduledKind:'trivia'}),'trivia');
 assert.equal(chooseActivityIndicator({events:[event],local:wednesday,selectedDate:'2026-12-10'}),null);
 assert.equal(chooseActivityIndicator({events:[event],local:wednesday,selectedDate:'2026-12-10',hasDeal:true}),'deal');
});

test('happy-hour clock and flame follow both approved anchors without changing the venue glyph',()=>{
  const glyph={dataset:{},textContent:'🍔'}, pill={dataset:{},textContent:'🥈 Acropolis Grill'};
  let showName=false;
  const marker={querySelector(selector){
    if(selector==='[data-activity-position]')return [glyph,pill].find(x=>x.dataset.activityPosition);
    return selector==='.wu-pill' ? showName?pill:null : glyph;
  }};
  applyActivityIndicator(marker,'happy_hour');
  assert.deepEqual(glyph.dataset,{activity:'happy_hour',activityGlyph:'🕒',activityPosition:'emoji-corner'});
  showName=true;
  applyActivityIndicator(marker,'happy_hour');
  assert.deepEqual(pill.dataset,{activity:'happy_hour',activityGlyph:'🕒',activityPosition:'corner'});
  applyActivityIndicator(marker,'exceptional_happy_hour');
  assert.deepEqual(pill.dataset,{activity:'exceptional_happy_hour',activityGlyph:'🕒',activityPosition:'corner'});
  showName=false;
  applyActivityIndicator(marker,'exceptional_happy_hour');
  assert.deepEqual(glyph.dataset,{activity:'exceptional_happy_hour',activityGlyph:'🕒',activityPosition:'emoji-corner'});
  applyActivityIndicator(marker,'exceptional_happy_hour',true);
  assert.deepEqual(glyph.dataset,{activity:'exceptional_happy_hour',activityGlyph:'🕒',activityPosition:'clock-center'});
  assert.deepEqual(pill.dataset,{});
  assert.equal(glyph.textContent,'🍔');
  assert.equal(pill.textContent,'🥈 Acropolis Grill');
});

test('happy hours honor the selected date, closing time and existing activity priority',()=>{
  // Acropolis Grill weekday happy hour and Southside Social Wednesday karaoke hours in WADUP-DEV.
  const date='2026-12-09';
  const happyHours=[{start_time:date+'T14:00:00',end_time:date+'T18:00:00'}];
  const select=(time,other={})=>chooseActivityIndicator({events:[],happyHours,selectedDate:date,local:{date,time},...other});
  assert.equal(select('13:59'),'happy_hour');
  assert.equal(select('15:00',{scheduledKind:'karaoke'}),'happy_hour');
  assert.equal(select('18:00'),null);
  assert.equal(select('15:00',{events:[{event_type:'trivia',start_time:date+'T14:00',end_time:date+'T19:00'}]}),'trivia');
  assert.equal(select('20:00',{scheduledKind:'karaoke'}),'karaoke');
  assert.equal(select('15:00',{hasExceptionalHappyHour:true,hasDeal:true}),'exceptional_happy_hour');
  assert.equal(select('15:00',{hasExceptionalHappyHour:true,selectedDate:'2026-12-10'}),null);
});
