import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {chainEligibility,pointInTerritory,rehearseRegionalRole,selectManagerAssignments} from '../lib/regional-agent-rules.js';
import {chooseActivityIndicator} from '../lib/hot-deals.js';
import {trainingCases} from '../lib/website-training.js';

const source='https://bluemooseburgersandwings.com/location/chattanooga/';
const bounds={west:-86,east:-84.35,south:34.55,north:35.60};
const moose=JSON.parse(readFileSync(new URL('./fixtures/website-research-inputs.json',import.meta.url)))['blue-moose'];

test('territory claims shared edges once and all seven new source exercises have traces',()=>{
  for(const [lat,lng] of [[35.0456,-85.3097],[35.1595,-84.8766]])assert.ok(pointInTerritory({lat,lng},bounds));
  assert.equal(pointInTerritory({lat:35,lng:bounds.east},bounds),false);
  assert.equal(pointInTerritory({lat:35,lng:bounds.east},{...bounds,west:bounds.east,east:-83}),true);
  assert.equal(trainingCases.length,10);
  assert.ok(trainingCases.every(x=>x.run?.path?.length));
});

test('website research preserves Singo and holds the exact reviewed happy hour for conflicting terms',()=>{
  const documents=moose.documents.map(doc=>({...doc,body:doc.body.replace('Mon–Fri 2–6 PM',
    'Specials From 2pm – 6pm Monday-Friday\n1/2 off Appetizers\n1/2 off Liquor\n$2 off all Beer')}));
  const r=rehearseRegionalRole('website_research',{...moose,documents});
  assert.equal(r.series[0].title,'Singo');
  assert.equal(r.series[0].activityType,'musical_bingo');
  assert.equal(r.suppressedDuplicates,1);
  assert.equal(r.series.filter(x=>x.kind==='happy_hour').length,0);
  assert.equal(r.holds[0].evidence.url,source);
  assert.deepEqual(r.holds[0].candidate,{
    days:['mon','tue','wed','thu','fri'],start:'14:00',end:'18:00',timeZone:'America/New_York',
    discounts:[{appliesTo:'appetizers',percent:50},{appliesTo:'liquor',percent:50},{appliesTo:'beer',cents:200}],
    restrictions:null,
  });
  assert.equal(r.publicWrite,false);
});

test('discovery preserves venue identity, holds duplicates, and respects chain decisions',()=>{
  assert.equal(chainEligibility({kind:'regional_sit_down',worldwideLocations:50}),'allow');
  assert.equal(chainEligibility({kind:'regional_sit_down',worldwideLocations:51}),'review');
  assert.equal(chainEligibility({kind:'regional_sit_down'}),'review');
  assert.equal(chainEligibility({kind:'major_fast_food'}),'exclude');
  assert.equal(chainEligibility({kind:'major_fast_food',override:'allow'}),'allow');
  const venue={name:'Fixture',lat:35,lng:-85,sourceUrl:'https://example.org/location',sourceId:'official-id',chain:{independent:true}};
  assert.equal(rehearseRegionalRole('venue_discovery',{venue,bounds,permissionVerified:true}).reason,'chain_allow');
  assert.equal(rehearseRegionalRole('venue_discovery',{venue,bounds,permissionVerified:true,existing:[{sourceId:'official-id'}]}).reason,'existing_venue');
});

test('categorization uses existing taxonomy and never replaces an owner choice',()=>{
  assert.equal(rehearseRegionalRole('categorization',{category:'nightlife',subcategory:'Sports Bar',emoji:'🏈',permissionVerified:true,
    sourceUrl:'https://venue.example/',evidenceSummary:'Operator lists ongoing sports coverage and a bar menu.'}).reason,'approved_taxonomy');
  assert.equal(rehearseRegionalRole('categorization',{category:'events',subcategory:'New Category'}).reason,'category_approval_required');
  assert.equal(rehearseRegionalRole('categorization',{category:'nightlife',ownerCategory:'restaurant'}).category,'restaurant');
  assert.equal(rehearseRegionalRole('categorization',{category:'restaurant',subcategory:'Southern',permissionVerified:true,
    sourceUrl:'https://venue.example/',evidenceSummary:'The restaurant is located in Tennessee.'}).reason,'classification_evidence_required');
});

test('schedule proposals never confer approval or an indicator',()=>{
  assert.equal(rehearseRegionalRole('schedule_and_deals',{kind:'happy_hour',discountPercent:50,conflict:true,permissionVerified:true}).result,'held');
  const deal=rehearseRegionalRole('schedule_and_deals',{kind:'happy_hour',discountPercent:50,permissionVerified:true});
  assert.equal(deal.pendingHotDeal,true);
  assert.equal(deal.marker,null);
  const local={date:'2026-12-09',time:'16:00'};
  const happyHours=[{start_time:'2026-12-09T14:00',end_time:'2026-12-09T18:00'}];
  assert.equal(chooseActivityIndicator({events:[],local,happyHours,selectedDate:local.date}),'happy_hour');
  assert.equal(chooseActivityIndicator({events:[],local,happyHours,selectedDate:local.date,hasExceptionalHappyHour:true}),'exceptional_happy_hour');
});

test('maintenance preserves opening history and keeps unconfirmed or canceled openings hidden',()=>{
  const evidence={permissionVerified:true,sourceUrl:'https://example.org/official-opening'};
  assert.equal(rehearseRegionalRole('maintenance',{...evidence,change:'opening',verifiedOpen:false}).keepHidden,true);
  assert.equal(rehearseRegionalRole('maintenance',{...evidence,change:'opening_cancelled'}).retainHistory,true);
  assert.equal(rehearseRegionalRole('maintenance',{...evidence,change:'opening',verifiedOpen:true}).keepHidden,false);
});

test('Chattanooga Holiday Market evidence retains all four dates without a repeat import',()=>{
  const market='https://www.chattanoogamarket.com/event/holiday-market-dec12';
  const dates=['2026-12-12','2026-12-13','2026-12-19','2026-12-20'];
  const events=dates.map((date,i)=>({date,start:i%2?'11:00':'10:00',end:'17:00',title:'Chattanooga Holiday Market',
    venue:'Chattanooga Convention Center',public:true,sourceUrl:market,permissionVerified:true}));
  const result=rehearseRegionalRole('local_events',{events:[...events,events[0]]});
  assert.deepEqual(result.discoveries.map(x=>x.date),dates);
  assert.equal(result.duplicates,1);
  assert.ok(result.discoveries.every(x=>x.route==='categorization'));
  assert.equal(result.publicWrite,false);
});

test('manager prioritizes overdue eligible jobs, rejects unverified metered work, and caps concurrency',()=>{
  const jobs=[{id:'paid',due:1,metered:true},{id:'paused',due:2,paused:true},{id:'current',due:3,running:true},
    {id:'old',due:4,attempts:3},{id:'eligible',due:5},{id:'other',due:6},{id:'future',due:12}];
  assert.deepEqual(selectManagerAssignments(jobs,{now:10,capacity:1}).map(x=>x.id),['eligible']);
  assert.deepEqual(selectManagerAssignments(jobs,{now:10,capacity:4,paidAllowed:true}).map(x=>x.id),['eligible','other']);
});
