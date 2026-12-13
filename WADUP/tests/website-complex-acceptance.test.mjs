import assert from 'node:assert/strict';
import test from 'node:test';
import { createWebsiteResearchSession } from '../scripts/website-research-codex.mjs';
import { runComplexScheduleAcceptance } from '../scripts/website-complex-acceptance.mjs';
import { diagnosticRetentionPolicy } from '../scripts/website-private-diagnostics.mjs';

const url = 'https://club.example/';
const scope = {id:'club',label:'Test Club',origin:new URL(url).origin,url,time_zone:'America/New_York'};
const checkedOn = '2026-12-13';

const fixtures = [
  ['percentage_discount','Happy Hour every Tuesday 4 PM to 6 PM. Half-price wine.',
    {type:'series',kind:'happy_hour',title:'Happy Hour',days:['tue'],recurrence:'weekly',startTime:'16:00',endTime:'18:00',discounts:[{appliesTo:'wine',percent:50}]},
    {group:'series',kind:'happy_hour',title:'Happy Hour',days:['tue'],recurrence:'weekly',start:'16:00',end:'18:00',discounts:[{appliesTo:'wine',percent:50}]}],
  ['monthly_recurrence','Monthly Bingo first and third Saturday of the month at 7 PM.',
    {type:'series',kind:'activity',title:'Monthly Bingo',days:['sat'],recurrence:'monthly',monthOrdinals:[1,3],startTime:'19:00'},
    {group:'series',kind:'activity',title:'Monthly Bingo',days:['sat'],recurrence:'monthly',monthOrdinals:[1,3],start:'19:00'}],
  ['alternating_week','Vinyl Swap every other Saturday starting 2026-12-19 at 7 PM.',
    {type:'series',kind:'activity',title:'Vinyl Swap',days:['sat'],recurrence:'alternating_week',anchorDate:'2026-12-19',startTime:'19:00'},
    {group:'series',kind:'activity',title:'Vinyl Swap',days:['sat'],recurrence:'alternating_week',anchorDate:'2026-12-19',start:'19:00',anchorRequired:false}],
  ['dated_showtime','Winter Concert December 19, 2026. Doors 5 PM. Show 6 PM.',
    {type:'event',title:'Winter Concert',start:'2026-12-19',startTime:'18:00'},
    {group:'events',title:'Winter Concert',date:'2026-12-19',time:'18:00',status:'scheduled'}],
].map(([capability,snippet,observation,expected])=>({
  id:capability,capability,source:'synthetic',scope,checkedOn,pages:[{url,access:'permitted',html:'<p>'+snippet+'</p>'}],
  control:{required:[{url,snippets:[snippet]}],proposals:[{url,snippets:[snippet],observation}]},expected:[expected],
}));

const offsite = 'Outdoor Market December 20, 2026 at 2 PM at First Street Square.';
const dated = fixtures.find(fixture=>fixture.id==='dated_showtime');
fixtures.push({...dated,id:'offsite',capability:'offsite_exclusion',pages:[{...dated.pages[0],html:dated.pages[0].html+'<p>'+offsite+'</p>'}],
  control:{required:[...dated.control.required,{url,snippets:[offsite]}],proposals:[...dated.control.proposals,
    {url,snippets:[offsite],observation:{type:'event',title:'Outdoor Market',start:'2026-12-20',startTime:'14:00'}}],
    negativeReasons:['schedule_venue_attribution_unverified']}});

const tickets = ['https://club.example/events/early','https://club.example/events/late'];
const ticketShows = [['6 PM','18:00',tickets[0]],['9 PM','21:00',tickets[1]]];
fixtures.push({...dated,id:'tickets',capability:'individual_ticket_link',
  pages:[{url,access:'permitted',html:ticketShows.map(([clock,,ticket])=>
    '<p>Winter Concert December 19, 2026 at '+clock+' <a href="'+ticket+'">Tickets</a></p>').join('')}],
  control:{required:[{url,snippets:ticketShows.map(([clock])=>'Winter Concert December 19, 2026 at '+clock+' Tickets')}],
    proposals:ticketShows.map(([clock,time,ticket])=>({url,snippets:['Winter Concert December 19, 2026 at '+clock+' Tickets'],
      observation:{type:'event',title:'Winter Concert',start:'2026-12-19',startTime:time,ticket}}))},
  expected:ticketShows.map(([,time,ticketUrl])=>({...dated.expected[0],time,ticketUrl})),
});

