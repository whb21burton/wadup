import {isMapRanked} from '../lib/map-category-refinement.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mapArtworkScale,layoutEventPins,mapEmojiSize,eventPlacements,ticketmasterOnDay} from '../lib/event-stack.js';
test('ticket badge follows seller and date, including affiliate links',()=>{
 const url='https://www.ticketmaster.com/event/ABC';
 const event={showings:[{dateStr:'a',officialUrl:url},{dateStr:'b',url:'https://www.ticketweb.com/event/ABC'}]};
 assert.equal(ticketmasterOnDay(event,'a'),true);
 assert.equal(ticketmasterOnDay(event,'b'),false);
 assert.equal(ticketmasterOnDay({url:'https://ticketmaster.evyy.net/c/APP/264167/4272?u='+encodeURIComponent(url)},'a'),true);
 assert.equal(ticketmasterOnDay({url:'https://ticketmaster.com.example.org/event/ABC'},'a'),false);
});
const pin=(id,venueId,timeStr)=>({id,lat:35,lng:-85,event:{venueId,timeStr,dateStr:'today'}});
const early=pin('class','Gate 11','18:00:00'),late=pin('concert','Gate 11','19:00:00');
const other={...pin('other','different venue','17:00:00'),lat:35.000001};
test('same venue is chronological from top to bottom and individually addressable',()=>{
 const result=eventPlacements([late,early],'today');
 assert.deepEqual(result.map(p=>[p.pin.id,p.labelY]),[['class',-18],['concert',18]]);
});
test('nearby but distinct coordinates never displace each other',()=>{
 assert.deepEqual(eventPlacements([early,other],'today').map(p=>p.labelY),[0,0]);
});
test('viewport inventory and ordering cannot move an existing stack',()=>{
 const offsets=pins=>eventPlacements(pins,'today').filter(p=>p.stacked);
 assert.deepEqual(offsets([late,other,early]),offsets([early,late]));
});
test('use first selected-day showing and keep unknown times last',()=>{
 const multi={...late,event:{...late.event,showings:[{dateStr:'tomorrow',timeStr:'10:00'},{dateStr:'today',timeStr:'19:00'}]}};
 const tbd=pin('tbd','Gate 11','');
 assert.deepEqual(eventPlacements([multi,tbd,early],'today').map(p=>p.pin.id),['class','concert','tbd']);
});
test('identical map point with different rooms keeps both profiles in start order',()=>{
 const room={...other,lat:early.lat};
 assert.deepEqual(eventPlacements([early,room],'today').map(p=>[p.pin.event.venueId,p.labelY]),
  [['different venue',-18],['Gate 11',18]]);
});
test('shared entrance with sub-metre source rounding stacks only at matching address',()=>{
 const room=(id,lat,address)=>({...pin(id,id,'19:00'),lat,event:{...pin(id,id,'19:00').event,address}});
 const first=room('Walker',35.048049,'399 McCallie Avenue');
 const second=room('Auditorium',35.048045,'399 McCallie Avenue');
 assert.deepEqual(eventPlacements([first,second],'today').map(p=>p.labelY),[-18,18]);
 assert.deepEqual(eventPlacements([first,room('other',35.048045,'401 McCallie Avenue')],'today').map(p=>p.labelY),[0,0]);
});
test('artwork shrinks with zoom, while only labels have offsets',()=>{
 assert.equal(mapEmojiSize(false),14);
 assert.equal(mapEmojiSize(true),24);
 assert.ok(mapEmojiSize(false)*mapArtworkScale(8)<2.5);
 for(const row of eventPlacements([early,late],'today')){
  assert.equal('dy' in row,false);
  assert.equal('dx' in row,false);
  assert.equal(row.pin.lat,35);
  assert.equal(row.pin.lng,-85);
 }
});

test('same-site emoji, badge and name move as one row only at neighborhood zoom',()=>{
 const makePin=pin=>{
  const pill={style:{},getBoundingClientRect:()=>({width:100,right:402})};
  const glyph={getBoundingClientRect:()=>({left:256}),replaceChildren(child){this.firstElementChild=child;},set textContent(value){this.firstElementChild=null;}};
  const root={style:{},querySelector:key=>({
   '.wu-pill':pill,'.wu-tail':{style:{}},'.wu-tm-attached-emoji':glyph
  })[key]};
  return {...pin,icon:pin.id==='class'?'🎉':'🎵',el:{style:{},firstElementChild:root,setAttribute(){},ownerDocument:{createElement:()=>({style:{},querySelector:()=>null})}}};
 };
 const pins=[early,late].map(makePin);
 Object.assign(pins[0].el.style,{left:'110px',top:'20px'});
 Object.assign(pins[1].el.style,{left:'135px',top:'28px'});
 for(const [zoom,right] of [[12,500],[15,500],[15,320],[15,500],[19,320],[14,320]]){
  layoutEventPins(pins,{getZoom:()=>zoom,getDiv:()=>({getBoundingClientRect:()=>({left:0,right})})},'today',[]);
  assert.deepEqual(pins.map(p=>p.el.firstElementChild.style.translate),zoom>=15?['0px -22px','-25px 14px']:['none','none']);
  assert.equal(pins[1].el.style.display,zoom<15?'none':'');
  const summary=pins[0].el.firstElementChild.querySelector('.wu-tm-attached-emoji').firstElementChild;
  assert.equal(summary?.textContent,zoom<15?'🎉 🎵 2':undefined);
  if(summary){
   assert.match(summary.style.cssText,/--wu-map-scale/);
   assert.match(summary.style.cssText,/margin:0 6px/);
  }
  assert.equal(pins[0].compactEvents?.length,zoom<15?2:undefined);
  for(const {el} of pins){
   const pill=el.firstElementChild.querySelector('.wu-pill');
   assert.equal(el.style.translate,'none');
   assert.equal(pill.style.left,'calc(100% + 6px)','Stacked names stay right even when clipped');
   assert.equal(pill.style.marginBottom,'');
   assert.equal(pill.style.top,'50%');
   assert.equal(pill.style.translate,'0 -50%');
   assert.equal(pill.style.display,zoom>=15?'':'none');
  }
 }
});

