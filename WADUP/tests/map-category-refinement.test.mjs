import assert from 'node:assert/strict';
import {test} from 'node:test';
import {venueMatchesChip,CATEGORY_CHIPS} from '../lib/data.js';
import {experienceOptions,rankExperiences} from '../lib/experience-categories.js';
import {COFFEE_SUBCATEGORY,MAP_RANK_LIMIT,isMapRanked,nightlifeMapEmoji,verifiedMusicStatus,crowdedVenueLabels} from '../lib/map-category-refinement.js';

test('coffee remains a restaurant subtype with its own residency-ranked voting scope',()=>{
  const cafe={id:'1',name:'Cafe',categories:['restaurant','coffee'],subcategory:COFFEE_SUBCATEGORY,
    experienceScores:{[COFFEE_SUBCATEGORY]:{score:8}}};
  assert(venueMatchesChip('restaurant',cafe,COFFEE_SUBCATEGORY));
  assert.equal(experienceOptions(cafe)[0].id,COFFEE_SUBCATEGORY);
  assert.equal(rankExperiences([cafe],COFFEE_SUBCATEGORY)[0]._areaRank,1);
  assert.equal(rankExperiences([cafe],'must-see')[0]._areaRank,null);
  assert.equal(CATEGORY_CHIPS.find(chip=>chip.id==='bars').subcategories.length,8);
});
test('seasonal sports emoji changes at local month boundaries and honors overrides',()=>{
  const venue={subcategory:'Sports Bar'};
  for(const [date,emoji] of [['2026-01-31','🏈'],['2026-02-01','🏀'],['2026-04-01','⚾'],['2026-09-01','🏈']]){
    assert.equal(nightlifeMapEmoji(venue,date),emoji);
  }
  assert.equal(nightlifeMapEmoji({...venue,custom_emoji:'🍺'},'2026-09-01'),'🍺');
  assert.equal(nightlifeMapEmoji({subcategory:'Social Bar'},'2026-09-01'),'🎮');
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
