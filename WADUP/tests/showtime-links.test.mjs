import test from 'node:test';
import {mergeOfficialEventRows} from '../lib/reconcile-venue-performances.js';
import {renderEventPopup} from '../lib/event-popup.js';
import {readCatalog} from '../lib/ticketmaster-cache.js';
import {isPaidTicketLink} from '../lib/ticket-quality.js';
import assert from 'node:assert/strict';
async function verify(official,catalog){
 const day=official[0].dateStr;
 const tickets=await readCatalog(day,day,[-90,90,-180,180],async()=>Response.json({rows:catalog,next:null}));
 const rows=mergeOfficialEventRows(official,tickets);
 assert.equal(rows.length,2);
 const showings=rows.map(r=>({...r,id:'tm_'+r.tm_id,dateStr:r.date_str,timeStr:r.time_str,officialUrl:r.official_url,venueName:r.venue_name}));
 const html=renderEventPopup({...showings[0],showings},day,'','7691820');
 assert.doesNotMatch(html,/save showtime|shared attendance|venue schedule/i);
 const links=[...html.matchAll(/href="([^"]+)"[^>]+aria-label="Get Tickets for ([^",]+)(?:, paid link)?"/g)];
 assert.deepEqual(links.map(m=>m[2]),['2:00 PM','7:00 PM']);
 assert.deepEqual(links.map(m=>new URL(m[1]).searchParams.get('u')),official.map(e=>e.officialUrl));
 assert.equal(html.match(/class="tm-paid-link">Paid link/g).length,2);
 assert.doesNotMatch(html,/may earn a commission/i);
}
test('Walker shows retain the correct branded ticket per time despite reversed catalog ordering',async()=>{
 const day='2026-12-17';
 const official=['14:00:00','19:00:00'].map((timeStr,i)=>({
  venueId:'chattanooga-walker',venueName:'Walker Theatre',name:'Test film',dateStr:day,timeStr,
  location:{lat:35,lng:-85},officialUrl:'https://www.ticketmaster.com/event/TEST'+i+'?brand=walker'
 }));
 const catalog=official.map((row,i)=>({tm_id:'example'+i,name:row.name,date_str:day,time_str:row.timeStr,
  venue_name:'The Walker Theatre',city:'Chattanooga',state:'TN',lat:35,lng:-85,
  url:'https://ticketmaster.evyy.net/c/APP/264167/4272?u='+encodeURIComponent('https://www.ticketmaster.com/test/event/TEST'+i)+'&utm_medium=affiliate'
 }));
 await verify(official,catalog.reverse());
});

test('paid link disclosure is visible on tracked buttons only, not direct tickets',()=>{
 const day='2026-12-18';
 const showings=[
  {dateStr:day,timeStr:'14:00',devCatalog:true,url:'https://www.ticketmaster.com/event/TEST123'},
  {dateStr:day,timeStr:'19:00',officialUrl:'https://www.eventim.us/test'},
  {dateStr:day,timeStr:'21:00'}
 ];
 const html=renderEventPopup({name:'Test',venueName:'Theatre',showings},day,'🎭','7691820');
 assert.doesNotMatch(html,/may earn a commission/i);
 assert.equal(html.match(/class="tm-paid-link">Paid link/g).length,1);
 assert.match(html,/2:00 PM<\/strong><a href="https:\/\/ticketmaster\.evyy\.net\/[^"]+"[^>]+sponsored[^>]+aria-label="Get Tickets for 2:00 PM, paid link"[^>]*>Get Tickets →<span class="tm-paid-link">Paid link<\/span><\/a>/);
 assert.match(html,/7:00 PM<\/strong><a href="https:\/\/www\.eventim\.us\/test"[^>]*>Get Tickets →<\/a>/);
 assert.match(html,/9:00 PM<\/strong><span class="tm-ticket-status">Tickets unavailable/);
 assert.ok(isPaidTicketLink('https://ticketmaster.evyy.net/c/7691820/264167/4272?u=test'));
 assert.equal(isPaidTicketLink('https://ticketmaster.evyy.net.example.com/'),false);
 assert.equal(isPaidTicketLink('https://www.ticketmaster.com/event/TEST123'),false);
});