test('single event label tracks artwork size without shrinking the hit target',()=>{
 const pill={style:{},getBoundingClientRect:()=>({width:102,right:150})};
 const tail={style:{}},glyph={getBoundingClientRect:()=>({left:44,height:40})};
 const root={style:{},querySelector:key=>({
  '.wu-pill':pill,'.wu-tail':tail,'.wu-tm-attached-emoji':glyph
 })[key]};
 const el={style:{},firstElementChild:root};
 for(const zoom of [10,14,18]){
  layoutEventPins([{...early,el}],{getZoom:()=>zoom,getDiv:()=>({getBoundingClientRect:()=>({right:400})})},'today',[]);
  assert.equal(pill.style.marginBottom,'calc(var(--wu-map-emoji, 24px) * .5 - 17px)');
  assert.equal(tail.style.display,'none');
  assert.equal(root.style.translate,'none');
  assert.equal(root.style.scale,'var(--wu-map-scale,1)');
  assert.equal(el.style.translate,'none');
 }
});

test('unranked artwork and regional bubbles shrink continuously up to the city cap',()=>{
 assert.ok(mapArtworkScale(8)<.18);
 assert.equal(mapArtworkScale(12),1);
 for(let z=1;z<=15;z+=.25){
  assert.ok(mapArtworkScale(z)<=1);
  assert.ok(mapArtworkScale(z)>=mapArtworkScale(z-.25));
 }
});

test('only ranks one through five get the larger viewport emoji',()=>{
 assert.deepEqual([null,0,1,5,6,undefined].map(rank=>mapEmojiSize(isMapRanked(rank))),[14,14,24,24,14,14]);
});

test('Philadelphia adjacent doors share layout only while projected rows collide',()=>{
 const comedy={...early,lat:39.965819,lng:-75.134752,el:{style:{left:'100px',top:'50px'}}};
 const second={...comedy,id:'second'};
 const concert={...other,lat:39.965803,lng:-75.134686,el:{style:{left:'125px',top:'58px'}}};
 const pins=[comedy,second,concert];
 for(const zoom of [14,15,19]){
  const rows=eventPlacements(pins,'today',zoom);
  assert.deepEqual(rows.map(r=>r.group.length),[3,3,3]);
  assert.equal(new Set(rows.map(r=>r.pin.id)).size,3);
 }
 concert.el.style.left='400px';
 assert.deepEqual(eventPlacements(pins,'today',22).map(r=>r.group.length),[2,2,1]);
});
test('matching street address with differing coordinates stays one group',()=>{
 const a={...early,event:{...early.event,address:'33 E. Laurel Street'}};
 const b={...other,lat:35.0001,event:{...other.event,address:'33 E Laurel St.'}};
 assert.deepEqual(eventPlacements([a,b],'today',12).map(r=>r.group.length),[2,2]);
});

test('shared theater label follows the ranked production and leaves the venue for the popup',()=>{
 const before=global.document;
 const node=()=>({children:[],dataset:{},style:{setProperty(){}},classList:{contains:()=>false,toggle(){}},
   setAttribute(){},appendChild(child){this.children.push(child);this.firstElementChild=this.children[0];child.parentNode=this;},
   replaceChildren(...items){this.children=[];this.firstElementChild=null;items.forEach(item=>this.appendChild(item));}});
 global.document={createElement:node};
 try{
  const day='2099-12-18';
  const pins=['Matinee','Mrs. Doubtfire (Touring)'].map((name,i)=>{
   const el=node(),root=node(),pill=node(),glyph=node(),tail=node();
   root.querySelector=key=>({'.wu-pill':pill,'.wu-tail':tail,'.wu-tm-attached-emoji':glyph})[key];
   el.appendChild(root);pill.appendChild(node());
   const event={name,venueName:'Fox Theatre',dateStr:day,timeStr:i?'19:30':'14:00',lat:33.77,lng:-84.38};
   return {id:name,event,el,lat:event.lat,lng:event.lng,icon:'🎭',category:'Theater'};
  });
  for(const winner of [pins[1],pins[0],pins[1]]){
   const rank=new Map([[winner.id,{rank:2,name:winner.event.name}]]);
   layoutEventPins(pins,{getZoom:()=>16},day,[],rank,()=>({prefix:'#2'}));
   const label=pins[0].el.firstElementChild.querySelector('.wu-pill');
   assert.equal(label.firstElementChild.textContent,'#2 '+winner.event.name);
   assert.equal(pins[0].showStrip.parentNode,label);
   assert.deepEqual(pins[0].showStrip.children.map(x=>x.textContent),['🎭','🎭']);
   assert.equal(pins[0].compactEvents[0].pin.event.venueName,'Fox Theatre');
  }
 }finally{global.document=before;}
});
