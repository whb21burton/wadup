import {readSchedulePrices,formatSchedulePrice} from '../lib/schedule-prices.js';
import {scheduleOccursOn} from '../lib/schedule-occurrences.js';
import {calendarMapEvents,scheduleOccurrenceIsPublic,schedulePolicyDate,scheduleReconfirmationDate,scheduleReminderDays} from '../lib/schedule-publication.js';
import {hasBusinessScheduleAccess,hasLegacyScheduleAccess} from '../lib/business-schedule-access.js';
import {scheduleOccurrencesOn} from '../lib/schedule-occurrences.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {buildBusinessAgenda,businessVenueClock,businessVenueDate,isUpcomingScheduleItem} from '../lib/business-dashboard.js';

test('the agenda uses the venue day and preserves separate same-title tickets', () => {
  const today = businessVenueDate({lat:35.0456,lng:-85.3096},new Date('2026-12-08T02:00:00Z'));
  assert.equal(today,'2026-12-07');
  const rows = [
    {id:1,title:'Concert',start_time:today+'T14:00:00',ticket_url:'https://example.test/matinee'},
    {id:2,title:'Concert',start_time:today+'T19:30:00',ticket_url:'https://example.test/evening'},
    {id:3,title:'Concert',start_time:today+'T19:30:00',ticket_url:'https://example.test/evening'},
  ];
  const matchingSchedule = {id:4,title:' concert ',recurrence:'one_time',event_date:today,start_time:'19:30:00'};
  const [{items}] = buildBusinessAgenda(today,[matchingSchedule],rows);
  assert.deepEqual(items.map(({start,ticketUrl})=>[start,ticketUrl]),[
    ['14:00','https://example.test/matinee'],['19:30','https://example.test/evening'],
  ]);
});

test('weekly schedule honors date bounds and occurrence edits and suppressions', () => {
  const schedule = {
    id:1,title:'Trivia',kind:'trivia',recurrence:'weekly',weekdays:[1],start_time:'18:00:00',
    starts_on:'2026-12-07',ends_on:'2026-12-28',
    occurrence_overrides:{'2026-12-07':'canceled','2026-12-14':'deleted',
      '2026-12-21':{title:'Holiday trivia',start_time:'19:30:00'}},
  };
  const agenda = buildBusinessAgenda('2026-12-07',[schedule],[]);
  assert.deepEqual(agenda.map(({date,items})=>[date,items[0].title,items[0].start]),[
    ['2026-12-21','Holiday trivia','19:30'],['2026-12-28','Trivia','18:00'],
  ]);
});


test('public schedule omits expired series and past or canceled one-off listings', () => {
  const today = '2026-12-07';
  const expired = {recurrence:'weekly',ends_on:'2026-12-06'};
  const confirmed = {...expired,ends_on:'2026-12-28'};
  const oneOff = {recurrence:'one_time',event_date:today};
  assert.equal(isUpcomingScheduleItem(expired,today),false);
  assert.equal(isUpcomingScheduleItem(confirmed,today),true);
  assert.equal(isUpcomingScheduleItem({...oneOff,event_date:'2026-12-06'},today),false);
  assert.equal(isUpcomingScheduleItem(oneOff,today),true);
  assert.equal(isUpcomingScheduleItem({...oneOff,occurrence_overrides:{[today]:'canceled'}},today),false);
});

test('rescheduling one repeat merges customer and owner data at the new venue date', () => {
  const row = {
    id:20,title:'Trivia',recurrence:'weekly',weekdays:[1],start_time:'18:00:00',
    starts_on:'2026-12-07',ends_on:'2026-12-28',
    occurrence_overrides:{'2026-12-07':{date:'2026-12-09',title:'Special trivia',start_time:'20:00:00'}},
  };
  assert.deepEqual(scheduleOccurrencesOn(row,'2026-12-07'),[]);
  const [moved]=scheduleOccurrencesOn(row,'2026-12-09');
  assert.equal(moved.originalDate,'2026-12-07');
  assert.equal(moved.source,'owner_correction');
  assert.equal(moved.start,'20:00');
  assert.equal(scheduleOccurrencesOn(row,'2026-12-14')[0].start,'18:00');
  assert.deepEqual(buildBusinessAgenda('2026-12-07',[row],[]).map(day=>day.date),[
    '2026-12-09','2026-12-14','2026-12-21','2026-12-28',
  ]);
});


test('only active owners and managers can manage the matching venue', () => {
  const member = {venue_id:'first',status:'active',role:'manager'};
  assert.equal(hasBusinessScheduleAccess([member],'first'),true);
  assert.equal(hasBusinessScheduleAccess([{...member,role:'owner'}],'first'),true);
  assert.equal(hasBusinessScheduleAccess([member],'second'),false);
  assert.equal(hasBusinessScheduleAccess([{...member,role:'employee'}],'first'),false);
  assert.equal(hasBusinessScheduleAccess([{...member,status:'revoked'}],'first'),false);
  assert.equal(hasBusinessScheduleAccess([{...member,status:'invited'}],'first'),false);
});

