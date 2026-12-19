import test from 'node:test';
import assert from 'node:assert/strict';
import {popupActivityText,selectBadge,setBadgeTime,tickBadges} from '../lib/activity-progress.js';
import {calendarMapHappyHours} from '../lib/schedule-publication.js';
import {applyActivityIndicator} from '../lib/hot-deals.js';

const date='2026-12-18';
const at=time=>Date.parse(date+'T'+time+'Z');
const row=(event_type,start,end)=>({event_type,start_time:date+'T'+start,end_time:end&&date+'T'+end});
const happyHours=[row('happy_hour','15:00','19:00')];
const events=[row('game_night','19:00')];
const choose=(time,extra={})=>selectBadge({happyHours,events,local:{date,time},selectedDate:date,...extra});
function fixture(){
  const style={setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}};
  const pill={dataset:{},style};
  const marker={querySelector:s=>s==='.wu-pill'||pill.dataset.activityPosition?pill:null};
  const root={querySelectorAll:()=>[pill]};
  return {style,pill,marker,root};
}

test('Friday happy hour leads poker, starts at the right, crosses center and hands off at 7',()=>{
  const {pill,root,style}=fixture();
  const badge=choose('14:00');
  assert.equal(badge.kind,'happy_hour');
  pill.dataset.activityPosition='corner';
  setBadgeTime(pill,badge,at('14:00'));
  assert.equal(pill.dataset.badgePhase,'upcoming');
  assert.equal(tickBadges(root,at('15:00')),true);
  assert.equal(pill.dataset.badgePhase,'live');
  for (const [time,right] of [['15:00',0],['16:00',25],['17:00',50],['18:00',75],['18:59',99.58333333333333]]) {
    tickBadges(root,at(time));
    assert.ok(Math.abs(parseFloat(style['--wu-elapsed'])-right)<0.001);
    if(right===50)assert.equal(style['--wu-align'],'50%');
  }
  assert.equal(choose('19:00').kind,'game_night');
  assert.equal(choose('19:00').end,null);
});

test('fall plays once, has no hit area, cleans up and respects reduced motion',()=>{
  const before=globalThis.window,doc=globalThis.document;
  const added=[];
  let reduced=false;
  const animation={};
  try{
    globalThis.window={matchMedia:()=>({matches:reduced})};
    globalThis.innerHeight=800;globalThis.innerWidth=390;
    globalThis.getComputedStyle=()=>({fontSize:'12px'});
    globalThis.document={body:{appendChild:n=>added.push(n)},createElement:()=>({
      style:{},setAttribute(){},animate(){return animation},remove(){this.removed=true}
    })};
    for(reduced of [false,true]){
      const {marker,pill,root}=fixture();
      Object.assign(pill,{animate(){},getBoundingClientRect:()=>({left:50,top:200,width:120})});
      applyActivityIndicator(marker,'happy_hour',false,choose('18:30'));
      setBadgeTime(pill,choose('18:30'),at('18:30'));
      assert.equal(tickBadges(root,at('19:00')),true);
      assert.equal(tickBadges(root,at('19:00')),false);
      assert.deepEqual(pill.dataset,{});
      assert.equal(added.length,1);
      assert.equal(added[0].textContent,'🕒');
      assert.match(added[0].style.cssText,/pointer-events:none/);
      animation.onfinish();
      assert.ok(added[0].removed);
    }
  }finally{
    globalThis.window=before;globalThis.document=doc;
    delete globalThis.innerWidth;delete globalThis.innerHeight;delete globalThis.getComputedStyle;
  }
});

test('trivia, karaoke, music and other venue activities share timing at any viewer offset',()=>{
  for(const kind of ['trivia','karaoke','live_music','comedy','watch_party','special_event']){
    const badge=choose('17:00',{events:[row(kind,'16:00','18:00')]});
    assert.equal(badge.kind,kind);
    const {pill,style}=fixture();
    pill.dataset.activityPosition='corner';
    setBadgeTime(pill,badge,at('22:00'));
    assert.equal(style['--wu-elapsed'],'50%');
  }
  assert.equal(choose('15:00',{events:[{...events[0],canceled:true}],happyHours:[]}),null);
  assert.equal(choose('17:00',{selectedDate:'2026-12-19'}),null);
  assert.equal(choose('19:00',{events:[]}),null);
});

