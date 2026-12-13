import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createResponsesInterpreter } from '../scripts/website-research-responses.mjs';
import { estimateInferenceUsage, openInferenceLedger } from '../scripts/website-inference-ledger.mjs';

const projectId='proj_test_website';
const now=()=>Date.parse('2026-12-12T12:00:00Z');
const usage={input_tokens:1500,input_tokens_details:{cached_tokens:200,cache_write_tokens:300},
  output_tokens:500,output_tokens_details:{reasoning_tokens:100}};

async function openFixture(t){
  const dir=await mkdtemp(join(tmpdir(),'wadup-responses-test-'));
  const path=join(dir,'ledger.sqlite');
  const options={path,projectId,now};
  const ledger=openInferenceLedger({...options,initialize:true});
  t.after(async()=>{ledger.close();await rm(dir,{recursive:true});});
  return {ledger,options};
}

test('reserves across independent connections, locks ambiguous calls across restarts, and stops near $2',async t=>{
  const {ledger,options}=await openFixture(t);
  assert.throws(()=>openInferenceLedger({...options,initialize:true}),{code:'EEXIST'});
  assert.throws(()=>openInferenceLedger({...options,projectId:'proj_wrong_website'}),/different|another project/);
  const lease=ledger.reserve();
  const second=openInferenceLedger(options);
  try{assert.deepEqual(second.reserve(),{blocked:'unreconciled_inference_request'});}
  finally{second.close();}
  const restarted=openInferenceLedger(options);
  try{
    assert.deepEqual(restarted.reserve(),{blocked:'unreconciled_inference_request'});
    const max={input_tokens:1_050_000,input_tokens_details:{cache_write_tokens:1_050_000},output_tokens:4096};
    for(let i=0;i<7;i++){
      const entry=i===0?lease:restarted.reserve();
      assert.ok(entry.id);
      assert.equal(restarted.settle(entry.id,max).estimatedNanoUsd,265_572_000);
    }
    assert.deepEqual(ledger.reserve(),{blocked:'inference_budget_exhausted'});
  }finally{restarted.close();}
  const expired=openInferenceLedger({...options,now:()=>Date.parse('2027-01-09T00:00:00Z')});
  try{assert.equal(expired.check(),'grant_window_closed');}finally{expired.close();}
});

test('token accounting includes cache writes, discounts and reasoning without counting output twice',()=>{
  assert.deepEqual(estimateInferenceUsage(usage),{input:1500,output:500,cached:200,written:300,reasoning:100,estimatedNanoUsd:389500});
  assert.throws(()=>estimateInferenceUsage({...usage,output_tokens:4097}),/Invalid provider usage/);
  assert.throws(()=>estimateInferenceUsage({...usage,input_tokens:199}),/Invalid provider usage/);
});

function venueFixture(){
  const origin='https://scoped-venue.example';
  const landing=origin+'/';
  const calendar=origin+'/calendar';
  const scope={id:'fixture',label:'Scoped venue',origin,url:landing,time_zone:'America/New_York'};
  const reads=[];
  const transport={async visitor(job,url){
    assert.equal(job.lease,'fixture-lease');
    reads.push(url);
    if(url===landing)return {status:'permitted',links:[{href:calendar,label:'Events'}],html:'<nav><a href="/calendar">Events</a></nav><p>This is a venue landing page.</p>'};
    assert.equal(url,calendar);
    return {status:'permitted',links:[],html:'<h2>Performances</h2><p>Cedar Hour plays December 19, 2026 at 8 PM. $12 admission, ages 18+.</p>'};
  }};
  return {job:{role:'website_research',lease:'fixture-lease'},scope,transport,checkedOn:'2026-12-12',reads,landing,calendar};
}

const fakeKey='sk-proj-fake_test_01234567890123456';
const answer=(name,args)=>new Response(JSON.stringify({model:'gpt-6-luna',service_tier:'default',status:'completed',usage,
  output:[{type:'function_call',name,call_id:'call_'+name,arguments:JSON.stringify(args)}]}));

test('Responses tool loop selects observed links and returns cited private evidence with measured costs',async t=>{
  const {ledger}=await openFixture(t);
  const fixture=venueFixture();
  let requests=0;
  const interpreter=createResponsesInterpreter({apiKey:fakeKey,projectId,ledger,checkActive:async()=>true,
    fetcher:async(url,options)=>{
      requests++;
      assert.equal(ledger.check(),'unreconciled_inference_request');
      assert.equal(url,'https://api.openai.com/v1/responses');
      assert.equal(options.redirect,'error');
      assert.equal(options.headers['OpenAI-Project'],projectId);
      const request=JSON.parse(options.body);
      assert.equal(request.service_tier,'default');
      assert.equal(request.store,false);
      assert.equal(request.parallel_tool_calls,false);
      assert.deepEqual(request.tools.map(tool=>tool.name),['open_homepage','follow_link','submit_findings']);
      assert.deepEqual(request.tools[0].parameters,{type:'object',properties:{},required:[],additionalProperties:false});
      assert.ok(!options.body.includes(fakeKey));
      if(requests===1){
        assert.ok(!options.body.includes(fixture.calendar));
        return answer('open_homepage',{});
      }
      const section=JSON.parse(request.input.at(-1).output);
      if(requests===2)return answer('follow_link',{linkId:section.links[0].id});
      const row=section.blocks[1];
      return answer('submit_findings',{proposals:[{url:section.url,blockIds:[row.id],excerpt:row.text,
        observation:{type:'event',title:'Cedar Hour',start:'2026-12-19',startTime:'20:00',price:{amount:'12',currency:'USD'},restrictions:'ages 18+'}}]});
    }});
  const run=await interpreter(fixture);
  assert.equal(run.result.status,'private_review');
  assert.equal(run.result.findings.events[0].price.lowCents,1200);
  assert.equal(run.result.findings.events[0].restrictions,'ages 18+');
  assert.deepEqual(fixture.reads,[fixture.landing,fixture.calendar]);
  assert.equal(run.usage.requests,3);
  assert.equal(run.usage.estimatedNanoUsd,1168500);
  assert.equal(ledger.check(),null);
});

