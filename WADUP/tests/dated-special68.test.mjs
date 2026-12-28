import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildVenueCalendar} from '../lib/venue-calendar.js';
import {isScheduledEventKind} from '../lib/schedule-publication.js';

test('show a public dated special alongside trivia on the selected day only',()=>{
 const item={id:'a',title:'Dinner special',description:'$5 tacos',kind:'food_special',event_date:'2026-12-29',recurrence:'one_time',start_time:'18:00',end_time:'22:00'};
 const agenda=date=>buildVenueCalendar(date,[item,{...item,id:'b',kind:'trivia',title:'Trivia',description:'',start_time:'19:00'}],[],[]);
 assert.deepEqual(agenda('2026-12-29').map(x=>[x.kind,x.description]),[['food_special','$5 tacos'],['trivia','']]);
 assert.equal(agenda('2026-12-30').length,0);
 assert.equal(buildVenueCalendar(item.event_date,[{...item,is_active:false}],[],[]).length,0);
 assert.equal(isScheduledEventKind(item.kind),false);
 assert.equal(isScheduledEventKind('trivia'),true);
 assert.doesNotMatch(readFileSync(new URL('../pages/venue/[id].js',import.meta.url),'utf8'),/filter\(entry=>!\[[^\]]*food_special/);
});
