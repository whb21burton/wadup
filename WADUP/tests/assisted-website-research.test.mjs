import assert from 'node:assert/strict';
import {test} from 'node:test';
import {researchWebsite} from '../lib/website-research.js';
import {captureWebsiteEvidence} from '../lib/website-evidence.js';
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
    ['unverified_evidence_page','unverified_excerpt','unverified_ticket_link','unsupported_observation']);
  const blocked=reviewAssistedWebsiteProposals({...request,documents:[{...request.documents[0],access:'restricted'}]});
  assert.equal(blocked.citations.length,0);
  assert.deepEqual(slots(blocked.findings),[]);
});

test('structured assisted evidence requires ordered block citations and protects source identity',()=>{
  const source='https://venue.example/calendar';
  const ticket='https://tickets.example/e/holiday-show';
  const dining='https://tickets.example/e/dining';
  const venue={id:'venue',timeZone:'America/New_York',officialHosts:['venue.example'],
    sources:[{url:source,channel:'rendered'}],ticketHosts:['tickets.example']};
  const observation={type:'event',title:'Holiday Concert',start:'2026-12-19T19:00',sourceId:'holiday',ticket};
  const proposal={url:source,blockIds:['b1','b2'],excerpt:'Holiday Concert December 19 at 7 PM',observation};
  const request={venue,checkedOn:'2026-12-12',documents:[{url:source,channel:'rendered',access:'permitted',blocks:[
    {id:'b1',text:'Holiday Concert'},
    {id:'b2',text:'December 19 at 7 PM',links:[{url:ticket,text:'Get tickets'},{url:dining,text:'Reserve a table'}]},
  ]}],proposals:[proposal,
    {...proposal,blockIds:['b2','b1'],excerpt:'December 19 at 7 PM Holiday Concert'},
    {...proposal,observation:{...observation,ticket:dining}}]};
  const reviewed=reviewAssistedWebsiteProposals(request);
  assert.equal(reviewed.status,'private_review');
  assert.equal(reviewed.findings.events[0].ticketUrl,ticket);
  assert.deepEqual(reviewed.rejected.map(entry=>entry.reason),['invalid_evidence_block_ids','unverified_ticket_link']);
  const protectedResult=reviewAssistedWebsiteProposals({...request,existing:[{venueId:'venue',sourceId:'holiday',
    ownerCorrected:true,title:'Holiday Concert',date:'2026-12-19',time:'19:00'}]});
  assert.equal(protectedResult.findings.events.length,0);
  assert.equal(protectedResult.findings.holds[0].reason,'owner_correction');
});

test('collection retains heading scope, table cells and approved-scheme link context',()=>{
  const ticket={textContent:'Get tickets',getAttribute:()=>'/events/ticket'};
  const invalid={textContent:'Other link',getAttribute:()=> 'javascript:void(0)'};
  const time={textContent:'7 PM',getAttribute:()=> '2026-12-19T19:00:00-05:00'};
  const node=(tag,textContent,queries={},hidden=false)=>({tagName:tag,textContent,
    closest:()=>hidden?{}:null,querySelectorAll:key=>queries[key]??[]});
  const root={querySelectorAll:()=>[
    node('h1','Venue calendar'), node('h2','December concerts'),
    node('p','Hidden false event',{},true),
    node('tr','Special show 7 PM',{'th,td':[node('td','Special show'),node('td','7 PM')],
      'a[href]':[ticket,invalid],'time[datetime]':[time]}),
  ]};
  const result=captureWebsiteEvidence(root,'https://venue.example/calendar/');
  assert.equal(result.truncated,false);
  assert.equal(result.blocks.length,3);
  assert.deepEqual(result.blocks[2],{id:'b3',kind:'tr',text:'Special show | 7 PM',
    headings:['Venue calendar','December concerts'],cells:['Special show','7 PM'],
    links:[{text:'Get tickets',url:'https://venue.example/events/ticket'}],
    times:[{text:'7 PM',datetime:'2026-12-19T19:00:00-05:00'}]});
});

