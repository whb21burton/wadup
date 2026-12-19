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
