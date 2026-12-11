import assert from 'node:assert/strict';
import {test} from 'node:test';
import {researchWebsite} from '../lib/website-research.js';
import {reviewAssistedWebsiteProposals} from '../lib/assisted-website-research.js';

import {websiteCases} from '../scripts/local-website-benchmark.mjs';

const checkedOn='2026-12-11';
const sharedEvidence=id=>websiteCases.find(entry=>entry.id===id).evidence;
const cases=[
  {
    url:'https://www.inmansocial.com/',zone:'America/New_York',
    evidence:sharedEvidence('inman-hours'),
    picks:[
      {type:'closed_day',day:'sun'},
      {type:'closed_day',day:'mon'},
      {type:'series',kind:'business_hours',title:'Dining hours',recurrence:'weekly',days:['tue','wed','thu','fri','sat'],startTime:'17:00',endTime:'21:00'},
    ],
    expected:['closed mon','closed sun','business_hours tue,wed,thu,fri,sat 17:00 21:00'],
  },
  {
    url:'https://topoftherockbrewery.com/',zone:'America/Chicago',
    evidence:sharedEvidence('top-of-rock-hours'),
    picks:[
      {type:'series',kind:'business_hours',title:'Dining hours',recurrence:'weekly',days:['mon','tue','wed','thu'],startTime:'11:00',endTime:'21:00'},
      {type:'series',kind:'business_hours',title:'Dining hours',recurrence:'weekly',days:['fri'],startTime:'11:00',endTime:'22:00'},
      {type:'series',kind:'business_hours',title:'Brunch hours',recurrence:'weekly',days:['sat','sun'],startTime:'10:00',endTime:'15:00'},
      {type:'series',kind:'business_hours',title:'Dinner hours',recurrence:'weekly',days:['sat'],startTime:'15:00',endTime:'22:00'},
      {type:'series',kind:'business_hours',title:'Dinner hours',recurrence:'weekly',days:['sun'],startTime:'15:00',endTime:'21:00'},
    ],
    expected:['business_hours mon,tue,wed,thu 11:00 21:00','business_hours fri 11:00 22:00',
      'business_hours sun,sat 10:00 15:00','business_hours sat 15:00 22:00','business_hours sun 15:00 21:00'],
  },
  {
    url:'https://aubreysrestaurants.com/cleveland/',zone:'America/New_York',
    evidence:sharedEvidence('aubreys-activities'),
    picks:[
      {type:'series',kind:'activity',title:'Singo',recurrence:'weekly',days:['thu'],startTime:'19:00'},
      {type:'series',kind:'trivia',title:'Trivia',recurrence:'weekly',days:['sun'],startTime:'19:00'},
    ],
    expected:['activity thu 19:00','trivia sun 19:00'],
  },
];

const input=fixture=>{
  const channel='site',url=fixture.url;
  return {checkedOn,venue:{id:'sample',timeZone:fixture.zone,officialHosts:[new URL(url).hostname],sources:[{url,channel}]},
    documents:[{url,channel,access:'permitted',format:'html',body:'<p>'+fixture.evidence+'</p>',visibleText:fixture.evidence}],
    proposals:fixture.picks.map(observation=>({url,excerpt:fixture.evidence,observation}))};
};
const slots=result=>[...result.closedDays.map(record=>'closed '+record.day),
  ...result.series.map(record=>[record.kind,record.days.join(','),record.start,record.end].filter(Boolean).join(' '))].sort();

test('supervised Codex proposals and the deterministic HTML adapter use the same bounded official facts',()=>{
  for(const fixture of cases){
    const request=input(fixture);
    assert.deepEqual(slots(researchWebsite(request)),[]);
    const out=reviewAssistedWebsiteProposals(request);
    assert.equal(out.status,'private_review');
    assert.deepEqual(slots(out.findings),fixture.expected.slice().sort());
    assert.equal(out.findings.series.every(record=>record.timeZone===fixture.zone),true);
    assert.equal(out.findings.series.find(record=>record.title==='Singo')?.activityType,
      fixture.url.includes('aubreys')?'musical_bingo':undefined);
    assert.deepEqual(out.rejected,[]);
  }
});

test('supervised intake rejects unsupported evidence and tickets and deduplicates accepted proposals',()=>{
  const request=input(cases[2]);
  const first=request.proposals[0];
  request.proposals.push(first,{...first,url:'https://other.example/'},{...first,excerpt:'A fabricated schedule entry'},
    {...first,observation:{...first.observation,ticket:'https://other.example/buy'}},
    {...first,observation:{...first.observation,type:'publication'}});
  const reviewed=reviewAssistedWebsiteProposals(request);
  assert.equal(reviewed.findings.suppressedDuplicates,1);
  assert.deepEqual(reviewed.rejected.map(item=>item.reason),
    ['unverified_excerpt','unverified_excerpt','unverified_ticket_link','unsupported_observation']);
  const blocked=reviewAssistedWebsiteProposals({...request,documents:[{...request.documents[0],access:'restricted'}]});
  assert.equal(blocked.citations.length,0);
  assert.deepEqual(slots(blocked.findings),[]);
});
