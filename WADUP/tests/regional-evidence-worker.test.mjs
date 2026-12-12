import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWorkerClient} from '../scripts/venue-research-worker.mjs';
import {prepareRegionalReceipt,workRegionalOnce} from '../scripts/regional-evidence-worker.mjs';

const id='00000000-0000-0000-0000-000000000001';
const keep={lease:id,receipt:{status:'completed',reason:'community_event_evidence'}};
const ready={enabled:true,mode:'supervised'};
const event={venue:'Chattanooga Convention Center',title:'Holiday Market',date:'2026-12-12',start:'10:00',
  public:true,permissionVerified:true,sourceUrl:'https://www.chattanoogamarket.com/event/holiday-market-dec12'};

test('scoped worker client pins regional RPC to DEV and refuses redirects',async()=>{
  const client=createWorkerClient({id,token:'a'.repeat(43),publishableKey:'sb_publishable_demo',pipeline:'regional',
    fetcher:async(url,options)=>{
      assert.equal(url,'https://abershsbvasnmexgaeje.supabase.co/rest/v1/rpc/wadup_regional_worker');
      assert.equal(options.redirect,'error');
      assert.equal(JSON.parse(options.body).p_action,'heartbeat');
      return new Response(JSON.stringify(ready));
    }});
  assert.deepEqual(await client('heartbeat'),ready);
});

test('saved regional receipt is replayed before a new claim after restart',async()=>{
  const calls=[];
  const result=await workRegionalOnce({limit:2,readPending:async()=>keep,
    client:async(action,data)=>{
      calls.push(action);
      if(action==='heartbeat')return ready;
      if(action==='finish'){assert.deepEqual(data,keep);return {recorded:true,replayed:true};}
      return {job:null};
    },
    recordPending:async()=>assert.fail('No new job'),clearPending:async()=>calls.push('clear')});
  assert.deepEqual(calls,['heartbeat','finish','clear','claim','heartbeat']);
  assert.equal(result.metrics.recovered,1);
  assert.equal(result.metrics.externalRequests,0);
});

test('emergency stop retains any staged regional receipt and blocks further claim',async()=>{
  let staged;
  const actions=[];
  const result=await workRegionalOnce({limit:3,readPending:async()=>null,
    client:async action=>{
      actions.push(action);
      if(action==='heartbeat')return ready;
      if(action==='claim')return {job:{lease:id,role:'local_events',input:{events:[event]}}};
      if(action==='finish')return {stopped:true};
    },
    recordPending:async data=>{staged=data;},clearPending:async()=>assert.fail('Should retain the receipt')});
  assert.equal(result.stopped,true);
  assert.equal(staged.receipt.events,1);
  assert.deepEqual(actions,['heartbeat','claim','finish']);
});

test('website conflicts become bounded Schedule and Deals handoffs, with no approval',()=>{
  const held=prepareRegionalReceipt({role:'schedule_and_deals',input:{},handoff:{needsSchedule:true,findings:[{reason:'conflicting_happy_hour_terms'}]}});
  assert.deepEqual(held,{status:'held',reason:'website_schedule_conflict',findings:[{reason:'conflicting_happy_hour_terms'}]});
});

test('restart checkpoint keeps the first acknowledged receipt on disk and exits before another claim',async()=>{
  const calls=[];
  let staged;
  const result=await workRegionalOnce({limit:12,restartCheckpoint:true,readPending:async()=>null,
    client:async(action,data)=>{
      calls.push(action);
      if(action==='heartbeat')return ready;
      if(action==='claim')return {job:{lease:id,role:'local_events',input:{events:[event]}}};
      if(action==='finish'){
        assert.deepEqual(data,staged);
        return {recorded:true};
      }
      assert.fail(action);
    },
    recordPending:async data=>{staged=data;},clearPending:async()=>assert.fail('Retain the acknowledged receipt')});
  assert.deepEqual(calls,['heartbeat','claim','finish','heartbeat']);
  assert.equal(result.restartCheckpoint,true);
  assert.equal(result.metrics.processed,1);
  assert.ok(result.metrics.peakRssBytes>0);
});