test('six offline capability controls pass, but synthetic evidence and missing Luna cannot qualify',async()=>{
  const report = await runComplexScheduleAcceptance(fixtures);
  assert.deepEqual(report.cases.map(row=>[row.id,row.status]),fixtures.map(row=>[row.id,'model_not_run']));
  assert.equal(report.pass,false);
});

test('gate separates a collector miss, correct-proposal rejection and an incorrect model proposal',async()=>{
  const lost = {...dated,id:'lost',pages:[]};
  const wrongValidator = {...dated,id:'wrong-showtime',control:{...dated.control,proposals:dated.control.proposals.map(proposal=>
    ({...proposal,observation:{...proposal.observation,startTime:'17:00'}}))}};
  const report = await runComplexScheduleAcceptance([lost,wrongValidator,dated],async options=>{
    assert.deepEqual(Object.keys(options).sort(),['checkedOn','job','scope','transport']);
    const session = createWebsiteResearchSession(options);
    const page = await session.call('open_homepage');
    const block = page.blocks[0];
    await session.call('submit_findings',{proposals:[{url,blockIds:[block.id],excerpt:block.text,
      observation:{type:'event',title:'Winter Concert',start:'2026-12-19',startTime:'17:00'}}]});
    return {result:session.result(),path:session.path()};
  });
  assert.deepEqual(report.cases.map(row=>row.status),['collection','validation','model_reasoning']);
  assert.equal(report.cases[2].score.rejected[0].reason,'unverified_dated_showtime');
});

test('private diagnostics retain exact rejected values and their evidence only with source-specific permission',async()=>{
  const fixture = fixtures[0];
  const html = fixture.pages[0].html;
  const policy = diagnosticRetentionPolicy(JSON.stringify({review:'Local evidence review',
    expiresAt:new Date(Date.now()+60000).toISOString(),urls:[url]}));
  const wrong = {...fixture.control.proposals[0].observation,discounts:[{appliesTo:'wine',cents:5000}]};
  const verify = async (diagnosticRetention,branchVerified=true)=>{
    const session = createWebsiteResearchSession({job:{role:'website_research'},scope:{...scope,branch_shared:true},checkedOn,
      transport:{visitor:async()=>({status:'permitted',html,links:[],branchVerified})},diagnosticRetention});
    const page = await session.call('open_homepage');
    await session.call('submit_findings',{proposals:[{url,blockIds:['b1'],
      excerpt:page.blocks?.[0].text ?? 'Happy Hour every Tuesday',observation:wrong}]});
    return session.diagnostics();
  };
  const kept = (await verify(policy)).privateEvidence;
  assert.deepEqual(kept.attempts[0].proposal.observation,wrong);
  assert.equal(kept.attempts[0].rejection.reason,'unsupported_discount');
  assert.equal(kept.attempts[0].blocks[0].text,fixture.control.required[0].snippets[0]);
  assert.equal((await verify()).privateEvidence,undefined);
  assert.equal((await verify({ ...policy, urls:new Set() })).privateEvidence.withheld,1);
  assert.equal((await verify(policy,false)).privateEvidence.attempts.length,0);
  assert.throws(()=>diagnosticRetentionPolicy(JSON.stringify({review:'x',expiresAt:'2000-01-01',urls:[url]})));
});



test('private diagnostics omit a credential-like proposal and bound oversized evidence',async()=>{
  const {createPrivateDiagnosticCapture} = await import('../scripts/website-private-diagnostics.mjs');
  const capture = createPrivateDiagnosticCapture({review:'Test review',expiresAt:Date.now()+60000,urls:new Set([url])});
  const document = {url,blocks:Array.from({length:12},(_,i)=>({id:'b'+i,text:'x'.repeat(1500)}))};
  const proposed = Array.from({length:7},()=>({url,blockIds:document.blocks.map(block=>block.id),observation:{title:'Generic'}}));
  proposed.push({url,blockIds:['b0'],observation:{title:'sk-proj-'+ 'x'.repeat(32)}});
  capture.submission({documents:[document],submitted:proposed,validated:new Set(proposed),proposed,
    reviewed:{citations:[],rejected:[]}});
  const saved = capture.result();
  assert.equal(saved.withheld,1);
  assert.ok(saved.omitted>0);
  assert.ok(Buffer.byteLength(JSON.stringify(saved))<49*1024);
  assert.doesNotMatch(JSON.stringify(saved),/sk-proj-/);
});
