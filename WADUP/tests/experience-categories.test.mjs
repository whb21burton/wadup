import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATEGORY_CHIPS,venueMatchesChip } from '../lib/data.js';
import { experienceOptions,discoveryExcluded,activityTypeFromSource,rankExperiences } from '../lib/experience-categories.js';
import { rehearseRegionalRole } from '../lib/regional-agent-rules.js';

test('five public categories share the grouped activity types',()=>{
  assert.deepEqual(CATEGORY_CHIPS.map(c=>c.id),['restaurant','bars','events','activities','must-see']);
  const activity=CATEGORY_CHIPS.find(c=>c.id==='activities');
  assert.deepEqual(activity.groups.map(group=>group.subcategories.map(sub=>sub.id)),[
    ['Bowling','Games & Experiences','Arts & Crafts','Museums','Rock Climbing'],
    ['Hiking','Kayaking & Paddleboarding','Whitewater Rafting','Scenic Spots'],
  ]);
  assert.deepEqual(CATEGORY_CHIPS.find(c=>c.id==='must-see').subcategories,[]);
  assert.equal(venueMatchesChip('activities',{category:'activities',subcategory:'Golf'}),false);
});
test('hybrids use the same identity and independent experience rankings',()=>{
  const shared={id:'shared',name:'Shared',categories:['activities','must-see'],subcategories:['Bowling','Games & Experiences'],
    experienceScores:{Bowling:{score:9},'Games & Experiences':{score:4},'must-see':{score:7}}};
  const other={id:'other',name:'Other',categories:['activities'],subcategories:['Bowling','Games & Experiences'],
    experienceScores:{Bowling:{score:6},'Games & Experiences':{score:8}}};
  assert(venueMatchesChip('activities',shared,['Bowling','Games & Experiences']));
  assert(venueMatchesChip('must-see',shared));
  assert.deepEqual(experienceOptions(shared).map(s=>s.id),['Bowling','Games & Experiences','must-see']);
  assert.deepEqual(rankExperiences([other,shared],'Bowling').map(x=>x.id),['shared','other']);
  assert.deepEqual(rankExperiences([other,shared],'Games & Experiences').map(x=>x.id),['other','shared']);
  assert.deepEqual(rankExperiences([other,shared],'must-see').map(x=>x._areaRank),[1,null]);
  assert(rankExperiences([other,shared],null).every(x=>x._areaRank===null));
  const rated=Array.from({length:13},(_,index)=>({...shared,id:String(index),experienceScores:{'must-see':{score:10-index/2}}}));
  assert.equal(rankExperiences(rated,'must-see').at(-1)._areaRank,13);
  assert.deepEqual(rankExperiences([shared,{...shared,id:'tied'}],'must-see').map(row=>row._areaRank),[1,1]);
});
test('discovery excludes courses and ordinary parks while eligible participatory venues remain proposals',()=>{
  for(const type of ['golf_course','disc_golf_course','neighborhood_park','park'])assert(discoveryExcluded({type}));
  assert.equal(discoveryExcluded({name:'Topgolf',type:'golf_course'}),false);
  assert.equal(discoveryExcluded({name:'Miniature Golf Course'}),false);
  assert.equal(activityTypeFromSource('whitewater_rafting'),'Whitewater Rafting');
  assert.equal(activityTypeFromSource('museum'),'Museums');
  assert.equal(rehearseRegionalRole('categorization',{category:'activities',subcategory:'Golf'}).reason,'excluded_activity_type');
  assert.equal(rehearseRegionalRole('categorization',{category:'outdoors',subcategory:'Park'}).publicWrite,false);
  const candidate=rehearseRegionalRole('categorization',{category:'must-see',reason:'A documented exceptional destination',
    sourceUrl:'https://venue.example/',permissionVerified:true});
  assert.equal(candidate.reason,'must_see_admin_review');
  assert.equal(candidate.result,'held');
  assert.equal(candidate.publicWrite,false);
});