test('explicit monthly and alternate-week evidence cannot become a weekly series',()=>{
  const url='https://venue.example/calendar';
  const venue={id:'venue',timeZone:'America/New_York',officialHosts:['venue.example'],sources:[{url,channel:'site'}]};
  const blocks=[
    {id:'b1',text:'Dinner with the Dolls is 9–11 PM',headings:['1ST & 3RD SATURDAY OF THE MONTH']},
    {id:'b2',text:'Trivia every other Tuesday from 7 PM to 9 PM'},
    {id:'b3',text:'Bingo every Monday from 7 PM to 9 PM'},
  ];
  const proposals=blocks.map((block,index)=>({url,blockIds:[block.id],excerpt:block.text,
    observation:{type:'series',kind:'activity',title:['Dinner with the Dolls','Trivia','Bingo'][index],recurrence:'weekly',
      days:[['Saturday','Tuesday','Monday'][index]],startTime:'19:00',endTime:'21:00'}}));
  const result=reviewAssistedWebsiteProposals({venue,checkedOn:'2026-12-12',documents:[{url,channel:'site',access:'permitted',blocks}],proposals});
  assert.deepEqual(result.findings.series.map(row=>row.title),['Bingo']);
  assert.deepEqual(result.rejected.map(row=>row.reason),['nonweekly_evidence_for_weekly_series','nonweekly_evidence_for_weekly_series']);
});

test('hours for a named offsite market cannot become an activity of the source venue',()=>{
 const url='https://venue.example/';
 const venue={id:'venue',label:"Ruddle's Bread & Book",timeZone:'America/New_York',officialHosts:['venue.example'],sources:[{url,channel:'site'}]};
 const blocks=[{id:'b1',text:'Every Sunday 11:00 am - 2:00 pm',headings:['Farmers on First']},{id:'b2',text:'on Frist Street Square',headings:['Farmers on First']}];
 const proposal={url,blockIds:['b1'],excerpt:blocks[0].text,observation:{type:'series',kind:'special',title:'Grocery Market',days:['Sunday'],recurrence:'weekly',startTime:'11:00',endTime:'14:00'}};
 const result=reviewAssistedWebsiteProposals({venue,checkedOn:'2026-12-12',documents:[{url,channel:'site',access:'permitted',blocks}],proposals:[proposal]});
 assert.equal(result.findings.series.length,0);
 assert.equal(result.rejected[0].reason,'schedule_venue_attribution_unverified');
});

test('retained Big Chill and Basecamp facts preserve monthly ordinals and exact untimed prices',()=>{
 const url='https://venue.example/';
 const venue={id:'venue',label:'Venue',timeZone:'America/New_York',officialHosts:['venue.example'],sources:[{url,channel:'site'}]};
 const blocks=[
  {id:'b1',text:'Dinner with the Dolls: 9–11 PM, 18 and up, no cover.',headings:['1ST & 3RD SATURDAY OF THE MONTH']},
  {id:'b2',text:'Wing Wednesday: wings 99 cents.'},
  {id:'b3',text:'Tuesday $4 beers with a burger purchase.'},
  {id:'b4',text:'Demo trivia every other Tuesday 7–9 PM.'},
 ];
 const monthly={type:'series',kind:'activity',title:'Dinner with the Dolls',recurrence:'monthly',days:['Saturday'],monthOrdinals:[1,3],startTime:'21:00',endTime:'23:00',restrictions:'18 and up, no cover'};
 const special={type:'series',kind:'special',title:'Wing Wednesday',recurrence:'weekly',days:['Wednesday'],offerPrices:[{item:'wings',amount:'0.99',currency:'USD'}]};
 const tuesday={...special,title:'Burger purchase offer',days:['Tuesday'],restrictions:'with a burger purchase',offerPrices:[{item:'beers',amount:'4',currency:'USD'}]};
 const alternate={type:'series',kind:'trivia',title:'Demo trivia',recurrence:'alternating_week',days:['Tuesday'],startTime:'19:00',endTime:'21:00'};
 const proposal=(index,observation)=>({url,blockIds:[blocks[index].id],excerpt:blocks[index].text,observation});
 const result=reviewAssistedWebsiteProposals({venue,checkedOn:'2026-12-12',documents:[{url,channel:'site',access:'permitted',blocks}],proposals:[
  proposal(0,monthly),proposal(1,special),proposal(2,tuesday),proposal(3,alternate),proposal(0,{...monthly,monthOrdinals:[1,2]}),
  proposal(3,{...alternate,anchorDate:'2026-12-22'}),proposal(2,{...tuesday,offerPrices:[{item:'beers',amount:'5',currency:'USD'}]}),
 ]});
 const [show,wings,burger,trivia]=result.findings.series;
 assert.deepEqual(show.monthOrdinals,[1,3]);
 assert.equal(wings.start,null);
 assert.equal(wings.end,null);
 assert.equal(wings.offerPrices[0].lowCents,99);
 assert.equal(burger.restrictions,'with a burger purchase');
 assert.equal(burger.offerPrices[0].lowCents,400);
 assert.equal(trivia.anchorRequired,true);
 assert.deepEqual(result.rejected.map(item=>item.reason),['unsupported_recurrence_details','unsupported_recurrence_details','unsupported_offer_price']);
});

