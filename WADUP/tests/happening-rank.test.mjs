import test from 'node:test';
import assert from 'node:assert/strict';
import {rankHappenings} from '../lib/happening-rank.js';
import {buildLookup,buildDailyRules} from '../lib/rank-config.js';
const day='2026-12-19';
const now=Date.parse(day);
const a={day,name:'Taylor Swift',id:'a',venueName:'Forum',venueId:1,category:'Music',lat:35,lng:-85};
const b={...a,id:'b',venueName:'Plaza',venueId:2,name:'Drake'};
const c={...a,id:'c',venueName:'Neyland Stadium',venueId:3,name:'Tennessee Volunteers Football vs Iowa Hawkeyes Football',category:'Sports'};
const seed=buildLookup([[1,a.name,'Music','Artist',94.05],[2,b.name,'Music','Artist',96.36],
 [3,'Michigan Wolverines','Sports','College football',74],[4,'Ohio State Buckeyes','Sports','College football',66]],
 [{a:'Ohio State Buckeyes',b:'Michigan Wolverines',bonus:16}]);
function scores(rows,edits=[],national=false,polls=[]){
 const rules=buildDailyRules(day,[{name:'Iowa at Tennessee',venue:c.venueName,day,score:96.11,details:{homeAliases:['Tennessee'],awayAliases:['Iowa']}}],edits,polls,seed.teamKeys);
 return [...rankHappenings(rows,{day,national,now,config:{...seed.config,...rules}}).values()];
}
test('plays the right bill, filters stale dates and ignores national user signals',()=>{
 const list=scores([{...a,likes:1e8,checkins:300,rating:5,localVotes:5000},b,c,{...a,day:'2026-12-18'},{...a,canceled:true}]);
 assert.deepEqual(list.map(x=>x.score),[96.36,96.11,94.05]);
 assert.equal(scores([{...c,name:'Iowa at Tennessee watch party'}])[0].score,45);
 assert.equal(scores([{...a,name:'Taylor Swift tribute'}])[0].score,45);
 assert.equal(scores([{...c,venueName:'Local Pub'}])[0].score,55);
});
test('one venue slot, repeated titles collapse nationally, no more than five winners',()=>{
 const tour={...a,id:9,venueId:9,venueName:'Arena'};
 assert.equal(scores([a,tour]).length,2);
 assert.equal(scores([a,tour],[],true).length,1);
 assert.equal(scores([a,{...b,venueId:a.venueId}])[0].name,'Drake');
 const rows=Array.from({length:9},(_,id)=>({...a,id,name:'Band '+id,venueId:id,venueName:'Site '+id}));
 assert.deepEqual(scores(rows).map(x=>x.rank),[1,2,3,4,5]);
 assert.deepEqual(scores(rows),scores(rows.reverse()));
});
test('scoped priority and artist adjustments expire and never leak the reason',()=>{
 const edit={target_type:'event',name:'Iowa at Tennessee',venue:c.venueName,day,priority:true,adjustment:0,reason:'private',expires_at:'2026-12-21T00:00:00.000Z'};
 assert.equal(scores([a,b,c],[edit])[0].score,99.9);
 assert.equal(scores([c],[{...edit,expires_at:day}])[0].score,96.11);
 assert.equal(scores([a],[{...edit,target_type:'artist',name:a.name,priority:false,adjustment:10}])[0].score,99.8);
 assert.equal(JSON.stringify(buildDailyRules(day,[],[edit],[],{})).includes('private'),false);
});
test('both top five outrank both top ten and a routine matchup',()=>{
 const game={...c,name:'Michigan Wolverines vs Ohio State Buckeyes'};
 function run(value){return scores([game],[],false,[{catalog_id:3,value},{catalog_id:4,value:value-1}])[0].score}
 assert.ok(run(5)>run(10)&&run(10)>run(20));
});
