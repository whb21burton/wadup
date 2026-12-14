import assert from 'node:assert/strict';
import test from 'node:test';
import {homeHappenings, homeHappeningEmoji, matchesHappyHourDate} from '../lib/home-happenings.js';
import {calendarMapHappyHours} from '../lib/schedule-publication.js';
import {matchesDiscoveryReviewVenue} from '../lib/discovery-review.js';
import {ordinaryMapEmoji} from '../lib/event-icons.js';
import {nightlifeMapEmoji} from '../lib/map-category-refinement.js';
import {getVenueBadges} from '../lib/data.js';

const today = '2026-12-14';
const tomorrow = '2026-12-15';
const local = {date:today,time:'17:00'};
const occurrence = (kind, date = today, fields = {}) => ({
  event_type:kind, title:kind, start_time:date+'T18:00:00', end_time:date+'T20:00:00', ...fields,
});

test('home requires an actual selected-day occurrence, even if a venue has listing or popularity flags', () => {
  assert.deepEqual(homeHappenings([], [], today, local), []);
  const rows = [
    occurrence('live_music'),
    occurrence('trivia', tomorrow),
    occurrence('karaoke', today, {canceled:true}),
    occurrence('specials', today, {start_time:null}),
    occurrence('special_event', today, {start_time:today+'T12:00',end_time:today+'T15:00'}),
    occurrence('food_special'),
    occurrence('happy_hour'),
  ];
  assert.deepEqual(homeHappenings(rows, [], today, local).map(x=>x.event_type),
    ['live_music','food_special']);
  assert.deepEqual(homeHappenings(rows, [], tomorrow, local).map(x=>x.event_type), ['trivia']);
});

test('home keeps distinct showtime tickets and deduplicates repeated calendar records', () => {
  const first = occurrence('live_music', today, {ticket_url:'https://events.example/early'});
  const second = occurrence('live_music', today, {start_time:today+'T21:00:00',end_time:null,ticket_url:'https://events.example/late'});
  assert.deepEqual(homeHappenings([first,{...first},second], [], today, local).map(x=>x.ticket_url),
    ['https://events.example/early','https://events.example/late']);
});

test('approved-offer feed stays bound to its local date and active window', () => {
  const offer={id:'offer',kind:'happy_hour',title:'Happy hour',local_date:today,start_time:'16:00:00',end_time:'18:00:00'};
  assert.equal(homeHappenings([], [offer], today, local)[0].active_offer,true);
  assert.equal(homeHappeningEmoji(occurrence('happy_hour'),'🍖','exceptional_happy_hour'),'🕒');
  assert.deepEqual(homeHappenings([], [offer], tomorrow, local),[]);
  assert.deepEqual(homeHappenings([], [offer], today, {...local,time:'18:00'}),[]);
});

test('protected listings appear in matching categories and never merely because WADUP is selected', () => {
  const row = {category:'restaurant', subcategory:'BBQ',name:'Highway 58 BBQ'};
  assert.equal(matchesDiscoveryReviewVenue(row,'wadup',[],false),false);
  assert.equal(matchesDiscoveryReviewVenue(row,'restaurant',['BBQ'],false),true);
  assert.equal(matchesDiscoveryReviewVenue(row,'restaurant',['Pizza'],false),false);
  assert.equal(matchesDiscoveryReviewVenue(row,'bars',[],false),false);
  assert.equal(matchesDiscoveryReviewVenue(row,'restaurant',[],true),false);
});

test('only authorized Hot Deal indicators use a flame and ordinary homepage pins use event icons', () => {
  assert.equal(ordinaryMapEmoji('🔥️'),null);
  assert.equal(ordinaryMapEmoji('🍖'),'🍖');
  assert.equal(nightlifeMapEmoji({subcategory:'Brewery',custom_emoji:'🔥'},today),'🍺');
  assert.ok(getVenueBadges({},true,false,false).every(badge=>!badge.icon.includes('🔥')));
  assert.equal(homeHappeningEmoji(occurrence('karaoke'),'🍖',null),'🎤');
  for (const type of ['trivia','karaoke','live_music','sports_game','comedy']) {
    assert.equal(homeHappeningEmoji(occurrence(type),'🍖',type),'🍖');
  }
  assert.equal(homeHappeningEmoji(occurrence('happy_hour'),'🍖',null),'🕒');
  assert.equal(homeHappeningEmoji(occurrence('trivia'),'🍖','deal'),'🍖');
});

test('the clock filter matches only verified occurrences on the selected day, including earlier that day', () => {
  const schedule={id:'happy',venue_id:'venue',kind:'happy_hour',title:'Happy Hour',recurrence:'once',event_date:today,
    start_time:'13:00',end_time:'15:00',is_active:true,verified_at:today+'T00:00:00Z'};
  const projected=items=>calendarMapHappyHours(items,[{id:'venue'}],today,new Date(),today,()=>local);
  assert.equal(matchesHappyHourDate(projected([schedule]),today),true);
  assert.equal(matchesHappyHourDate(projected([schedule]),tomorrow),false);
  assert.equal(matchesHappyHourDate(projected([{...schedule,verified_at:null}]),today),false);
  assert.equal(matchesHappyHourDate([occurrence('happy_hour',today,{canceled:true}),occurrence('food_special')],today),false);
});
