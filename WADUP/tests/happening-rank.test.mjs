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

test('the same playoff site can have two market or stadium names, with day and opponent checks',()=>{
 const texas={name:'Boise State at Texas',day,venue:'DKR-Texas Memorial Stadium',city:'Austin, TX',score:95.69,
   details:{league:'college-football',stage:'First round',homeAliases:['Texas Longhorns'],awayAliases:['Boise State']}};
 const miami={name:'Texas Tech at Miami',day,venue:'Hard Rock Stadium',city:'Miami Gardens, FL',score:96.44,
   details:{league:'college-football',stage:'First round',homeAliases:['Miami Hurricanes'],awayAliases:['Texas Tech']}};
 const config=buildDailyRules(day,[texas,miami],[],[],{});
 const t={...c,venueName:'Darrell K Royal - Memorial Stadium',city:'Austin',state:'TX',
  name:'College Football Playoff First Round: Boise State at Texas Longhorns'};
 const m={...c,venueName:'Hard Rock Stadium',city:'Miami',state:'FL',
  name:'CFP Round 1: Miami Hurricanes Football v Texas Tech Red Raiders'};
 const score=e=>[...rankHappenings([e],{day,config}).values()][0]?.score;
 assert.equal(score(t),95.69);
 assert.equal(score(m),96.44);
 assert.equal(score({...m,city:'Miami Gardens'}),96.44);
 assert.equal(score({...m,state:'OH'}),55);
 assert.equal(score({...t,name:t.name+' watch party'}),45);
 assert.equal(score({...t,city:'Elsewhere'}),55);
 assert.equal(score({...t,name:'College Football Playoff First Round: Wrong Team vs Another'}),55);
 assert.equal(score({...t,day:'2026-12-20'}),undefined);
});

test('school names and ticket-style football titles use the same rivalry and polls, basketball does not',()=>{
 const db=buildLookup([[1,'Michigan Wolverines','Sports','College football',74],
   [2,'Ohio State Buckeyes','Sports','College football',66],
   [3,'Michigan Wolverines','Sports','Men’s college basketball',79]],
   [{a:'Michigan Wolverines',b:'Ohio State Buckeyes',schoolA:'Michigan',schoolB:'Ohio State',bonus:16}]);
 const config={...db.config,...buildDailyRules(day,[],[],[{catalog_id:1,value:3},{catalog_id:2,value:5}],db.teamKeys)};
 const run=(name,genre)=>[...rankHappenings([{...c,genre,name}],{day,config}).values()][0].score;
 const game=run('Michigan Wolverines Football vs. Ohio State Buckeyes Football','Football');
 assert.ok(game>94);
 assert.equal(run('Michigan at Ohio State','Football'),game);
 assert.ok(run('Michigan Wolverines vs Ohio State Buckeyes','Basketball')<80);
});

test('verified Super Bowl takes priority over even an admin priority, with no spillover to local parties',()=>{
 const game={...c,name:'Super Bowl',venueName:'Host Stadium',city:'Host City'};
 const official={...game,score:95,venue:game.venueName,details:{confirmedChampionship:true}};
 const priority={target_type:'event',name:a.name,venue:a.venueName,day,priority:true,adjustment:0,expires_at:'2026-12-21T00:00:00Z'};
 const config={...seed.config,...buildDailyRules(day,[official],[priority],[],{})};
 const ranked=rankHappenings([a,game,{...game,venueName:'Pub',venueId:14,name:'Super Bowl watch party'}],{day,config,now});
 assert.deepEqual([...ranked.values()].map(row=>row.score),[100,99.9,45]);
});

const concert={name:'Trans-Siberian Orchestra · The Ghosts of Christmas Eve',
  day:'2026-12-18',category:'Music',venue:'Giant Center',city:'Hershey, PA',score:75.04,
  details:{artist:'Trans-Siberian Orchestra',base:74,spectacle:92,scarcity:59,assumed_reach:74,artist_score:63.57}};
const ticket={name:'Trans-Siberian Orchestra - The Ghosts Of Christmas Eve',venueName:'GIANT Center',
  day:concert.day,city:'Hershey',state:'PA',category:'Music'};
const games=[
  {name:'Utah Jazz at Boston Celtics',venue:'TD Garden',category:'Sports',day:concert.day,score:68.4,
    details:{homeAliases:['Boston Celtics'],awayAliases:['Utah Jazz']}},
  {name:'Orlando Magic at Brooklyn Nets',venue:'Barclays Center',category:'Sports',day:concert.day,score:66,
    details:{homeAliases:['Brooklyn Nets'],awayAliases:['Orlando Magic']}}
];
function replay(artistScore,edits=[],event=ticket,fixture=concert){
  const {config,teamKeys}=buildLookup(artistScore==null?[]:[[1,concert.details.artist,'Music','Artist',artistScore]],[]);
  const rules=buildDailyRules(concert.day,[fixture,...games],edits,[],teamKeys,config.scores);
  const entries=[event,...games.map(row=>({...row,venueName:row.venue}))];
  return [...rankHappenings(entries,{day:concert.day,now,config:{...config,...rules}}).values()];
}
test('Dec 18: current artist score replaces both the assumed draw floor and spectacle bonus',()=>{
  const ranked=replay(63.57);
  assert.deepEqual(ranked.map(x=>x.score),[68.4,66,63.57]);
  assert.equal(ranked[0].name,games[0].name);
  assert.equal(replay(94)[0].score,94);
  assert.equal(replay(58)[2].score,58);
  assert.equal(replay(null)[2].score,51);
  assert.equal(replay(94,[],{...ticket,name:ticket.name+' tribute'})[2].score,45);
});
test('tour aliases keep artist and event adjustments once, with existing expiration and priority',()=>{
  const edit={name:concert.name,venue:concert.venue,day:concert.day,target_type:'event',
    adjustment:2,expires_at:'2026-12-20T00:00:00Z'};
  const artist={...edit,target_type:'artist',name:concert.details.artist,adjustment:5};
  const alias={...ticket,name:concert.details.artist+' Live'};
  assert.equal(replay(63,[artist,edit],alias)[0].score,70);
  assert.equal(replay(63,[{...artist,expires_at:'2026-12-17T00:00:00Z'}],alias)[2].score,63);
  assert.equal(replay(63,[{...edit,priority:true,adjustment:0}],alias)[0].score,99.9);
  assert.equal(replay(63,[edit],{...alias,venueName:'Other'})[2].score,51);
  assert.equal(replay(63,[edit],{...ticket,venueName:'Other'})[2].score,63);
});
test('unverified estimates cannot outrank a catalog production through a title collision',()=>{
  const show={...concert,category:'Theater',name:'Hamilton',score:98,details:{assumed_reach:97,artist_score:0}};
  const {config,teamKeys}=buildLookup([[1,'Hamilton','Music','Artist',95],[2,'Hamilton','Theater','Broadway',86]],[]);
  const rules=buildDailyRules(show.day,[show],[],[],teamKeys,config.scores);
  const entries=[{...ticket,name:'Hamilton',category:'Arts & Theatre'}];
  assert.equal([...rankHappenings(entries,{day:show.day,config:{...config,...rules}}).values()][0].score,86);
  assert.equal(replay(null,[],entries[0],show)[2].score,53);
});
