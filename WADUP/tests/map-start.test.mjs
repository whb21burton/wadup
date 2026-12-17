import test from 'node:test';
import assert from 'node:assert/strict';
import {openingZoom,openingLocation,venueReturn} from '../lib/map-start.js';
const position={lat:35.1,lng:-85.2,accuracy:12};
test('regional start and no center override without permission',()=>{
 assert.equal(openingZoom,10);
 openingLocation().apply({setCenter:()=>assert.fail()},null);
});
for(const early of [true,false])test('only one location center, GPS '+(early?'before':'after')+' map',()=>{
 const calls=[],map={setCenter:p=>calls.push(p)},start=openingLocation();
 if(early)start.apply(null,position);else start.apply(map,null);
 start.apply(map,position);
 start.apply(map,{lat:1,lng:2});
 assert.deepEqual(calls,[{lat:35.1,lng:-85.2}]);
});
test('delayed GPS respects a selected view',()=>{
 const start=openingLocation();
 start.cancel();
 start.apply({setCenter:()=>assert.fail()},position);
});
test('restore only a venue return, ignoring stale forced Events sessions',()=>{
 const old={lat:35,lng:-85,zoom:17,chip:'events'};
 assert.equal(venueReturn(JSON.stringify(old),'navigate'),null);
 const state={...old,fromVenue:true};
 assert.equal(venueReturn(JSON.stringify(state),'reload'),null);
 assert.deepEqual(venueReturn(JSON.stringify(state),'back_forward'),state);
 assert.equal(venueReturn('invalid','navigate'),null);
});
