import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceVenue,venueBadge} from '../lib/performance-venue.js';
import {matchEventVenue} from '../lib/event-venues.js';
import {renderEventPopup} from '../lib/event-popup.js';
import {readFileSync} from 'node:fs';

test('performance venue is independent of changing shows',()=>{
 for(const [venueName,expected] of [
  ['Madison Square Garden','arena'],['Kennedy Center','arts'],['Outdoor Amphitheatre','outdoor'],
  ['Music Box Theatre-NY','theater'],['AMC Movie Theater',null],['Cinemark Theatre',null],
  ['Restaurant',null],['Songbirds','music'],['Tivoli Theatre','theater']
 ]){
  const venueType=matchEventVenue({venueName,city:'Chattanooga',state:'TN'})?.type;
  for(const segment of ['Music','Comedy','Arts & Theatre'])
    assert.equal(performanceVenue({venueName,venueType,segment}),expected,venueName);
 }
});
const day='2026-12-18';
const show=(timeStr,endStr,icon)=>({pin:{icon,event:{dateStr:day,timeStr,endStr}}});
test('one active or next event, timed progress, overnight and no fabricated ends',()=>{
 const rows=[show('21:00','00:30','🎵'),show('18:00:00','20:00','🎭')];
 const at=time=>venueBadge(rows,day,{date:day,time});
 const badge=at('19:00');
 assert.equal(badge.icon,'🎭');
 assert.equal((badge.now-badge.start)/(badge.end-badge.start),.5);
 assert.equal(at('20:00').icon,'🎵');
 assert.ok(at('20:00').start>at('20:00').now);
 assert.equal(venueBadge(rows,day,{date:'2026-12-19',time:'00:30'}),undefined);
 assert.equal(venueBadge([show('21:00',null,'🎵')],day,{date:day,time:'22:00'}).end,null);
 assert.equal(venueBadge(rows,'2026-12-20',{date:day,time:'18:00'}),undefined);
});
test('venue comes before the show and individual times',()=>{
 const showings=['14:00','19:00'].map(timeStr=>({dateStr:day,timeStr}));
 const html=renderEventPopup({venueName:'Walker Theatre',name:'Concert',showings},day,'🎵','');
 assert.match(html,/class="popup-name">Walker Theatre<.*🎵 Concert.*2:00 PM.*7:00 PM/s);
 assert.match(html,/2:00 PM/);
 assert.match(html,/7:00 PM/);
});

import {productionIcon} from '../lib/performance-venue.js';
import {renderVenueBill} from '../lib/event-popup.js';

function production(name,icon,genre,...times){
  return {pin:{icon,category:genre==='Comedy'?'Comedy':'Theater',event:{
    name,genre,venueName:'Westside Theatre',showings:times.map((timeStr,i)=>({
      timeStr,dateStr:day,officialUrl:'https://www.eventim.us/'+genre+'/'+i
    }))
  }}};
}
test('four full-color production icons and five ticket actions for five performances',()=>{
  const rows=[production('Hamilton','🎭','Musical','14:00','19:00'),
    production('Nutcracker','🩰','Ballet','15:00'),
    production('Standup','😂','Comedy','18:00'),
    production('La Traviata','🎭','Opera','20:00')];
  assert.equal(rows.map(r=>productionIcon(r.pin)).join(''),'🎭🎭😂🎼');
  const html=renderVenueBill(rows,day,'');
  assert.equal(html.match(/>Get Tickets →/g).length,5);
  assert.equal(html.match(/Hamilton/g).length,1);
  assert.doesNotMatch(html,/<details>/);
  assert.match(html,/2:00 PM<\/strong><a href="https:\/\/www.eventim.us\/Musical\/0"/);
  assert.match(html,/7:00 PM<\/strong><a href="https:\/\/www.eventim.us\/Musical\/1"/);
});
test('shared URL needs no time chooser and unrelated dates never leak',()=>{
  const row=production('A & B','🎭','Musical','13:00','17:00','20:00');
  const times=row.pin.event.showings;
  times[1].officialUrl=times[0].officialUrl;
  times[2].dateStr='2026-12-19';
  const html=renderVenueBill([row],day,'');
  assert.match(html,/A &amp; B/);
  assert.match(html,/1:00 PM.*5:00 PM/s);
  assert.equal(html.match(/href="https:\/\/www.eventim.us\/Musical\/0"/g).length,2);
  assert.doesNotMatch(html,/details|8:00 PM/);
  assert.equal(html.match(/>Get Tickets →/g).length,2);
});

