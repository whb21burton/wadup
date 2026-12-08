import {hasBusinessScheduleAccess} from '../lib/business-schedule-access.js';
import {scheduleOccurrencesOn} from '../lib/schedule-occurrences.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {buildBusinessAgenda,businessVenueDate,isUpcomingScheduleItem} from '../lib/business-dashboard.js';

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
