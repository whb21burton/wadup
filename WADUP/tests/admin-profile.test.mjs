import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {profileAudit,matchAudit} from '../lib/admin-profile.js';
import {indexCounties} from '../lib/admin-county.js';
const countyOf=indexCounties(JSON.parse(readFileSync(new URL('../lib/admin-counties.json',import.meta.url))));

const base={id:'v',lat:35.04,lng:-85.31,city:'Chattanooga',state:'TN',name:'Test Gallery',category:'activities'};
const details={subcategory:'Museums',website:'https://museum.example/',phone:'123',address:'1 Main',hours:{weekly:Array(7).fill('Closed')}};
const inspect=(row={},more={})=>profileAudit({...base,...row},{...details,...more},'2026-12-18T12:00','Hamilton County, TN');
test('Optional services are not a completeness penalty',()=>{
  const museum=inspect();
  assert.equal(museum.score,100);
  assert.equal(museum.fields.happy.status,'not applicable');
  assert.equal(inspect({category:'restaurant'}).score,100);
  assert.equal(inspect({category:'nightlife'}).fields.happy.status,'missing');
  assert.equal(inspect({category:'events'}).fields.events.status,'missing');
});
test('Explicit evidence is venue specific, dated and revocable',()=>{
  const proof={state:'unavailable',venueId:'v',citation:'private',explicit:true,checked:'2026-12-10',until:'2027-01-02'};
  const state=p=>inspect({category:'nightlife'},{proofs:{happy:p}}).fields.happy.status;
  assert.equal(state(proof),'unavailable');
  for(const changes of [{venueId:'elsewhere'},{until:'2026-12-18'},{explicit:false},{citation:''}])assert.equal(state({...proof,...changes}),'missing');
  assert.equal(inspect({}, {confirmed:{phone:'2026-10-01'}}).fields.phone.status,'stale');
  assert.equal(inspect({}, {confirmed:{phone:'2026-12-11'}}).fields.phone.status,'verified');
  assert.equal(inspect({}, {ownerHours:['Open']}).fields.hours.status,'conflicting');
});
test('Separate service periods and seasonal exceptions. Unknown is not a closure',()=>{
  const audit=inspect({}, {hours:{weekly:[null,'Closed','12–7 · Kitchen until 6 · Bar until 8'],exceptions:{'2026-12-25':'2–4'}}});
  assert.deepEqual(audit.fields.hours.lines,['Mon Closed','Tue 12–7','2026-12-25 2–4']);
  assert.equal(audit.fields.hours.status,'partial');
  assert.equal(audit.fields.kitchen.lines.length,1);
  assert.equal(audit.fields.bar.lines.length,1);
  assert.equal(inspect({}, {hours:{weekly:[],exceptions:{'2027-01-02':'2–4'}}}).fields.hours.status,'partial');
});
test('Only current entries, pricing precision, same-show link conflicts',()=>{
  const show={title:'A',start:'2027-01-02T18:00',ticket:'https://example.test/1'};
  const a=inspect({}, {schedule:[{kind:'live_music',repeat:'weekly',through:'2026-12-17'},{kind:'happy_hour',title:'Tea',pct:50,repeat:'weekly',weekdays:[2]}],
    events:[show,show,{...show,ticket:'https://example.test/2'}, {...show,start:'2027-01-02T21:00',ticket:'https://example.test/3'}]});
  assert.equal(a.fields.recurring.lines.length,0);
  assert.match(a.fields.happy.lines[0],/50% off/);
  assert.equal(a.fields.tickets.status,'conflicting');
  assert.equal(a.fields.tickets.lines.length,1);
  assert.match(a.fields.tickets.lines[0],/21:00/);
});
test('County, missing field, score, search and status intersect',()=>{
  assert.equal(countyOf(base),'Hamilton County, TN');
  assert.equal(countyOf({...base,state:'GA'}),undefined);
  const a=inspect({},{phone:null});
  assert.ok(matchAudit(a,{field:'phone',status:'missing',q:'gallery',band:'3',county:'Hamilton County, TN'},base.name));
  assert.equal(matchAudit(a,{field:'website'},base.name),false);
  assert.equal(matchAudit(a,{county:'Other'},base.name),false);
});
test('Admin data stays behind the existing viewer checks and service role',()=>{
  const code=readFileSync(new URL('../pages/api/admin/venue-completeness.js',import.meta.url),'utf8');
  assert.match(code,/private, no-store/);
  assert.match(code,/viewportInventoryEnabled[\s\S]*await requireAdmin\(req\)[\s\S]*canEditVenueFromProfile\(auth\)[\s\S]*rpc\('wadup_profile_audit'/);
  assert.doesNotMatch(code,/\.(insert|update|delete|upsert)\(/);
  const sql=readFileSync(new URL('../supabase/migrations/20261218123300_wadup_dev_profile_audit.sql',import.meta.url),'utf8');
  assert.match(sql,/wadup_venue_completeness\(p_actor,p_after\)/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/regional_excluded/);
});