test('compact popup uses one bounded scroller and natural-height ticket rows',()=>{
  const rows=[production('A long production name for a narrow phone','🎭','Musical','14:00','19:00'),
    production('Another show','😂','Comedy','15:00','18:00','20:00')];
  const html=renderVenueBill(rows,day,'');
  assert.match(html,/class="gm-iw tm-event-popup"/);
  assert.equal(html.match(/class="tm-showtimes"/g).length,1);
  assert.equal(html.match(/class="tm-showtime-row"/g).length,5);
  assert.equal(html.match(/class="tm-ticket-action"/g).length,5);
  assert.doesNotMatch(html,/display:grid|grid-template|<section/);
  const css=readFileSync(new URL('../styles/globals.css',import.meta.url),'utf8');
  assert.match(css,/\.gm-iw\.tm-event-popup\s*\{[^}]*width: 224px;[^}]*height: auto;/s);
  assert.match(css,/\.tm-event-popup \.tm-showtimes\s*\{[^}]*max-height: 132px;[^}]*overflow-y: auto;/s);
  assert.match(css,/\.tm-event-popup \.tm-showtime-row\s*\{[^}]*display: flex;[^}]*height: auto;[^}]*justify-content: space-between;/s);
});

test('lengthy admission details follow all ticket rows instead of separating them',()=>{
 const showings=['19:00','21:15'].map((timeStr,i)=>({
  dateStr:day,timeStr,lat:35.04,lng:-85.30,
  officialUrl:'https://www.eventim.us/comedy/'+i,
  program:{linkKind:'tickets',doors:i?'20:55':'18:00',terms:'Ages 18 and up. Food or drink minimum applies.'}
 }));
 const html=renderEventPopup({venueName:'Comedy Catch',name:'Comedy show',showings},day,'😂','',new Date('2026-12-18T17:00:00Z'));
 assert.equal(html.match(/class="tm-ticket-action"/g).length,2);
 assert.ok(html.lastIndexOf('class="tm-showtime-row"') < html.indexOf('class="tm-production-notes"'));
 assert.match(html,/7:00 PM · Doors 6:00 PM.*9:15 PM · Doors 8:55 PM/s);
 assert.match(html,/Ages 18 and up/);
});

import {productionBadges,paintVenue,tickProductions} from '../lib/performance-venue.js';
test('two different shows coexist, a repeat stays single and keeps its slot',()=>{
 const a=production('Hamilton','🎭','Musical','14:00','19:00');
 const b=production('Band','🎵','Music','20:00');
 a.pin.event.showings[0].endStr='16:00';
 a.pin.event.showings[1].endStr='21:00';
 const badges=time=>productionBadges([a,b],day,{date:day,time});
 assert.deepEqual(badges('15:00').map(s=>s.icon),['🎭','🎵']);
 assert.equal(badges('16:00')[0].priority,2);
 assert.equal(badges('19:00')[0].priority,0);
 assert.deepEqual(badges('21:00').map(s=>s.icon),['🎵']);
});

