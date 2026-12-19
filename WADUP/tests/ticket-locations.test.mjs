import test from 'node:test';
import assert from 'node:assert/strict';
import {suppressTicketDuplicates} from '../lib/ticket-quality.js';
import {layoutEventPins} from '../lib/event-stack.js';

const row={venue_name:'Lyceum Theatre - NY',city:'New York',state:'NY',address:'149 W. 45th St.',
  lat:40.7593,lng:-73.990196,name:'Oh, Mary!',date_str:'2026-12-18',time_str:'19:30:00',
  tm_id:'one',url:'https://www.ticketmaster.com/event/ONE'};
const main={...row,venue_name:'Lyceum Theatre',address:'149 W 45th St',lat:40.7577032,lng:-73.98451117,
  tm_id:'two',url:'https://www.ticketmaster.com/event/TWO'};
test('correct only known fallback points for reviewed stage and street',()=>{
 const [fixed]=suppressTicketDuplicates([row]);
 assert.equal(fixed.lat,main.lat);
 assert.equal(fixed.lng,main.lng);
 assert.equal(row.lat,40.7593);
 for(const change of [{lat:40.75},{address:'151 W 45th St'},{city:'Other'},{venue_name:'Other'},{is_official:true}]){
   const other={...row,...change};
   assert.deepEqual(suppressTicketDuplicates([other]),[other]);
 }
});
test('duplicate tickets require the same place, title and time, retain usable sale',()=>{
 assert.deepEqual(suppressTicketDuplicates([row,main]),[main]);
 assert.equal(suppressTicketDuplicates([row,{...main,url:null}])[0].url,row.url);
 for(const change of [{date_str:'2026-12-19'},{time_str:'14:00'},{venue_name:'Other Theatre'},{name:'New show'}])
  assert.equal(suppressTicketDuplicates([row,{...main,...change}]).length,2);
});
test('the second shared point is independent of the first',()=>{
 const [a,b]=suppressTicketDuplicates(['August Wilson Theatre-NY','New York City Center'].map((venue_name,i)=>({
  ...row,venue_name,tm_id:String(i),address:['245 W. 52nd St.','131 W. 55th St.'][i],lat:40.765202,lng:-73.985298
 })));
 assert.notEqual(a.lng,b.lng);
 assert.notEqual(b.lng,-73.985298);
});
test('shared stages reset to their geographic point below neighborhood zoom',()=>{
 const before=global.document;
 const make=()=>({style:{setProperty(){},removeProperty(){}},dataset:{},children:[],setAttribute(){},
   appendChild(node){this.children.push(node);node.parentNode=this;this.firstElementChild??=node;},
   replaceChildren(node){this.firstElementChild=node;},querySelector(){return null;}});
 global.document={createElement:make};
 try{
  const pins=['First Arena','Second Arena'].map(id=>{
    const el=make(),root=make(),pill=make(),glyph=make();
    el.classList={contains:()=>false};
    el.firstElementChild=root;
    pill.firstElementChild=make();
    root.querySelector=key=>({'.wu-pill':pill,'.wu-tail':make(),'.wu-tm-attached-emoji':glyph})[key];
    return {id,el,icon:'🎵',lat:35,lng:-85,event:{name:id,venueName:id,dateStr:row.date_str,timeStr:'18:00'}};
  });
  for(const zoom of [6,14,15,20,10]){
    layoutEventPins(pins,{getZoom:()=>zoom},row.date_str,[],new Map());
    const offsets=pins.map(p=>p.el.firstElementChild.style.translate);
    if(zoom<15)assert.deepEqual(offsets,['none','none']);
    else assert.notEqual(offsets[0],offsets[1]);
  }
 }finally{global.document=before;}
});