test('overnight hours project the correct end and retain progress after midnight',()=>{
  const hours=calendarMapHappyHours([{id:'h',venue_id:'v',kind:'happy_hour',event_date:date,
    start_time:'23:00',end_time:'03:00',verified_at:date+'T10:00:00Z'}],[{id:'v'}],date,new Date(),date,()=>({date,time:'23:00'}));
  assert.equal(hours[0].end_time,'2026-12-19T03:00:00');
  const badge=choose('01:00',{events:[],happyHours:hours,local:{date:'2026-12-19',time:'01:00'}});
  assert.equal((badge.now-badge.start)/(badge.end-badge.start),0.5);
});

test('compact popups show venue-local ranges and omit unavailable times',()=>{
  assert.equal(popupActivityText(choose('16:00')),'🕒 Happy Hour · 3 PM – 7 PM');
  assert.equal(popupActivityText(choose('19:00')),'🎲 Game Night · 7 PM');
  assert.equal(popupActivityText(null),'');
  assert.equal(popupActivityText(null,null,{status:'ended',start:'15:00'}),'');
  assert.equal(popupActivityText(null,null,{start:'20:30',end:'00:00'}),'🎵 Live Music · 8:30 PM – 12 AM');
  assert.equal(popupActivityText(choose('16:00'),row('trivia','18:15','20:30')),'🧠 Trivia · 6:15 PM – 8:30 PM');
});

test('the same clock crosses an emoji and its ranked name at matching positions',()=>{
  const {pill,root,style}=fixture();
  const emoji=fixture().pill;
  let ranked=false;
  const marker={querySelector:s=>s==='[data-activity-position]' ? [pill,emoji].find(a=>a.dataset.activityPosition)
    : s==='.wu-pill' ? (ranked?pill:null) : emoji};
  const badge=choose('15:00');
  root.querySelectorAll=()=>[pill,emoji];
  for(const [time,elapsed,align] of [['16:00','25%','44%'],['17:00','50%','50%'],['18:00','75%','56%']]){
    for(ranked of [false,true]){
      applyActivityIndicator(marker,badge.kind,false,badge);
      const anchor=ranked?pill:emoji;
      setBadgeTime(anchor,badge,at('15:00'));
      tickBadges(root,at(time));
      assert.equal(anchor.style['--wu-elapsed'],elapsed);
      assert.equal(anchor.style['--wu-align'],align);
      assert.equal((ranked?emoji:pill).dataset.activity,undefined);
      assert.equal((ranked?emoji.style:style)['--wu-elapsed'],undefined);
    }
  }
  applyActivityIndicator(marker,null);
  assert.deepEqual(pill.dataset,{});
});

test('hover name mirrors the clock, resets on replacement and stays still without an end',()=>{
  const {pill:emoji,style,root}=fixture();
  const label=fixture().pill;
  label.classList={contains:name=>name==='wu-discovery-label'};
  emoji.nextElementSibling=label;
  emoji.dataset.activityPosition='emoji-corner';
  setBadgeTime(emoji,choose('14:00'),at('14:00'));
  assert.equal(label.style['--wu-elapsed'],undefined);
  for(const [time,value] of [['15:00','0%'],['16:00','25%'],['17:00','50%'],['18:00','75%']]){
    tickBadges(root,at(time));
    assert.equal(style['--wu-elapsed'],value);
    assert.equal(label.style['--wu-elapsed'],value);
  }
  setBadgeTime(emoji,choose('19:00'),at('19:00'));
  tickBadges(root,at('20:00'));
  assert.equal(style['--wu-elapsed'],undefined);
  assert.equal(label.style['--wu-elapsed'],undefined);
});