test('Emergency Stop prevents the next tool call and a failed provider call leaves spend reserved',async t=>{
  const {ledger}=await openFixture(t);
  const fixture=venueFixture();
  let alive=true,requested=0;
  const stopped=createResponsesInterpreter({apiKey:fakeKey,projectId,ledger,checkActive:async()=>alive,fetcher:async()=>{
    alive=false;requested++;return answer('open_homepage',{});
  }});
  assert.equal((await stopped(fixture)).reason,'worker_stopped');
  assert.equal(requested,1);
  assert.deepEqual(fixture.reads,[]);
  const aborted=createResponsesInterpreter({apiKey:fakeKey,projectId,ledger,checkActive:async()=>true,fetcher:async()=>{
    requested++;throw Error('provider connection interrupted');
  }});
  assert.equal((await aborted(fixture)).reason,'unreconciled_inference_request');
  assert.equal((await aborted(fixture)).usage.requests,0);
  assert.equal(requested,2);
});

test('provider errors expose only redacted diagnostics and manual accounting retains the entire reservation',async t=>{
  const {ledger,options}=await openFixture(t);
  let requestId;
  const rejected=createResponsesInterpreter({apiKey:fakeKey,projectId,ledger,checkActive:async()=>true,fetcher:async(_url,opts)=>{
    requestId=opts.headers['X-Client-Request-Id'];
    return new Response(JSON.stringify({error:{code:'invalid_function_parameters',param:'tools[0].parameters',message:fakeKey}}),{status:400});
  }});
  const result=await rejected(venueFixture());
  assert.equal(result.reason,'provider_http_400');
  assert.deepEqual(result.providerRejection,{status:400,code:'invalid_function_parameters',field:'tools[0].parameters'});
  assert.ok(!JSON.stringify(result).includes(fakeKey));
  assert.equal(ledger.check(),'unreconciled_inference_request');
  ledger.accountForRejectedRequest(requestId);
  assert.throws(()=>ledger.accountForRejectedRequest(requestId),/No matching/);
  const later=openInferenceLedger(options);
  try{
    const max={input_tokens:1_050_000,input_tokens_details:{cache_write_tokens:1_050_000},output_tokens:4096};
    for(let i=0;i<6;i++)later.settle(later.reserve().id,max);
    assert.equal(later.check(),'inference_budget_exhausted');
  }finally{later.close();}
});

test('Sol runs only on retained comparison after a successful model-specific input count and reservation',async t=>{
 const {ledger}=await openFixture(t);
 let requests=0;
 assert.throws(()=>createResponsesInterpreter({apiKey:fakeKey,projectId,ledger,checkActive:async()=>true,chosenModel:'gpt-6.2-sol'}),/Luna only/);
 const runner=createResponsesInterpreter({apiKey:fakeKey,projectId,ledger,checkActive:async()=>true,
  chosenModel:'gpt-6.2-sol',retainedComparison:true,fetcher:async(url,req)=>{
   requests++;
   assert.match(req.body,/gpt-6.2-sol/);
   if(requests===1){assert.ok(url.endsWith('/input_tokens')); assert.equal(ledger.check(),null);return Response.json({input_tokens:1200});}
   assert.equal(ledger.check(),'unreconciled_inference_request');
   return Response.json({model:'gpt-6.2-sol',service_tier:'default',status:'completed',usage,
    output:[{type:'function_call',name:'submit_findings',call_id:'call_submit',arguments:'{"proposals":[]}'}]});
  }});
 const result=await runner(venueFixture());
 assert.equal(result.usage.requests,1);
 assert.equal(result.usage.tokenCounts,1);
 assert.equal(result.usage.estimatedNanoUsd,7_770_000);
 assert.equal(ledger.check(),null);
});

test('an interrupted correction preserves only the verified first submission',async t=>{
 const {ledger}=await openFixture(t);
 const fixture=venueFixture();
 let requests=0;
 const interpreter=createResponsesInterpreter({apiKey:fakeKey,projectId,ledger,checkActive:async()=>true,
   fetcher:async(_url,opts)=>{
     const request=JSON.parse(opts.body);
     requests++;
     if(requests===1)return answer('open_homepage',{});
     const output=JSON.parse(request.input.at(-1).output);
     if(requests===2)return answer('follow_link',{linkId:output.links[0].id});
     if(requests===3){
       const row=output.blocks[1];
       const valid={url:output.url,blockIds:[row.id],excerpt:row.text,
         observation:{type:'event',title:'Cedar Hour',start:'2026-12-19',startTime:'20:00'}};
       return answer('submit_findings',{proposals:[valid,{...valid,
         observation:{...valid.observation,title:'Unsupported late show',startTime:'22:00'}}]});
     }
     assert.equal(output.status,'citation_correction_required');
     assert.equal(output.rejected[0].title,'Unsupported late show');
     return new Response(JSON.stringify({model:'gpt-6-luna',service_tier:'default',status:'incomplete',usage,output:[]}));
   }});
 const run=await interpreter(fixture);
 assert.equal(run.reason,'model_response_incomplete');
 assert.equal(run.result.status,'private_review');
 assert.deepEqual(run.result.findings.events.map(event=>event.title),['Cedar Hour']);
 assert.deepEqual(run.result.rejected.map(item=>item.reason),['unverified_dated_showtime']);
 assert.equal(ledger.check(),null);
});
