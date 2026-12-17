import test from 'node:test';
import assert from 'node:assert/strict';
import {bindMapPin,isPinMapClick} from '../lib/map-pin-tap.mjs';

function fixture(){
 const listeners={},map={};
 const el={style:{},addEventListener:(type,fn)=>{listeners[type]=fn;}};
 let count=0;
 bindMapPin(el,map,()=>count++);
 const point=(x=10)=>({identifier:1,clientX:x,clientY:20});
 const fire=(type,opts={})=>listeners[type]({
  touches:type==='touchend'?[]:[point()],changedTouches:[point()],
  cancelable:true,preventDefault(){},stopPropagation(){},detail:1,...opts
 });
 return {fire,point,map,count:()=>count};
}
test('first tap opens immediately and synthetic click does not reopen',()=>{
 const {fire,point,count,map}=fixture();
 fire('touchstart');fire('touchend',{changedTouches:[point(14)]});
 assert.equal(count(),1);
 fire('click');assert.equal(count(),1);
 assert.ok(isPinMapClick(map,{domEvent:point(14)}));
 assert.ok(!isPinMapClick(map,{domEvent:point(110)}));
 fire('touchstart');fire('touchend');assert.equal(count(),2);
});
test('drag, pinch, cancellation and independent controls are left alone',()=>{
 const {fire,point,count}=fixture();
 fire('touchstart');fire('touchmove',{touches:[point(40)]});fire('touchend');fire('click');
 fire('touchstart');fire('touchstart',{touches:[point(),point(30)]});fire('touchend');
 fire('touchstart');fire('touchcancel');fire('touchend');
 fire('touchstart',{target:{closest:()=>true}});fire('touchend');
 assert.equal(count(),0);
});
test('mouse click and accessibility activation open the pin',()=>{
 const {fire,count}=fixture();
 fire('click');fire('click',{detail:0});assert.equal(count(),2);
});
