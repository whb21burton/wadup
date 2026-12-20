import test from 'node:test';
import assert from 'node:assert/strict';
import {venuePrograms,nextPerformance} from '../lib/venue-program.js';
import {renderVenueBill} from '../lib/event-popup.js';
import {placeStages,venuePlacements} from '../lib/event-stack.js';
import {suppressTicketDuplicates} from '../lib/ticket-quality.js';

const day='2026-12-19';
const show=(id,timeStr,endStr,venueId='main')=>({id,name:id,timeStr,endStr,dateStr:day,
  venueId,venueName:'Theatre '+venueId,lat:40.7592,lng:-73.9867,
  url:'https://www.ticketmaster.com/event/'+id,devCatalog:true});
const a=show('Matinee','13:00','15:30'),b=show('Comedy','15:00','16:30'),c=show('Concert','20:00','22:30');
const all=[c,b,a];
test('next local start wins over live rank, then the remaining live performance',()=>{
  for(const [time,expected] of [['12:59',a],['13:00',b],['14:59',b],['15:00',c],['20:00',c],['22:30',undefined]])
    assert.equal(nextPerformance(all,day,{date:day,time}),expected);
  assert.equal(nextPerformance([{...b,canceled:true},a,c],day,{date:day,time:'14:00'}),c);
  assert.equal(nextPerformance(all,day,{date:'2026-12-18',time:'23:00'}),a);
});
test('one rank per stage, three correct ticket links even when filtered, no neighboring theater',()=>{
  const rows=venuePrograms([...all,show('Other','16:00','18:00','other')],day,ev=>ev!==c,()=>true,new Date('2026-12-19T18:48Z'));
  assert.equal(rows.length,2);
  assert.equal(rows[0].lead,b);
  const html=renderVenueBill(rows[0].bill.map(event=>({pin:{event,icon:'🎭'}})),day,'',new Date('2026-12-19T18:48Z'));
  assert.doesNotMatch(html,/Other/);
  const blocks=html.split('class="tm-production"').slice(1);
  assert.equal(blocks.length,3);
  [a,b,c].forEach((row,i)=>{
    assert.ok(blocks[i].includes(row.name));
    assert.ok(decodeURIComponent(blocks[i]).includes(row.url));
  });
});
test('repeat performance advances ahead of a later title without changing its ticket',()=>{
  const repeat=show('Repeat','18:30','20:00');
  const [program]=venuePrograms([c,{...a,showings:[a,repeat]}],day,()=>true,()=>true,new Date('2026-12-19T19:00Z'));
  assert.equal(program.lead,repeat);
  assert.equal(program.bill[1].showings[1].url,repeat.url);
});
test('ranked pins overlap naturally until neighborhood zoom, with exceptions only for shared sites',()=>{
  const pins=Array.from({length:7},(_,i)=>({id:'id'+i,lat:35,lng:-85,happeningRank:i+1,
    event:show('Play'+i,'19:00','21:00','stage'+i),el:{style:{left:'130px',top:'100px'}}}));
  const draw=zoom=>{
    const items=venuePlacements(pins,day,zoom).map(item=>({...item,root:{style:{}},pill:{style:{},offsetHeight:35}}));
    placeStages(items,zoom);
    return items.map(i=>parseFloat(i.root.style.translate.split(' ')[1])||0);
  };
  const atRest=z=>assert.ok(draw(z).every(v=>v===0));
  atRest(10);atRest(14.99);
  const before=draw(15);
  for(const [i,y] of before.entries())for(const other of before.slice(i+1))assert.ok(Math.abs(y-other)>90);
  assert.deepEqual(draw(18),before);
  atRest(14);
  pins.forEach((p,i)=>{p.lat+=i*.00001;p.event.address=i+' Canal St';});
  atRest(15);atRest(20);
  pins[1].event.address='0 Canal Street';
  assert.equal(draw(15).filter(Boolean).length,2);
  atRest(14);
});
test('New Orleans reviewed theater points are independent and keep ticket links',()=>{
 const rows=[['Mahalia Jackson Theater','801 North Rampart Street',29.957399,-90.076897],
 ['Saenger Theatre-New Orleans','1111 Canal Street',29.957399,-90.076897],
 ['Orpheum Theater','129 Roosevelt Way',29.9581394,-90.0758361]].map(([venue_name,address,lat,lng],i)=>({
 venue_name,address,lat,lng,city:'New Orleans',state:'LA',name:'Show'+i,tm_id:'t'+i,
 date_str:day,time_str:'19:00',url:'https://www.ticketmaster.com/event/SHOW'+i}));
 const output=suppressTicketDuplicates(rows);
 assert.deepEqual(output.map(r=>[r.lat,r.lng]),[[29.96319,-90.06946],[29.95641,-90.07257],[29.95449,-90.07282]]);
 assert.deepEqual(output.map(r=>r.url),rows.map(r=>r.url));
 for(const change of [{address:'different'},{lng:-90.1},{is_official:true},{city:'Chattanooga'}]){
   const row={...rows[0],...change};
   assert.deepEqual(suppressTicketDuplicates([row]),[row]);
 }
});
test('Midtown shared point resolves only reviewed names and addresses, preserving ticket identity',()=>{
  const input=[['Richard Rodgers Theatre-NY','226 W. 46th St.'],['Hudson Theatre -NY','145 W. 44th Street'],['Lyric Theatre - NY','213 W 42nd St']].map(([venue_name,address],i)=>({
    venue_name,address,city:'New York',state:'NY',lat:40.7593,lng:-73.990196,name:'Test '+i,
    date_str:day,time_str:'14:00',tm_id:'id'+i,url:'https://www.ticketmaster.com/event/TEST'+i}));
  const output=suppressTicketDuplicates(input);
  assert.equal(new Set(output.map(r=>r.lng)).size,3);
  assert.ok(output.every(r=>r.lng!==-73.990196&&r.url===input.find(x=>x.tm_id===r.tm_id).url));
  assert.equal(suppressTicketDuplicates([{...input[0],address:'Other'}])[0].lng,-73.990196);
});
