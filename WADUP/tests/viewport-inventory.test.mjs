import test from 'node:test';
import assert from 'node:assert/strict';
import {containsViewport,coverViewport,pageViewportVenues,viewportDimensions} from '../lib/viewport-inventory.js';

test('coverage handles ordinary, dateline, pole and world bounds',()=>{
  assert.equal(viewportDimensions(null),null);
  const ordinary={west:-86,east:-85,south:34,north:36};
  assert(containsViewport(coverViewport(ordinary),ordinary));
  const split={west:179,east:-179,south:-1,north:1};
  assert(containsViewport(coverViewport(split),split));
  assert(containsViewport(coverViewport(split),{west:-179.9,east:-179.1,south:0,north:0.8}));
  assert.equal(containsViewport(coverViewport(ordinary),split),false);
  const world={west:-180,east:180,south:-90,north:90};
  assert.deepEqual(coverViewport(world),world);
});

test('cursor pagination retains 100,000 rows and lower REST page caps',async()=>{
  const ids=Array.from({length:100000},(_,i)=>({id:String(i).padStart(6,'0')}));
  let offset=0;
  const rows=await pageViewportVenues(async cursor=>{
    assert.equal(cursor,offset?ids[offset-1].id:null);
    const page=ids.slice(offset,offset+137);
    offset+=page.length;
    return page;
  });
  assert.deepEqual(rows,ids);
});

test('a failed, repeated or superseded page cannot publish an inventory',async()=>{
  await assert.rejects(pageViewportVenues(async()=>[{id:'same'}]),/did not advance/);
  await assert.rejects(pageViewportVenues(async()=>{throw Error('network');}),/network/);
  const controller=new AbortController();
  await assert.rejects(pageViewportVenues(async()=>{
    controller.abort();
    return [{id:'valid'}];
  },controller.signal),{name:'AbortError'});
});