test('full color on the pin and name, independent movement alongside an upcoming show',()=>{
 const before=global.document;
 const element=()=>({dataset:{},style:{setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}},children:[],setAttribute(){},
   appendChild(child){this.children.push(child);child.parentNode=this;},
   replaceChildren(child){this.firstElementChild=child;this.appendChild(child);}
 });
 global.document={createElement:element};
 try{
   const a=production('Play','🎭','Drama','14:00');
   const b=production('Band','🎵','Music','20:00');
   a.pin.event.showings[0].endStr='16:00';
   Object.assign(a.pin.event,{lat:40.76,lng:-73.98});
   a.pin.el=element();
   const at=h=>Date.parse(day+'T'+h+':00Z');
   for(const rank of [1,null]){
     const pill=element(),glyph=element();
     pill.style.display=rank?'':'none';
     paintVenue(a.pin,[a,b],day,glyph,pill,rank,at('18:30'));
     const strip=a.pin.showStrip;
     assert.equal(strip.parentNode,rank?pill:glyph.firstElementChild);
     assert.equal(strip.className,'wu-production-icons');
     const [play,music]=strip.children;
     assert.match(music.style.cssText,/opacity:1;filter:none/);
     assert.equal(music.textContent,'🎵');
     const root={querySelectorAll:()=>[strip]};
     for(const time of ['18:30','19:00','20:00','20:59']){
       assert.equal(tickProductions(root,at(time)),false);
       paintVenue(a.pin,[a,b],day,glyph,pill,rank,at(time));
       assert.equal(strip.children[0],play);
       assert.equal(strip.children[1],music);
       if(time==='20:00')assert.equal(play.style['--wu-elapsed'],'50%');
       assert.equal(music.style['--wu-elapsed'],undefined);
       assert.equal(play.textContent,'🎭');
       assert.equal(music.textContent,'🎵');
     }
     assert.equal(tickProductions(root,at('21:00')),true);
   }
 }finally{global.document=before;}
});

test('stadium soccer badge follows the visible name through rank changes',()=>{
 const before=global.document;
 const element=()=>({style:{setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}},dataset:{},children:[],setAttribute(){},
  appendChild(child){
   if(child.parentNode)child.parentNode.children=child.parentNode.children.filter(x=>x!==child);
   this.children.push(child);child.parentNode=this;
  },
  replaceChildren(child){this.firstElementChild=child;this.appendChild(child);}
 });
 global.document={createElement:element};
 try{
  const row=production('MLS Cup','⚽','Soccer','19:30');
  Object.assign(row.pin,{category:'Sports',el:element()});
  Object.assign(row.pin.event,{venueName:'Bank of America Stadium',lat:35.225,lng:-80.853});
  const glyph=element(),pill=element();
  for(const [shown,rank] of [[true,1],[false,null],[true,null],[false,null],[true,1]]){
   pill.style.display=shown?'':'none';
   paintVenue(row.pin,[row],day,glyph,pill,rank,Date.parse(day+'T20:00:00Z'));
   const art=glyph.firstElementChild;
   assert.equal(art.textContent,'🏟️');
   assert.equal(row.pin.showStrip.children[0].textContent,'⚽');
   assert.equal(row.pin.showStrip.parentNode,shown?pill:art);
   assert.equal(pill.children.length+art.children.length,1);
  }
 }finally{global.document=before;}
});

import {timeTicketIcon} from '../lib/performance-venue.js';
import {tickBadges} from '../lib/activity-progress.js';
test('ticket on bare art follows the same clock and resets for a combined pin',()=>{
  const node={dataset:{},classList:{contains:c=>c==='wu-ticket-corner'},
    style:{setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}}};
  const event={lat:35.04,lng:-85.30,dateStr:'2026-12-19',timeStr:'12:00',endStr:'14:00'};
  timeTicketIcon(node,event,event.dateStr,Date.parse('2026-12-19T17:00Z'));
  tickBadges({querySelectorAll:()=>[node]},Date.parse('2026-12-19T18:00Z'));
  assert.equal(node.style['--wu-fraction'],'0.5');
  assert.equal(node.style['--wu-elapsed'],'50%');
  timeTicketIcon(node,null,event.dateStr);
  assert.equal(node.style['--wu-fraction'],undefined);
  assert.equal(node.style['--wu-elapsed'],undefined);
  assert.equal(node.hidden,false);
});
