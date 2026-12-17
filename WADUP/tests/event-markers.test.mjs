import test from 'node:test';
import assert from 'node:assert/strict';
import {stablePlacements,placeEventGlyphs,ticketmasterOnDay} from '../lib/event-stack.js';
test('ticket badge follows seller and date, including affiliate links',()=>{
 const url='https://www.ticketmaster.com/event/ABC';
 const event={showings:[{dateStr:'a',officialUrl:url},{dateStr:'b',url:'https://www.ticketweb.com/event/ABC'}]};
 assert.equal(ticketmasterOnDay(event,'a'),true);
 assert.equal(ticketmasterOnDay(event,'b'),false);
 assert.equal(ticketmasterOnDay({url:'https://ticketmaster.evyy.net/c/APP/264167/4272?u='+encodeURIComponent(url)},'a'),true);
 assert.equal(ticketmasterOnDay({url:'https://ticketmaster.com.example.org/event/ABC'},'a'),false);
});
test('coincident and neighboring events have separate hit areas without zooming',()=>{
 const points=[...Array(7).fill({x:200,y:220}),{x:210,y:225}];
 const positions=placeEventGlyphs(points);
 assert.equal(positions.length,points.length);
 for(const [i,{box:a}] of positions.entries())for(const {box:b} of positions.slice(i+1)){
  assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top);
 }
 assert.deepEqual(positions,placeEventGlyphs(points));
});
test('isolated pin stays anchored and shared venue glyph remains accessible',()=>{
 const point={x:200,y:220};
 const [first]=placeEventGlyphs([point]);
 assert.equal(first.dx,0);
 assert.equal(first.dy,0);
 const [neighbor]=placeEventGlyphs([point],[first.box]);
 assert.ok(neighbor.dx||neighbor.dy);
});
test('profile animation leaves offsets stable until map layout changes',()=>{
 const map={};
 const initial=stablePlacements(map,'view',()=>[{dx:46,dy:0}]);
 assert.equal(stablePlacements(map,'view',()=>[]),initial);
 assert.deepEqual(stablePlacements(map,'new zoom',()=>[]),[]);
});
