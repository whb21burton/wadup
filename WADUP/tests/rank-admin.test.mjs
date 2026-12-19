import test from 'node:test';
import assert from 'node:assert/strict';
import { rankAdminRequest, overrideFields } from '../lib/rank-admin.js';

const now=Date.parse('2026-12-17T17:00:00Z');
const env={VERCEL_ENV:'preview',NEXT_PUBLIC_SUPABASE_URL:'https://abershsbvasnmexgaeje.supabase.co'};
const headers={host:'dev.wadup.app',authorization:'Bearer dev-test','content-type':'application/json'};
const edit={target_type:'event',name:'My Show',day:'2026-12-19',venue:'Main Hall',
  adjustment:8,priority:false,reason:'Headline concert',expires_at:'2026-12-25T17:00:00.000Z'};

async function run(req={},hooks={}) {
  const calls=[];
  const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},
    json(data){this.data=data;},end(){}};
  const db={
    from(name){calls.push(name);return this;},select(){return this;},eq(){return this;},is(){return this;},
    gt(){return this;},gte(){return this;},order(){return this;},ilike(){return this;},
    limit(){return {data:[]};},maybeSingle(){return {data:{name:'Real artist'}};},
    async rpc(name,args){calls.push({name,args});return {error:null};},
  };
  await rankAdminRequest({method:'POST',headers,body:edit,query:{},...req},res,{
    now,env,requireAdmin:async()=>({user:{id:'owner'},adminRole:{role:'super_admin'}}),
    canEditVenueFromProfile:async()=>true,getRankDb:async()=>db,...hooks});
  assert.equal(res.headers['Cache-Control'],'private, no-store');
  return {res,calls};
}

test('ranking controls require exact preview and verified super admin',async()=>{
  for(const [request,hooks,status] of [
    [{},{env:{...env,VERCEL_ENV:'production'}},404],
    [{},{env:{...env,NEXT_PUBLIC_SUPABASE_URL:'https://other.example'}},404],
    [{headers:{...headers,host:'wadup.app'}},{},404],
    [{method:'PUT'},{},405],[{headers:{...headers,authorization:''}},{},401],
    [{},{requireAdmin:async()=>null},403],
    [{},{requireAdmin:async()=>({adminRole:{role:'ambassador'},user:{id:'ambassador'}})},403],
    [{},{canEditVenueFromProfile:async()=>false},403],
    [{headers:{...headers,'content-type':'text/plain'}},{},415],
    [{},{getRankDb:async()=>null},503],
  ]){
    const {res,calls}=await run(request,hooks);
    assert.equal(res.code,status);assert.equal(calls.length,0);
  }
});

test('reject unsafe fields, impossible dates and unbounded boosts',()=>{
  for(const fields of [
    {adjustment:21},{adjustment:-21},{adjustment:1.5},{adjustment:'5'},{priority:1},{priority:true},
    {reason:'    '},{reason:'x'.repeat(281)},{name:' '},{venue:'a\nb'},{day:'2027-02-29'},
    {target_type:'user'},{expires_at:'2026-12-01T12:00:00.000Z'},{expires_at:'2028-01-01T00:00:00.000Z'},
    {target_type:'artist',catalog_id:8,priority:true,adjustment:0},{target_type:'artist',catalog_id:-1},
  ])assert.equal(overrideFields({...edit,...fields},now),null);
});

test('saves are audited as authenticated user, ignoring forged identity and score',async()=>{
  const {res,calls}=await run({body:{...edit,created_by:'forged',priority:true,adjustment:0,score:100}});
  assert.equal(res.code,200);assert.deepEqual(calls,[{name:'wu_save_override',args:{
    p_created_by:'owner',p_target_type:'event',p_name:'My Show',p_venue:'Main Hall',p_catalog_id:null,
    p_day:edit.day,p_priority:true,p_adjustment:0,p_reason:edit.reason,p_expires_at:edit.expires_at,
  }}]);
  const artist=await run({body:{...edit,target_type:'artist',catalog_id:1,adjustment:0}});
  assert.equal(artist.calls[0],'wu_rank_catalog');
  const args=artist.calls[1].args;
  assert.equal(args.p_name,'Real artist');assert.equal(args.p_day,null);
  assert.equal(args.p_adjustment,0);assert.equal(args.p_priority,false);
});

test('private suggestions, active edits and restricted searches use server data',async()=>{
  const {res}=await run({method:'GET'});
  assert.deepEqual(res.data,{active:[],review:[]});
  for(const mode of ['artist','event','venue']){
    const {calls}=await run({method:'GET',query:{mode,q:'The Show'}});
    assert.equal(calls[0],mode==='artist'?'wu_rank_catalog':'wu_rank_fixtures');
  }
  assert.equal((await run({method:'GET',query:{mode:'profiles'}})).res.code,400);
  assert.equal((await run({method:'GET',query:{mode:'artist',q:['bad']}})).res.code,400);
});

test('admin search and weekly references use current catalog scores before sorting',async()=>{
  const row={day:'2026-12-18',venue:'Giant Center',name:'Holiday concert',score:75.04,
    category:'Music',details:{artist:'Band',assumed_reach:74}};
  const game={day:row.day,name:'Game',venue:'Stadium',score:68.4,category:'Sports'};
  const db={from(table){
    return {select(){return this;},gte(){return this;},order(){return this;},is(){return this;},gt(){return this;},in(){return this;},not(){return this;},
      limit(){return {data:table==='wu_rank_fixtures'?[row,game]:table==='wu_rank_review'?
        [row,game].map(({details,...item})=>({...item,reason:'Old estimate',week:'2026-12-14'})):[]};}};
  }};
  const {buildLookup}=await import('../lib/rank-config.js');
  const hooks={getRankDb:async()=>db,catalog:async()=>buildLookup([[1,'Band','Music','Artist',63.57]],[])};
  for(const mode of ['event','venue','review']){
    const {res}=await run({method:'GET',query:{mode}},hooks);
    const rows=res.data.matches||res.data.review;
    assert.deepEqual(rows.map(x=>x.score),[68.4,63.57]);
    assert.equal(rows[1].reason||rows[1].basis,'Music catalog · Band');
    assert.equal('details' in rows[1],false);
  }
});
