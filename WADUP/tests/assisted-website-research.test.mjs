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

test('Il Primo half-price wine is a percent and cannot become a $50 discount',()=>{
 const url='https://primochattanooga.com/northshore-chattanooga-restaurant/';
 const venue={id:'il',timeZone:'America/New_York',officialHosts:['primochattanooga.com'],sources:[{url,channel:'site'}]};
 const text='Happy Hour Monday - Friday 4pm to 6pm Half price wineby the glass $5 Draft Beers $5 Well Cocktails';
 const base={type:'series',kind:'happy_hour',title:'Happy Hour',recurrence:'weekly',days:['mon','tue','wed','thu','fri'],
  startTime:'16:00',endTime:'18:00',offerPrices:[{item:'Draft Beers',amount:5,currency:'USD'},{item:'Well Cocktails',amount:5,currency:'USD'}]};
 const proposal=discount=>({url,blockIds:['b1'],excerpt:text,observation:{...base,discounts:[discount]}});
 const output=reviewAssistedWebsiteProposals({venue,checkedOn:'2026-12-13',documents:[{url,channel:'site',access:'permitted',blocks:[{id:'b1',text}]}],proposals:[
  proposal({appliesTo:'wine by the glass',cents:5000}),proposal({appliesTo:'draft beers',percent:50}),
  proposal({appliesTo:'wine by the glass',percent:50}),proposal({appliesTo:'wine by the glass',percent:40}),
 ]});
 assert.deepEqual(output.findings.series[0].discounts,[{appliesTo:'wine by the glass',percent:50}]);
 assert.deepEqual(output.rejected.map(x=>x.reason),Array(3).fill('unsupported_discount'));
});

test('monthly performance is deduplicated even when the proposals assign different entertainment types',()=>{
 const url='https://bigchillchatt.com/events/';
 const venue={id:'chill',timeZone:'America/New_York',officialHosts:['bigchillchatt.com'],sources:[{url,channel:'site'}]};
 const text='1st & 3rd Saturday of the month Dinner with the Dolls 9 PM to 11 PM 18 & up. No cover.';
 const proposal=kind=>({url,blockIds:['b1'],excerpt:text,observation:{type:'series',title:'Dinner with the Dolls',kind,
  recurrence:'monthly',days:['sat'],monthOrdinals:[1,3],startTime:'21:00',endTime:'23:00',restrictions:'18 & up. No cover.'}});
 const result=reviewAssistedWebsiteProposals({venue,checkedOn:'2026-12-13',documents:[
  {url,channel:'site',access:'permitted',blocks:[{id:'b1',text}]}
 ],proposals:[proposal('live_music'),proposal('activity')]});
 assert.equal(result.findings.series.length,1);
 assert.equal(result.findings.series[0].kind,'activity');
 assert.equal(result.findings.suppressedDuplicates,1);
});

test('Hunter date-only listing cannot invent a time; a detailed 2–4 PM range can ground both endpoints',()=>{
 const url='https://www.huntermuseum.org/events';
 const venue={id:'hunter',timeZone:'America/New_York',officialHosts:['www.huntermuseum.org'],sources:[{url,channel:'site'}]};
 const listing='Sunday Studio Sunday, December 13 December 13, 2026';
 const details='Sunday Studio December 13, 2026 2–4 PM. General admission applies.';
 const event={type:'event',title:'Sunday Studio',start:'2026-12-13',startTime:'14:00',end:'2026-12-13T16:00'};
 const make=(id,excerpt,observation=event)=>({url,blockIds:[id],excerpt,observation});
 const out=reviewAssistedWebsiteProposals({venue,checkedOn:'2026-12-13',documents:[{url,channel:'site',access:'permitted',
  blocks:[{id:'b1',text:listing},{id:'b2',text:details}]}],proposals:[
  make('b1',listing),make('b2',details),make('b2',details,{...event,start:'2026-12-14'}),
 ]});
 assert.equal(out.findings.events[0].endInstant,'2026-12-13T21:00:00.000Z');
 assert.deepEqual(out.rejected.map(x=>x.reason),['unverified_dated_showtime','unverified_dated_showtime']);
});

test('a sold-out performance stays scheduled and a suggested donation stays out of admission price',()=>{
 const url='https://venue.example/';
 const venue={id:'v',timeZone:'America/New_York',officialHosts:['venue.example'],sources:[{url,channel:'site'}]};
 const title='Sunday program';
 const text='Sunday program December 20, 2026 at 1:30–3 PM. Suggested $5 donation. Sold out.';
 const event={type:'event',title,start:'2026-12-20',startTime:'13:30',end:'2026-12-20T15:00'};
 const make=observation=>({url,excerpt:text,blockIds:['b1'],observation});
 const out=reviewAssistedWebsiteProposals({venue,checkedOn:'2026-12-13',documents:[{url,access:'permitted',channel:'site',
  blocks:[{id:'b1',text}]}],proposals:[make({...event,state:'canceled'}),make({...event,price:{amount:5,currency:'USD'}}),
   make({...event,restrictions:'Suggested $5 donation. Sold out.'})]});
 assert.equal(out.findings.events[0].status,'scheduled');
 assert.equal(out.findings.events[0].price,null);
 assert.equal(out.findings.cancellations.length,0);
 assert.equal(out.rejected.length,2);
});

test('explicit operating hour ranges cannot be borrowed between two cited weekday groups',()=>{
  const url='https://venue.example/';
  const venue={id:'venue',timeZone:'America/New_York',officialHosts:['venue.example'],sources:[{url,channel:'site'}]};
  const blocks=[{id:'b1',text:'Sunday 8:00 am - 2:00 pm'},{id:'b2',text:'Wed - Sat 8:00 am - 4:00 pm'}];
  const common={type:'series',title:'Business Hours',kind:'business_hours',recurrence:'weekly',startTime:'08:00'};
  const proposals=[
    {url,blockIds:['b1','b2'],excerpt:blocks.map(block=>block.text).join(' '),
      observation:{...common,days:['sun','wed','thu','fri','sat'],endTime:'14:00'}},
    {url,blockIds:['b1'],excerpt:blocks[0].text,observation:{...common,days:['sun'],endTime:'14:00'}},
    {url,blockIds:['b2'],excerpt:blocks[1].text,observation:{...common,days:['wed','thu','fri','sat'],endTime:'16:00'}},
  ];
  const check=reviewAssistedWebsiteProposals({venue,checkedOn,documents:[{url,channel:'site',access:'permitted',blocks}],proposals});
  assert.deepEqual(check.rejected,[{index:0,reason:'unsupported_business_hours'}]);
  assert.deepEqual(check.findings.series.map(({days,end})=>({days,end})),[
    {days:['sun'],end:'14:00'},{days:['wed','thu','fri','sat'],end:'16:00'},
  ]);
});