test('a scoped website job receives shared strategies without widening permitted origins',async()=>{
  const origin='https://www.svbrewco.com';
  const calls=[];
  const job={lease:id,role:'website_research',input:{sourceScope:'sequatchie-brewery'}};
  const result=await workRegionalOnce({limit:1,readPending:async()=>null,
    client:async(action,data)=>{
      if(action==='heartbeat')return ready;
      if(action==='source_plan')return {planned:true};
      if(action==='claim')return {job};
      if(action==='finish'){assert.ok(data.receipt.path.some(page=>page.url===origin+'/faq'));return {recorded:true};}
      assert.fail(action);
    },
    transport:{
      metrics:{requests:0,bytes:0},
      scopeFor:async()=>({id:'sequatchie-brewery',origin,url:origin+'/',label:'Brewery',
        time_zone:'America/Chicago',lessons:[{strategy:'check_faq'}]}),
      visitor:async(job,url)=>{
        calls.push(url);
        return url===origin+'/'?{status:'permitted',branchVerified:true,links:[
          {label:'FAQ',href:'/faq'},{label:'FAQ',href:'https://unapproved.example/faq'},
        ]}:{status:'permitted'};
      },
    },
    recordPending:async()=>{},clearPending:async()=>{}});
  assert.equal(result.metrics.processed,1);
  assert.deepEqual(calls,[origin+'/',origin+'/faq']);
});

test('a schedule-required job holds when identity passes but the live body yields no schedule',async()=>{
  const origin='https://fixture.example';
  let receipt;
  const result=await workRegionalOnce({limit:1,readPending:async()=>null,
    client:async(action,data)=>{
      if(action==='heartbeat')return ready;
      if(action==='source_plan')return {planned:true};
      if(action==='claim')return {job:{lease:id,role:'website_research',input:{sourceScope:'fixture',requireSchedule:true}}};
      if(action==='finish'){receipt=data.receipt;return {recorded:true};}
      assert.fail(action);
    },
    transport:{metrics:{requests:2,bytes:42},
      scopeFor:async()=>({id:'fixture',origin,url:origin+'/',label:'Fixture',time_zone:'America/New_York',profile_venue_id:id}),
      visitor:async()=>({status:'permitted',branchVerified:true,document:{access:'permitted',format:'html',channel:'site',body:'<h2>Live schedule</h2>'}}),
    },
    recordPending:async()=>{},clearPending:async()=>{}});
  assert.equal(result.metrics.held,1);
  assert.equal(receipt.reason,'no_schedule_extracted');
  assert.equal(receipt.sourceChecked,true);
  assert.equal(receipt.events,0);
});

test('attended Codex findings use the existing private receipt and retain it through Emergency Stop',async()=>{
  const job={lease:id,role:'website_research',input:{sourceScope:'fixture'}};
  const scope={id:'fixture',time_zone:'America/New_York'};
  const calls=[];
  let stored;
  const result=await workRegionalOnce({limit:1,readPending:async()=>null,
    client:async(action,data)=>{
      calls.push(action);
      if(action==='heartbeat')return ready;
      if(action==='source_plan')return {planned:true};
      if(action==='claim')return {job};
      if(action==='finish'){assert.deepEqual(data,stored);return {stopped:true};}
      assert.fail(action);
    },
    transport:{metrics:{requests:3,bytes:50},scopeFor:async()=>scope},
    interpretWebsite:async({job:claimed,scope:approved})=>{
      assert.equal(claimed,job);
      assert.equal(approved,scope);
      return {path:[],elapsedMs:10,usage:{input_tokens:30},result:{citations:[],rejected:[],findings:{coverage:[],
        events:[],series:[],closedDays:[],cancellations:[],holds:[],suppressedDuplicates:0}}};
    },recordPending:async item=>{stored=item;},clearPending:async()=>assert.fail('Stopped receipt must remain saved')});
  assert.equal(result.stopped,true);
  assert.equal(result.metrics.externalRequests,3);
  assert.equal(stored.receipt.method,'attended_codex');
  assert.equal(stored.receipt.status,'held');
  assert.deepEqual(calls,['heartbeat','source_plan','claim','finish']);
});
