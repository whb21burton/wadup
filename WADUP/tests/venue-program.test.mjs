import test from 'node:test';
import assert from 'node:assert/strict';
import {venuePrograms,nextPerformance} from '../lib/venue-program.js';
import {renderVenueBill} from '../lib/event-popup.js';
import {placeStages} from '../lib/event-stack.js';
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
test('distinct theaters at a shared point have non-overlapping stable labels even above four',()=>{
  const items=Array.from({length:7},(_,i)=>({pin:{id:'id'+i,el:{style:{left:'130px',top:'100px'}}},
    root:{style:{}},pill:{style:{},offsetWidth:150,offsetHeight:35},glyph:{offsetWidth:40}}));
  const offsets=()=>items.map(i=>parseFloat(i.root.style.translate.split(' ')[1])||0);
  placeStages(items);
  const before=offsets();
  for(const [i,y] of before.entries())for(const other of before.slice(i+1))assert.ok(Math.abs(y-other)>90);
  placeStages(items);assert.deepEqual(offsets(),before);
  items.forEach((item,i)=>item.pin.el.style.left=i*300+'px');
  placeStages(items);assert.ok(offsets().every(v=>v===0));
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
