import test from 'node:test';
import assert from 'node:assert/strict';
import {categoryHappenings,compareHappeningTimes,happeningIsLive,homeHappenings} from '../lib/home-happenings.js';

const date='2026-12-19', local={date,time:'11:00'};
const row=(type,start,end)=>({event_type:type,title:type,start_time:date+'T'+start,end_time:date+'T'+end});
const music={...row('live_music','20:00','21:00'),verified_music:true};
const hours=row('happy_hour','16:00','18:00'), brunch=row('brunch','10:00','13:00');
const rows=homeHappenings([music,hours],[],date,local);
const feed=(category,schedule={})=>categoryHappenings(rows,[hours],[brunch],{category,schedule},date,local);

test('verified food and drink schedules only join relevant category sheets',()=>{
  for(const chip of ['restaurant','bars'])assert.deepEqual(feed(chip),[music,hours,brunch]);
  for(const chip of ['wadup','events','activities'])assert.deepEqual(feed(chip),[music]);
  assert.deepEqual(rows,[music]);
});
test('schedule switches narrow rows and combine as a union',()=>{
  assert.deepEqual(feed('bars',{music:true}),[music]);
  assert.deepEqual(feed('restaurant',{happyHour:true}),[hours]);
  assert.deepEqual(feed('bars',{music:true,happyHour:true}),[music,hours]);
});
test('skip canceled, ended, wrong-day and duplicate schedules',()=>{
  const until={...brunch,start_time:null};
  assert.deepEqual(categoryHappenings([], [hours,hours,{...hours,cancelled:true,title:'cancelled'},
    row('happy_hour','08:00','11:00'),{...hours,start_time:'2026-12-20T17:00'}],
    [until],{category:'restaurant'},date,local),[hours,until]);
});
test('sort by start time even for concurrent shows, then untimed entries',()=>{
  const items=[{name:'TBD',start:null},{name:'Late',start:2,live:true,end:3},
    {name:'Early',start:1,live:true,end:4}];
  assert.deepEqual(items.sort(compareHappeningTimes).map(x=>x.name),['Early','Late','TBD']);
});

test('end-only brunch renders without claiming it is live in Restaurants and Bars',()=>{
  for(const category of ['restaurant','bars']){
    const until={...brunch,start_time:null};
    const feedAt=clock=>categoryHappenings([],[],[until],{category},date,clock);
    const items=feedAt(local);
    assert.deepEqual(items,[until]);
    assert.equal(happeningIsLive(items[0],local),false);
    assert.equal(happeningIsLive(brunch,local),true);
    assert.deepEqual(feedAt({date,time:'13:00'}),[]);
  }
});

test('entertainment includes verified music and games, excludes meal specials, canceled and ended events',()=>{
  const other=['trivia','game_night','karaoke','dj','special_event','watch_party','themed_party','comedy','activities'];
  const activities=other.map(type=>row(type,'19:00','20:00'));
  const publicRows=homeHappenings([...activities,music,brunch,row('food_special','12:00','14:00'),
    row('specials','12:00','14:00'),row('live_music','17:00','18:00'),row('trivia','08:00','09:00'),
    {...row('karaoke','15:00','16:00'),canceled:true}],[],date,local);
  for (const category of ['restaurant','bars']) {
    const filter=schedule=>categoryHappenings(publicRows,[hours],[brunch],{category,schedule},date,local);
    assert.deepEqual(filter({entertainment:true}),[...activities,music]);
    assert.deepEqual(filter({entertainment:true,happyHour:true}),[...activities,music,hours]);
    assert.deepEqual(filter({happyHour:true}),[hours]);
  }
});

test('star includes a verified overnight performance until its local end',()=>{
  const show={...music,start_time:'2026-12-18T23:00',end_time:date+'T01:00'};
  const filter=time=>categoryHappenings([],[],[],{category:'bars',schedule:{entertainment:true}},date,{date,time},[show]);
  assert.deepEqual(filter('00:30'),[show]);
  assert.deepEqual(filter('01:00'),[]);
});

test('star preserves activity identity and unions with the clock without duplicate pins',async()=>{
  const {filterCategorySchedule}=await import('../lib/map-category-refinement.js');
  const venues=['trivia','music','both','hour','none'].map(id=>({id}));
  const filter=schedule=>filterCategorySchedule(venues,schedule,
    v=>v.id==='music'?music:null,v=>['both','hour'].includes(v.id),v=>['trivia','both'].includes(v.id));
  const result=filter({entertainment:true});
  assert.deepEqual(result.map(v=>v.id),['trivia','music','both']);
  assert.equal(result[0]._music,undefined);
  assert.equal(result[1]._music,music);
  assert.deepEqual(filter({entertainment:true,happyHour:true}).map(v=>v.id),['trivia','music','both','hour']);
});

test("Puckett's calendar music stays visible under the star without a recurring schedule flag",()=>{
  const show={...row('live_music','19:30','21:00'),title:'Jessamyn Rains',fromVenueCalendar:true};
  for(const category of ['restaurant','bars']){
    const filter=(event,day,clock,schedule={entertainment:true})=>
      categoryHappenings(homeHappenings([event],[],day,clock),[],[],{category,schedule},day,clock);
    assert.deepEqual(filter(show,date,local),[show]);
    assert.deepEqual(filter(show,date,{date,time:'20:00'}),[show]);
    assert.deepEqual(filter(show,date,{date,time:'21:00'}),[]);
    assert.deepEqual(filter(show,'2026-12-20',local),[]);
    assert.deepEqual(filter({...show,canceled:true},date,local),[]);
    assert.deepEqual(filter(show,date,local,{happyHour:true}),[]);
    assert.deepEqual(filter(show,date,local,{entertainment:true,happyHour:true}),[show]);
    assert.deepEqual(filter({...show,fromVenueCalendar:false},date,local),[]);
  }
});
