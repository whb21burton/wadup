import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {findResearchLinks,researchWebsite} from '../lib/website-research.js';

const read = name => JSON.parse(readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8'));
const inputs=read('website-research-inputs.json');
const expected=read('website-research-expected.json');
const projectEvent=x=>[x.title,x.date,x.time,x.ticketUrl,...(x.price?[x.price.lowCents]:[])];
const projectSeries=x=>[x.title,x.kind,x.days,x.start,x.end,...(x.price?[x.price.lowCents]:[])];
const totals={expected:0,matched:0,unexpected:0,missed:0,duplicates:0};
const parts=[];
for(const [id,input] of Object.entries(inputs)){
  const findings=researchWebsite(input);
  const actual={
    events:findings.events.map(projectEvent),
    series:findings.series.map(projectSeries),
    cancellations:findings.cancellations.map(x=>[x.title,x.date,x.time]),
  };
  const unique=new Set(findings.events.map(x=>x.id));
  const duplicates=findings.events.length-unique.size;
  totals.duplicates+=duplicates;
  for(const kind of Object.keys(actual)){
    const a=actual[kind].map(JSON.stringify),e=expected[id][kind].map(JSON.stringify);
    totals.expected+=e.length;
    totals.matched+=e.filter(x=>a.includes(x)).length;
    totals.missed+=e.filter(x=>!a.includes(x)).length;
    totals.unexpected+=a.filter(x=>!e.includes(x)).length;
  }
  parts.push({id,actual,duplicates,findings});
}
console.log('Manual source snapshot normalization:',JSON.stringify(totals));
for(const {id,actual,duplicates,findings} of parts){
  test('verified snapshot: '+id,()=>{
    assert.deepEqual(actual,expected[id]);
    assert.equal(duplicates,0);
    assert.ok([...findings.events,...findings.series,...findings.cancellations].every(item=>item.evidence.verifiedOn===inputs[id].checkedOn));
    if(id==='blue-moose'){ assert.ok(findings.holds.some(x=>x.reason==='conflicting_happy_hour_terms')); assert.equal(findings.suppressedDuplicates,1); }
    if(id==='tivoli')assert.equal(findings.coverage[0].status,'inconclusive');
  });
}

const venue={id:'fixture',timeZone:'America/New_York',aliases:['Venue A'],officialHosts:['example.org'],ticketHosts:['example.org','box.example.org'],embeddedHosts:['calendar.example.org'],sources:[{url:'https://example.org/calendar',channel:'calendar'}]};
const run=(documents,existing=[])=>researchWebsite({venue,documents,existing,checkedOn:'2026-12-09'});
const doc=(format,data)=>({url:venue.sources[0].url,channel:'calendar',access:'permitted',format,...data});
const holiday={type:'event',title:'One Show',start:'2026-12-09T19:00'};
test('discovers only approved hosts, retaining a permission gate',()=>{
  const found=findResearchLinks('<a href="/events">Events</a><a href="/winter.pdf">Winter</a><iframe src="https://calendar.example.org/season"></iframe><a href="https://unapproved.example/calendar">Calendar</a>',venue.sources[0].url,venue);
  assert.deepEqual(found.map(x=>x.channel),['calendar','pdf','embedded']);
  assert.ok(found.every(x=>x.requiresPermissionCheck));
});
test('reads HTML JSON-LD, enforces a branch match, parses price and does not create missing links',()=>{
  const node={'@type':'MusicEvent',name:'HTML show',startDate:'2026-12-10T01:00:00Z',location:{name:'Venue A'},offers:{price:'12.90',priceCurrency:'USD'}};
  const body='<script type="application/ld+json">'+JSON.stringify({'@graph':[node,{...node,name:'Wrong branch',location:{name:'Venue B'}}]})+'</script>';
  const r=run([doc('html',{body})]);
  assert.deepEqual(r.events.map(projectEvent),[['HTML show','2026-12-09','20:00',null,1290]]);
});
test('reads ICS while routing complex recurrence and preserving explicit cancellation',()=>{
  const body=['BEGIN:VEVENT','SUMMARY:ICS Show','DTSTART;TZID=America/New_York:20261212T190000','STATUS:CANCELLED','UID:official-ics1','END:VEVENT','BEGIN:VEVENT','SUMMARY:Monthly Show','DTSTART;TZID=America/New_York:20261212T190000','RRULE:FREQ=MONTHLY;BYDAY=2SA','EXDATE;TZID=America/New_York:20270109T190000','END:VEVENT'].join('\r\n');
  const r=run([doc('ical',{body})]);
  assert.equal(r.events.length,0);
  assert.equal(r.cancellations[0].sourceId,'official-ics1');
  assert.equal(r.holds[0].reason,'calendar_recurrence');
});
test('preserves showtime-specific tickets, rejects shared or missing URLs, and deduplicates',()=>{
  const early={...holiday,ticket:'https://box.example.org/event/one-early'};
  const late={...holiday,start:'2026-12-09T21:00',ticket:'https://box.example.org/event/one-late'};
  const r=run([doc('notes',{observations:[early,late,early,{...holiday,title:'Unpriced',ticket:null}]})]);
  assert.deepEqual(r.events.map(x=>x.ticketUrl),[early.ticket,null,late.ticket]);
  assert.equal(r.suppressedDuplicates,1);
});
test('protects corrected and withdrawn records and labels exact existing matches for reconciliation',()=>{
  const r=run([doc('notes',{observations:[{...holiday,sourceId:'a'}, {...holiday,title:'Existing'}]})],[
    {venueId:venue.id,sourceId:'a',ownerCorrected:true,title:'Corrected',date:'2026-12-11',time:'19:00'},
    {venueId:venue.id,id:'e1',title:'Existing',date:'2026-12-09',time:'19:00'},
  ]);
  assert.equal(r.events.length,1);
  assert.equal(r.events[0].disposition,'reconcile');
  assert.equal(r.existingMatches[0].existingId,'e1');
  assert.equal(r.holds[0].reason,'owner_correction');
});
test('holds conflicting prices, changed times, incomplete evidence and ambiguous clocks',()=>{
  const r=run([doc('notes',{observations:[
    {...holiday,price:{amount:10,currency:'USD'}},
    {...holiday,price:{amount:11,currency:'USD'}},
    {...holiday,title:'Missing time',start:'2026-12-09'},
    {...holiday,title:'DST ambiguity',start:'2026-11-01T01:30'},
    {...holiday,title:'DST gap',start:'2026-03-08T02:30'},
    {...holiday,title:'Rescheduled',state:'EventRescheduled',priorStart:'2026-12-09T18:00'},
  ]})]);
  assert.equal(r.events.length,0);
  assert.ok(r.holds.some(x=>x.reason==='conflicting_event_details'));
  assert.ok(r.holds.some(x=>x.reason==='rescheduled'));
  assert.equal(r.holds.filter(x=>x.reason==='verify_time_or_status').length,3);
});
test('requires exact verified source and does not process restricted input',()=>{
  const observations=[holiday];
  const r=run([doc('notes',{observations,access:'restricted'}),doc('notes',{observations,url:venue.sources[0].url+'/other'})]);
  assert.equal(r.events.length,0);
  assert.deepEqual(r.coverage.map(x=>x.status),['restricted','unverified']);
});


test('reviewed rendered evidence preserves a closure without accepting an unapproved alternative',()=>{
 const source='https://example.org/visit';
 const proposal={url:source,channel:'rendered',format:'notes',access:'permitted',observations:[
   {type:'closed_day',day:'Wednesday'},
 ]};
 const checked=researchWebsite({venue:{...venue,sources:[{url:source,channel:'rendered'}]},
   checkedOn:'2026-12-11',documents:[proposal,{...proposal,url:'https://unapproved.example/visit',observations:[{type:'closed_day',day:'Friday'}]}]});
 assert.deepEqual(checked.closedDays.map(item=>[item.day,item.evidence.channel,item.evidence.url]),[['wed','rendered',source]]);
 assert.deepEqual(checked.coverage.map(item=>item.status),['checked','unverified']);
});
