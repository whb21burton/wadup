import test from 'node:test';
import assert from 'node:assert/strict';
import {eventGroups} from '../lib/event-stack.js';
import {catalogTicketUrl} from '../lib/ticket-quality.js';
import {readCatalog} from '../lib/ticketmaster-cache.js';
test('venue identity, selected date, ordered titles and grouped showtimes',()=>{
 const pin=(id,venueId,...times)=>({id,event:{venueId,showings:times.map(timeStr=>({timeStr,dateStr:'day'}))}});
 const groups=eventGroups([pin('tbd','A'),pin('two','A','20:00'),pin('one','A','21:00','18:30'),pin('other','B','17:00')],'day');
 assert.equal(groups.length,2);
 assert.deepEqual(groups[0].map(g=>g.pin.id),['one','two','tbd']);
 assert.deepEqual(groups[0][0].times,['18:30','21:00']);
});
test('known catalog template keeps independent ticket destinations and rejects duplicate redirects',()=>{
 for(const id of ['SHOW1','SHOW2']){
  const target='https://www.ticketmaster.com/event/'+id;
  const raw='https://ticketmaster.evyy.net/c/APP/264167/4272?u='+encodeURIComponent(target)+'&utm_medium=api';
  const url=new URL(catalogTicketUrl(raw));
  assert.equal(url.pathname,'/c/7691820/264167/4272');
  assert.equal(url.searchParams.get('u'),target);
  assert.equal(catalogTicketUrl(raw+'&u=repeat'),null);
 }
});
test('all map pages are consumed once and missing coordinates excluded',async()=>{
 const rows=await readCatalog('2026-12-17','2026-12-17',[-90,90,-180,180],async path=>{
  const page=Number(new URL(path,'https://dev.wadup.app').searchParams.get('page'));
  return Response.json({next:page===0?1:null,rows:[{name:'Show',tm_id:'event'+page,lat:35,lng:-85},{name:'No coordinates',tm_id:'test'}]});
 });
 assert.deepEqual(rows.map(r=>r.tm_id),['event0','event1']);
});
