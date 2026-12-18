import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {summarizeProfiles,geography,historyRows} from '../lib/profile-summary.js';
const row=(id,city,phone,conflict=false)=>({id,city,state:'TN',audit:{score:50,county:'Hamilton',contested:conflict,bound:id===1,fields:{
  address:{status:'recorded',lines:['Unit A']},phone:{status:phone,lines:phone==='missing'?[]:['x']},
  website:{status:'missing',lines:[]},hours:{status:'partial',lines:['Sun closed']},
}}});
test('Distinct profiles, partial hours and cited current evidence are separate',()=>{
 const a=row(1,'Hixson','verified'),b=row(2,'Chattanooga','verified',true),c=row(3,'Chattanooga','missing');
 assert.deepEqual(summarizeProfiles([a,b,c]),{total:3,mean:50,verified:1,awaiting:2,conflicts:1,bound:1,phone:1,address:0,hours:0,website:3});
 assert.equal(geography([a,b,c],'city')[0].total,2);
 assert.equal(geography([a,b,c],'county').length,1);
 assert.throws(()=>summarizeProfiles([a,a]));
 assert.equal(summarizeProfiles([row(4,'Test','stale')]).verified,0);
 assert.equal(summarizeProfiles([]).mean,null);
});
test('No invented daily observations or double counting across Monday and month boundaries',()=>{
 const days=['2027-01-04','2026-12-31','2027-01-03','2026-12-28'].map(day=>({day}));
 assert.equal(historyRows(days,'day').length,4);
 assert.deepEqual(historyRows(days,'week').map(x=>x.day),['2027-01-04','2027-01-03']);
 assert.deepEqual(historyRows(days,'month').map(x=>x.day),['2027-01-04','2026-12-31']);
});
test('Protected summary accepts no caller-supplied metrics',()=>{
 const code=readFileSync(new URL('../pages/api/admin/venue-completeness.js',import.meta.url),'utf8');
 assert.match(code,/canEditVenueFromProfile[\s\S]*req.method==='POST'[\s\S]*p_actor:auth.user.id,p_totals:save\?summarizeProfiles\(inventory\):null/);
 assert.doesNotMatch(code,/req.body/);
 const sql=readFileSync(new URL('../supabase/migrations/20261218131752_wadup_dev_profile_history.sql',import.meta.url),'utf8');
 for(const re of [/enable row level security/,/role='super_admin'/,/is_suspended/,/from public,anon,authenticated/,/America\/New_York/,/on conflict\(measured_day\)/])assert.match(sql,re);
});
