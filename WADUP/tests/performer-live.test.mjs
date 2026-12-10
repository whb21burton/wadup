import test from 'node:test';
import assert from 'node:assert/strict';
import {liveOccurrenceKey,liveOccurrenceState,performerLiveLabel} from '../lib/performer-live.js';
import {buildVenueCalendar,buildUpcomingVenueAgenda} from '../lib/venue-calendar.js';

test('LIVE belongs to the original occurrence and expires at its exact end',()=>{
  const original='2026-12-11', moved='2026-12-12', id='p7-fixture';
  const expires='2026-12-13T02:00:00Z';
  const now=Date.parse(expires);
  const rows={[liveOccurrenceKey(id,original)]:{state:'reported',expires_at:expires}};
  assert.equal(liveOccurrenceState(rows,id,original,now-1),'reported');
  assert.equal(liveOccurrenceState(rows,id,original,now),null);
  assert.equal(liveOccurrenceState(rows,id,moved,now-1),null);
  assert.equal(performerLiveLabel(null),'Scheduled');
  assert.equal(performerLiveLabel('reported'),'LIVE · Performer-reported');
  assert.equal(performerLiveLabel('confirmed'),'Venue-confirmed LIVE');
});

test('selected-date details and agenda share LIVE state without inferring it from schedule time',()=>{
  const date='2026-12-11', local={date,time:'19:30'};
  const event={id:'show',series_id:'series',originalDate:date,member:'member',source:'performer',
    title:'Fixture show',event_type:'live_music',start_time:date+'T19:00:00',end_time:date+'T20:00:00',ticket_url:'https://example.test/tickets'};
  const makeRows=state=>({[liveOccurrenceKey(event.series_id,date)]:{state,expires_at:'2090-01-01T00:00:00Z'}});
  assert.equal(buildUpcomingVenueAgenda(local,1,[],[event],[])[0].items[0].live,false);
  for(const state of ['reported','confirmed']){
    const entry=buildVenueCalendar(date,[],[event],[],makeRows(state))[0];
    assert.equal(entry.performerLive,state);
    assert.equal(entry.ticketUrl,event.ticket_url);
    assert.equal(buildUpcomingVenueAgenda(local,1,[],[event],[],makeRows(state))[0].items[0].live,true);
  }
});
