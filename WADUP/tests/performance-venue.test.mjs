import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceVenue,venueBadge} from '../lib/performance-venue.js';
import {matchEventVenue} from '../lib/event-venues.js';
import {renderEventPopup} from '../lib/event-popup.js';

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
test('a concert in a theater retains the music category and individual performance times',()=>{
 const showings=['14:00','19:00'].map(timeStr=>({dateStr:day,timeStr}));
 const html=renderEventPopup({venueName:'Walker Theatre',name:'Concert',showings},day,'🎵','',new Date(),'Music');
 assert.match(html,/Walker Theatre · Music/);
 assert.match(html,/2:00 PM/);
 assert.match(html,/7:00 PM/);
});
