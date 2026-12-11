import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validateVenueProfileCaptures} from '../lib/venue-profile-research-validation.js';

const url='https://restaurant.example/contact/';
const policy={url,venueId:'one',profileUrl:'https://restaurant.example/',branchAddress:'12 Main',
  locality:'Dunlap',reuse:'verified_facts',timeZone:'America/Chicago'};
const capture={url,access:'permitted',address:'12 Main Street, Dunlap, TN',phone:'423-555-0142',
  hours:['Mon–Thu: 11:00–20:00','Sun: closed']};
const run=(venue={},policies=[policy],captures=[capture])=>
  validateVenueProfileCaptures({venue:{id:'one',...venue},policies,captures});

test('validates private profile facts, explicit closures and omitted weekdays',()=>{
  const out=run();
  assert.deepEqual(out.staged.map(x=>x.field),['website','address','phone','hours']);
  assert.equal(out.staged[2].value,'+14235550142');
  assert.equal(run({},[policy],[{...capture,address:'12 Main Street, Suite 4, Dunlap, TN'}]).staged[1].value,'12 Main Street, Suite 4');
  assert.match(out.staged[3].value,/sun closed.*America\/Chicago/);
  assert.ok(!out.staged[3].value.includes('fri'));
  assert.equal(out.held.length,0);
});

test('holds changed/claimed listings, restricted sources and shared or wrong branches',()=>{
  assert.equal(run({protected:true}).held[0].reason,'owner_or_admin_protected');
  assert.equal(run({},[{...policy,sharedBranch:true}]).held[0].reason,'branch_identity');
  assert.equal(run({},[policy],[{...capture,url:'https://other.example/'}]).held[0].reason,'source_permission');
  assert.equal(run({},[policy],[{...capture,address:'112 Main Street, Dunlap, TN'}]).held[0].reason,'branch_identity');
  assert.equal(run({},[{...policy,reuse:'restricted'}]).staged.length,0);
  assert.equal(run({},[{...policy,locationChange:true}]).held[0].reason,'location_change');
  assert.ok(run({fields:{phone:'423-555-0141'}}).held.some(row=>row.reason==='existing_value'));
  assert.ok(run({fields:{phone:'(423) 555-0142'}}).unchanged.some(row=>row.field==='phone'));
});

test('holds conflicting or complex hours and other competing current facts',()=>{
  const out=run({},[policy],[capture,{...capture,phone:'423-555-0143',hours:['Thu: 11:00–21:00','Fri: 20:00–03:00']}]);
  assert.ok(out.held.some(row=>row.reason==='conflicting_or_complex_hours'));
  assert.ok(out.held.some(row=>row.reason==='conflicting_values'&&row.field==='phone'));
  assert.ok(!out.staged.some(row=>row.field==='hours'||row.field==='phone'));
});

test('holds identical clock values from contradictory venue time zones',()=>{
  const alternate='https://restaurant.example/hours/';
  const out=run({},[policy,{...policy,url:alternate,timeZone:'America/New_York'}],[capture,{...capture,url:alternate}]);
  assert.ok(out.held.some(row=>row.reason==='conflicting_or_complex_hours'));
});