test('a legacy venue owner cannot bypass active membership checks under the publication policy', () => {
  const venue={owner_id:'owner'};
  assert.equal(hasLegacyScheduleAccess({id:'owner'},venue,null),true);
  assert.equal(hasLegacyScheduleAccess({id:'owner'},venue,'2026-12-08'),false);
  assert.equal(hasLegacyScheduleAccess({id:'other'},venue,null),false);
  assert.equal(hasLegacyScheduleAccess(null,venue,null),false);
});

test('publication deadlines use venue-local days through DST and restart on reconfirmation', () => {
  const venue={lat:35.0456,lng:-85.3096};
  assert.deepEqual(businessVenueClock(venue,new Date('2026-03-08T07:30:00Z')),{date:'2026-03-08',time:'03:30'});
  assert.deepEqual(businessVenueClock(venue,new Date('2026-11-01T06:30:00Z')),{date:'2026-11-01',time:'01:30'});
  const weekly={recurrence:'weekly'};
  assert.equal(scheduleReconfirmationDate(weekly,'2026-12-07','2026-12-07',null),'2027-03-07');
  assert.equal(scheduleReconfirmationDate(weekly,'2026-12-08','2026-12-07','2026-12-08'),'2027-03-08');
  for (const [day,offset] of [['2027-02-21',14],['2027-02-28',7],['2027-03-06',1]]) {
    assert.equal(scheduleReminderDays('2027-03-07',day),offset);
  }
  assert.equal(scheduleOccurrenceIsPublic(weekly,{date:'2027-03-07'},{date:'2027-03-06'},'2026-12-07'),false);
  assert.equal(schedulePolicyDate('2027-02-29'),null);
});

test('one-time events stop at their local ending and promotions require expiration', () => {
  const event={recurrence:'one_time',kind:'live_music'}, on={date:'2026-12-07',end:'20:00'};
  assert.equal(scheduleOccurrenceIsPublic(event,on,{date:on.date,time:'19:59'}),true);
  assert.equal(scheduleOccurrenceIsPublic(event,on,{date:on.date,time:'20:00'}),false);
  const promotion={recurrence:'one_time',kind:'promotion'};
  assert.equal(scheduleOccurrenceIsPublic(promotion,on,{date:on.date,time:'19:59'}),false);
  assert.equal(scheduleOccurrenceIsPublic({...promotion,ends_on:'2026-12-08'},on,{date:'2026-12-08',time:'12:00'}),true);
});

test('the existing Events feed receives timed organized activities and excludes ordinary specials', () => {
  const date='2026-12-07';
  const base={venue_id:'v',recurrence:'one_time',event_date:date,start_time:'19:00',end_time:'20:00'};
  const fixtures=['trivia','happy_hour','food_special','comedy','promotion','watch_party']
    .map(kind=>({...base,id:kind,title:kind,kind}));
  const published=calendarMapEvents(fixtures,[{id:'v'}],date,new Date(),'2026-12-01',()=>({date,time:'10:00'}));
  assert.deepEqual(published.map(event=>event.event_type),['trivia','comedy','watch_party']);
  assert.ok(published.every(event=>event.start_time===date+'T19:00:00'));
  const hours = calendarMapEvents(fixtures,[{id:'v'}],date,new Date(),'2026-12-01',()=>({date,time:'10:00'}),kind=>kind==='happy_hour');
  assert.deepEqual(hours.map(event=>event.event_type),['happy_hour']);
});

test('monthly and alternating recurrences honor local dates, multiple weekdays and stored overrides',()=>{
  const monthly={id:'monthly',recurrence:'weekly',weekdays:[1,6],month_ordinals:[1,3,-1],occurrence_overrides:{
    '2027-01-16':'canceled','2027-01-30':{date:'2027-01-31',start_time:'19:00'}
  }};
  for(const date of ['2027-01-02','2027-01-04','2027-01-16','2027-01-30']) assert.equal(scheduleOccursOn(monthly,date),true);
  assert.equal(scheduleOccursOn(monthly,'2027-01-09'),false);
  assert.equal(scheduleOccurrencesOn(monthly,'2027-01-16').length,0);
  assert.equal(scheduleOccurrencesOn(monthly,'2027-01-31')[0].originalDate,'2027-01-30');
  const alternating={recurrence:'weekly',weekdays:[0,4],week_interval:2,starts_on:'2027-03-07',ends_on:'2027-04-04'};
  for(const date of ['2027-03-07','2027-03-11','2027-03-21','2027-04-04']) assert.equal(scheduleOccursOn(alternating,date),true);
  for(const date of ['2027-03-04','2027-03-14','2027-04-08']) assert.equal(scheduleOccursOn(alternating,date),false);
});

test('ordinary specials support documented prices and discounts without inferring a regular price',()=>{
  const prices=readSchedulePrices({offer_price_cents:'6.50',regular_price_cents:''},'food_special');
  assert.equal(prices.offer_price_cents,650);
  assert.equal(prices.regular_price_cents,null);
  assert.equal(formatSchedulePrice(prices),'$6.50');
  assert.equal(formatSchedulePrice(readSchedulePrices({discount_percent:'50'},'happy_hour')),'50% off');
  assert.equal(readSchedulePrices({discount_cents:'1',discount_percent:'50'},'happy_hour'),null);
  assert.equal(readSchedulePrices({regular_price_cents:'5',offer_price_cents:'6'},'food_special'),null);
});
