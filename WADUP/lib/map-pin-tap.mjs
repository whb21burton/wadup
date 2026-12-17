// Keep native clicks for mouse and accessibility. On touch, open on release
// even when the browser does not synthesize a click after changing hover.
const releases=new WeakMap();
const nestedControl=target=>target?.closest?.('button,a,input,select,textarea');

export function isPinMapClick(map,event){
 const dom=event?.domEvent;
 if(dom?.target?.closest?.('.wu-pin-wrapper'))return true;
 const last=releases.get(map);
 if(!last||!dom||Date.now()-last.at>450)return false;
 const point=dom.changedTouches?.[0]||dom;
 return Math.hypot(point.clientX-last.x,point.clientY-last.y)<=10;
}

export function bindMapPin(el,map,open){
 let start=null,ignoreUntil=0;
 const reset=()=>{
  start=null;
  el.ownerDocument?.removeEventListener('touchstart',otherFinger,true);
 };
 const otherFinger=e=>{if(e.touches.length>1)reset();};
 const moved=t=>!t||t.identifier!==start.id||
  Math.hypot(t.clientX-start.x,t.clientY-start.y)>10;
 el.style.touchAction='manipulation';
 el.addEventListener('touchstart',e=>{
  reset();
  if(e.touches.length!==1||nestedControl(e.target))return;
  const t=e.touches[0];
  start={id:t.identifier,x:t.clientX,y:t.clientY};
  el.ownerDocument?.addEventListener('touchstart',otherFinger,{capture:true,passive:true});
 },{passive:true});
 el.addEventListener('touchmove',e=>{
  if(start&&(e.touches.length!==1||moved(e.touches[0])))reset();
 },{passive:true});
 el.addEventListener('touchcancel',reset,{passive:true});
 el.addEventListener('touchend',e=>{
  const t=e.changedTouches[0];
  if(!nestedControl(e.target))ignoreUntil=Date.now()+450;
  const tap=start&&e.touches.length===0&&!moved(t);
  reset();
  if(!tap)return;
  if(e.cancelable)e.preventDefault();
  const at=Date.now();
  releases.set(map,{at,x:t.clientX,y:t.clientY});
  open();
 },{passive:false});
 el.addEventListener('click',e=>{
  e.stopPropagation();
  if(nestedControl(e.target))return;
  if(e.detail!==0&&Date.now()<ignoreUntil)return;
  open();
 });
}
