import assert from 'node:assert/strict';
import {test} from 'node:test';
import {venueMatchesChip,CATEGORY_CHIPS} from '../lib/data.js';
import {experienceOptions,rankExperiences} from '../lib/experience-categories.js';
import {categorySelection,filterCategorySchedule,COFFEE_SUBCATEGORY,MAP_RANK_LIMIT,isMapRanked,nightlifeMapEmoji,verifiedMusicStatus,crowdedVenueLabels} from '../lib/map-category-refinement.js';
import {matchesHappyHourDate} from '../lib/home-happenings.js';

test('schedule choices include either match once, within the selected category, subtype and day',()=>{
  const day='2026-12-17', local={date:day,time:'15:00'};
  const show={event_type:'live_music',verified_music:true,start_time:day+'T20:00'};
  const hour={event_type:'happy_hour',start_time:day+'T17:00'};
  for (const [category, subtype] of [['restaurant','BBQ'],['bars','Brewery']]) {
    const venue=(id,events)=>({id,category,subcategory:subtype,events});
    const rows=[venue('music',[show]),venue('hour',[hour]),venue('both',[hour,show]),venue('neither',[]),
      venue('tomorrow',[{...hour,start_time:'2026-12-18T17:00'}]),
      {...venue('wrong type',[show]),subcategory:'Pizza'},
      {...venue('wrong category',[hour]),category:'activities'}];
    const scope=rows.filter(row=>venueMatchesChip(category,row,[subtype]));
    const filter=(schedule,date=day)=>filterCategorySchedule(scope,schedule,
      v=>verifiedMusicStatus(v.events,date,local),v=>matchesHappyHourDate(v.events,date));
    const ids=rows=>rows.map(row=>row.id);
    assert.deepEqual(ids(filter({})),['music','hour','both','neither','tomorrow']);
    assert.deepEqual(ids(filter({music:true})),['music','both']);
    assert.deepEqual(ids(filter({happyHour:true})),['hour','both']);
    const both={music:true,happyHour:true};
    assert.deepEqual(ids(filter(both)),['music','hour','both']);
    assert.deepEqual(ids(filter(both).filter(v=>v._music)),['music','both']);
    assert.deepEqual(ids(filter(both,'2026-12-18')),['tomorrow']);
  }
});

test('switching categories forgets old filters and keeps the first direct choice in the new category',()=>{
  const food=categorySelection(null,'restaurant',{subcategories:['BBQ'],schedule:{happyHour:true}});
  const both=categorySelection(food,'restaurant',{schedule:{...food.schedule,music:true}});
  assert.deepEqual(both.subcategories,['BBQ']);
  const bars=categorySelection(both,'bars');
  assert.deepEqual(bars,{category:'bars',subcategories:[],schedule:{}});
  assert.deepEqual(categorySelection(bars,'restaurant'),categorySelection(null,'restaurant'));
  const music=categorySelection(both,'bars',{schedule:{music:true}});
  assert.deepEqual(music,{category:'bars',subcategories:[],schedule:{music:true}});
  assert.deepEqual(categorySelection(music,'bars',{subcategories:['Brewery']}).schedule,{music:true});
  const activity=categorySelection(both,'activities',{subcategories:['Bowling']});
  assert.deepEqual(activity,{category:'activities',subcategories:['Bowling'],schedule:{}});
  for (const category of ['events','must-see','wadup']) {
    assert.deepEqual(categorySelection(both,category),categorySelection(null,category));
  }
});

test('coffee remains a restaurant subtype with its own residency-ranked voting scope',()=>{
  const cafe={id:'1',name:'Cafe',categories:['restaurant','coffee'],subcategory:COFFEE_SUBCATEGORY,
    experienceScores:{[COFFEE_SUBCATEGORY]:{score:8}}};
  assert(venueMatchesChip('restaurant',cafe,COFFEE_SUBCATEGORY));
  assert.equal(experienceOptions(cafe)[0].id,COFFEE_SUBCATEGORY);
  assert.equal(rankExperiences([cafe],COFFEE_SUBCATEGORY)[0]._areaRank,1);
  assert.equal(rankExperiences([cafe],'must-see')[0]._areaRank,null);
  assert.equal(CATEGORY_CHIPS.find(chip=>chip.id==='bars').subcategories.length,8);
});
test('sports and social bars have distinct year-round icons and honor overrides',()=>{
  const venue={subcategory:'Sports Bar'};
  for(const date of ['2026-01-31','2026-02-01','2026-04-01','2026-09-01']){
    assert.equal(nightlifeMapEmoji(venue,date),'🏟️');
    assert.equal(nightlifeMapEmoji({subcategory:'Social Bar'},date),'🍻');
  }
  assert.equal(nightlifeMapEmoji({subcategories:[' sports bar ']}),'🏟️');
  assert.equal(nightlifeMapEmoji({subcategories:['social bar']}),'🍻');
  assert.equal(nightlifeMapEmoji({...venue,custom_emoji:'🍺'}),'🍺');
  assert.equal(nightlifeMapEmoji({subcategory:'Social Bar',custom_emoji:'🔥'}),'🍻');
  assert.equal(nightlifeMapEmoji({subcategory:'Dive Bar'},'2026-09-01'),'🍸');
});
test('music requires verification, preserves overnight showtimes and avoids guessed end times',()=>{
  const day='2026-12-13';
  const show={verified_music:true,event_type:'live_music',title:'Band',start_time:day+'T20:00:00',end_time:'2026-12-14T01:00:00'};
  assert.equal(verifiedMusicStatus([show],day,{date:day,time:'19:00'}).status,'later');
  assert.equal(verifiedMusicStatus([show],day,{date:day,time:'20:00'}).status,'live');
  assert.equal(verifiedMusicStatus([show],'2026-12-14',{date:'2026-12-14',time:'00:30'}).status,'live');
  assert.equal(verifiedMusicStatus([{...show,end_time:null}],day,{date:day,time:'21:00'}).status,'unconfirmed');
  assert.equal(verifiedMusicStatus([{...show,verified_music:false}],day,{date:day,time:'21:00'}),null);
  assert.equal(verifiedMusicStatus([{...show,canceled:true}],day,{date:day,time:'21:00'}),null);
});
test('glyphs outrank labels and equal geometry falls back to the higher-ranked name',()=>{
  const rect=(x,y)=>({left:x,top:y,right:x+30,bottom:y+10});
  const labels=[{id:'bad',priority:100,box:rect(10,10)},{id:'first',priority:9,box:rect(80,20)},{id:'next',priority:3,box:rect(85,20)}];
  assert.deepEqual([...crowdedVenueLabels(labels,[{id:'icon',box:rect(15,12)}])],['bad','next']);
  assert.equal(crowdedVenueLabels([labels[0]],[{id:'bad',box:rect(15,12)}]).size,0);
});

test('the map shows ranks one to five and collision handling preserves every ranked name',()=>{
  assert.equal(MAP_RANK_LIMIT,5);
  assert.deepEqual([null,0,1,2,3,4,5,6,10].filter(isMapRanked),[1,2,3,4,5]);
  const box={left:10,top:10,right:60,bottom:25};
  const labels=[
    {id:'fifth',required:true,priority:1,box},
    {id:'first',required:true,priority:5,box},
    {id:'unranked',priority:2000,box},
  ];
  assert.deepEqual([...crowdedVenueLabels(labels,[{id:'another-pin',box}])],['unranked']);
});
