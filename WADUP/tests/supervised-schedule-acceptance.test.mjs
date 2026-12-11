import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicWeekdayHours} from '../lib/public-venue-hours.js';
import {businessVenueClock} from '../lib/business-dashboard.js';
import {calendarMapEvents} from '../lib/schedule-publication.js';
import {chooseActivityIndicator} from '../lib/hot-deals.js';
import {previewResearchedSchedule} from '../lib/research-schedule-preview.js';
import {getEventIcon} from '../lib/event-icons.js';

test('legacy weekly hours show missing periods as unknown and render both split shifts', () => {
  const lunch = {day_of_week:5, open_time:'11:00',close_time:'14:00'};
  const evening = {day_of_week:5,open_time:'17:00',close_time:'21:00'};
  const schedule = [{day_of_week:3,has_trivia:true},evening,lunch,lunch];
  assert.equal(publicWeekdayHours(schedule,1),'Hours unavailable');
  assert.equal(publicWeekdayHours(schedule,3),'Hours unavailable');
  assert.equal(publicWeekdayHours(schedule,5),'11:00 AM – 2:00 PM, 5:00 PM – 9:00 PM');
});

test('approved schedule display uses selected dates, venue-local time, cancellations and existing glyphs', () => {
  const venue = {id:'local-venue',lat:35.07,lng:-85.06};
  const weekly = {venue_id:venue.id,recurrence:'weekly',is_active:true,verified_at:'2026-12-11T13:00:00Z'};
  const localGoat = {...weekly,id:'local-goat-happy-hour',weekdays:[0,1,2,3,4,5,6],title:'Daily draft beer and wine special',kind:'happy_hour',start_time:'15:00',end_time:'18:00'};
  const farm = {...weekly,id:'farm-wednesday',weekdays:[3],title:'Wednesday karaoke',kind:'karaoke',start_time:'18:00',end_time:'22:00',occurrence_overrides:{'2026-12-16':'canceled'}};
  const trivia = {...weekly,id:'local-goat-trivia',weekdays:[3],title:'Wednesday team trivia',kind:'trivia',start_time:'19:00'};
  const now = new Date('2026-12-11T16:00:00Z');
  const datesFor = (items,date,accept) => calendarMapEvents(items,[venue],date,now,'2026-12-10',businessVenueClock,accept);
  assert.deepEqual(datesFor([farm,localGoat,trivia],'2026-12-13').map(event=>[event.start_time,getEventIcon(event.event_type)]),[['2026-12-16T19:00:00','🧠']]);
  assert.equal(datesFor([farm],'2026-12-20')[0].start_time,'2026-12-23T18:00:00');
  assert.equal(getEventIcon(datesFor([farm],'2026-12-20')[0].event_type),'🎤');
  const clockRows = datesFor([localGoat],'2026-12-13',kind=>kind==='happy_hour');
  assert.equal(clockRows.length,7);
  assert.equal(clockRows[0].start_time,'2026-12-13T15:00:00');
  assert.equal(getEventIcon(clockRows[0].event_type),'🕒');
});

test('ordinary happy hours use only the existing clock, and only on eligible dates', () => {
  const clock = {start_time:'2026-12-16T15:00:00',end_time:'2026-12-16T18:00:00'};
  const state = {hasDeal:false,hasExceptionalHappyHour:false,events:[],happyHours:[clock]};
  assert.equal(chooseActivityIndicator({...state,selectedDate:'2026-12-16',local:{date:'2026-12-16',time:'15:30'}}),'happy_hour');
  assert.equal(chooseActivityIndicator({...state,selectedDate:'2026-12-16',local:{date:'2026-12-16',time:'18:00'}}),null);
  assert.equal(chooseActivityIndicator({...state,selectedDate:'2026-12-17',local:{date:'2026-12-16',time:'15:30'}}),null);
});

test('approval preview keeps both real matinee and evening ticket slots and rejects duplicate evidence', () => {
  const url = 'https://www.chaballet.org/tickets';
  const title = "Chattanooga Ballet's The Nutcracker";
  const first = {type:'event',title,start:'2026-12-12T14:00',ticket:'https://www.ticketmaster.com/chattanooga-ballets-the-nutcracker-chattanooga-tennessee-12-12-2026/event/1B006522B718B50A'};
  const second = {...first,start:'2026-12-12T19:30',ticket:'https://www.ticketmaster.com/chattanooga-ballets-the-nutcracker-chattanooga-tennessee-12-12-2026/event/1B006522B71DB50D'};
  const venue = {id:'rehearsal-only',timeZone:'America/New_York',officialHosts:['www.chaballet.org'],ticketHosts:['www.ticketmaster.com'],
    sources:[{url,channel:'site',reuse:'verified_facts',branchVerified:true}]};
  const documents = [{url,channel:'site',format:'notes',access:'permitted',observations:[first,second,first]}];
  const result = previewResearchedSchedule({venue,documents,checkedOn:'2026-12-11'});
  assert.deepEqual(result.events.map(show=>[show.time,show.ticketUrl]),[['14:00',first.ticket],['19:30',second.ticket]]);
  assert.equal(result.duplicates,1);
});