test('showtime validation rejects crossed ticket destinations even when both links are cited',()=>{
 const url='https://venue.example/', first='https://tickets.example/early',last='https://tickets.example/late';
 const venue={id:'venue',label:'Venue',timeZone:'America/New_York',officialHosts:['venue.example'],sources:[{url,channel:'site'}],ticketHosts:['tickets.example']};
 const blocks=[{id:'b1',text:'Winter concert December 18 at 6 PM',links:[{text:'Tickets',url:first}]},
  {id:'b2',text:'Winter concert December 18 at 9 PM',links:[{text:'Tickets',url:last}]}];
 const observation={type:'event',title:'Winter concert',start:'2026-12-18',startTime:'18:00',ticket:first};
 const proposal={url,blockIds:['b1','b2'],excerpt:blocks.map(block=>block.text).join(' '),observation};
 const result=reviewAssistedWebsiteProposals({venue,checkedOn:'2026-12-12',documents:[{url,access:'permitted',channel:'site',blocks}],proposals:[proposal,
  {...proposal,observation:{...observation,startTime:'21:00',ticket:last}},{...proposal,observation:{...observation,ticket:last}}]});
 assert.deepEqual(result.findings.events.map(row=>row.ticketUrl),[first,last]);
 assert.equal(result.rejected[0].reason,'ticket_showtime_attribution_unverified');
});

test('expired shows and ambiguous same-block tickets stay out of current private findings',()=>{
 const url='https://venue.example/', first='https://tickets.example/a',last='https://tickets.example/b';
 const venue={id:'venue',upcomingOnly:true,timeZone:'America/New_York',officialHosts:['venue.example'],sources:[{url,channel:'site'}],ticketHosts:['tickets.example']};
 const text='Winter concert December 18 at 6 PM or 9 PM';
 const proposal={url,blockIds:['b1'],excerpt:text,observation:{type:'event',title:'Winter concert',start:'2026-12-18',startTime:'18:00',ticket:first}};
 const run=withLabels=>reviewAssistedWebsiteProposals({venue,checkedOn:'2026-12-12',documents:[{url,channel:'site',access:'permitted',blocks:[
  {id:'b1',text,links:[{url:first,text:withLabels?'6 PM Tickets':'Tickets'},{url:last,text:withLabels?'9 PM Tickets':'Tickets'}]},
 ]}],proposals:[proposal,{...proposal,observation:{...proposal.observation,start:'2026-12-11'}}]});
 assert.deepEqual(run(false).rejected.map(item=>item.reason),['ticket_showtime_attribution_unverified','expired_showtime']);
 assert.equal(run(true).findings.events[0].ticketUrl,first);
});
