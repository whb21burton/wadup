import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkerClient,workOnce} from '../scripts/venue-research-worker.mjs';

const device='00000000-4000-4000-8000-000000000001';
const token='a'.repeat(43);
const paused=async action=>{assert.equal(action,'heartbeat');return {enabled:false,mode:'off'};};
const emptyState={readPending:async()=>null,recordPending:async()=>{},clearPending:async()=>{}};

test('worker client is pinned to its DEV RPC and refuses service-role keys',async()=>{
  let observed;
  const client=createWorkerClient({id:device,token,publishableKey:'sb_publishable_example',fetcher:async(url,options)=>{
    observed={url,options};return new Response('{"enabled":false}');
  }});
  await client('heartbeat');
  assert.equal(observed.url,'https://abershsbvasnmexgaeje.supabase.co/rest/v1/rpc/wadup_research_worker');
  assert.equal(observed.options.headers['x-wadup-worker-token'],token);
  assert.equal(JSON.parse(observed.options.body).p_device,device);
  assert.throws(()=>createWorkerClient({id:device,token,publishableKey:'sb_secret_example'}),/scoped DEV/);
});

test('off or mismatched mode leaves the recovery spool and outbound sources untouched',async()=>{
  const result=await workOnce({mode:'scheduled',limit:12,...emptyState,client:paused,
    readPending:()=>{throw Error('Would touch spool');},fetcher:()=>{throw Error('Would contact source');}});
  assert.equal(result.stopped,true);
});

test('restart submits the previously spooled receipt before claiming another batch',async()=>{
  const operations=[];
  const pending={results:[{status:'held'}],metrics:{requests:1}};
  const client=async(action,data)=>{
    operations.push(action);
    if(action==='heartbeat')return {enabled:true,mode:'scheduled'};
    if(action==='finish'){assert.equal(data.results,pending.results);return {updated:1};}
    if(action==='claim')return {jobs:[]};
  };
  const result=await workOnce({mode:'scheduled',limit:12,...emptyState,client,readPending:async()=>pending,
    clearPending:async()=>operations.push('clear')});
  assert.deepEqual(operations,['heartbeat','finish','clear','claim','heartbeat']);
  assert.equal(result.metrics.finished,1);
});

test('an emergency stop during recovery retains the receipt for later reconciliation',async()=>{
  const pending={results:[{status:'held'}],metrics:{requests:1}};
  let cleared=false;
  const result=await workOnce({mode:'supervised',limit:100,...emptyState,readPending:async()=>pending,
    clearPending:async()=>{cleared=true;},client:async action=>action==='heartbeat'?{enabled:true,mode:'supervised'}:{stopped:true}});
  assert.equal(result.stopped,true);
  assert.equal(cleared,false);
});
