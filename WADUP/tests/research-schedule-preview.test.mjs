import assert from 'node:assert/strict';
import {test} from 'node:test';
import {previewResearchedHours,previewResearchedSchedule} from '../lib/research-schedule-preview.js';

const url='https://venue.example/calendar/';
const venue={id:'venue',timeZone:'America/Chicago',officialHosts:['venue.example'],
  sources:[{url,channel:'site',reuse:'verified_facts',branchVerified:true}]};
const checkedOn='2026-12-11';
const row={sourceUrl:url,timeZone:'America/Chicago',closed:false};

test('hours preview keeps explicit closures, split sessions, dated exceptions and unknown days',()=>{
  const result=previewResearchedHours({venue,checkedOn,records:[
    {...row,day:'mon',closed:true},{...row,day:'fri',start:'11:00',end:'14:00'},
    {...row,day:'fri',start:'16:00',end:'21:00'}, {...row,date:'2026-12-25',closed:true},
  ]});
  assert.equal(result.status,'private_preview');
  assert.equal(result.weekly.mon[0].closed,true);
  assert.equal(result.weekly.fri.length,2);
  assert.equal(result.exceptions['2026-12-25'][0].closed,true);
  assert.ok(result.unknownWeekdays.includes('tue'));
});
test('hours preview holds overlapping periods, inconsistent time zones and protected listings',()=>{
  const records=[{...row,day:'fri',start:'11:00',end:'14:00'},{...row,day:'fri',start:'13:00',end:'18:00'}];
  assert.equal(previewResearchedHours({venue,checkedOn,records}).holds[0].reason,'conflicting_periods');
  assert.equal(previewResearchedHours({venue,checkedOn,records:[{...records[0],timeZone:'America/New_York'}]}).holds[0].reason,'unverified_source_or_time_zone');
  assert.equal(previewResearchedHours({venue:{...venue,protected:true},checkedOn,records}).status,'held');
});
test('schedule preview keeps individual showtimes and routes promotions out of ordinary schedules',()=>{
  const weekly={type:'series',title:'Friday rehearsal',kind:'live_music',recurrence:'weekly',days:['fri'],startTime:'18:00',endTime:'20:00'};
  const date='2026-12-19';
  const show={type:'event',title:'Live set',start:date+'T14:00'};
  const documents=[{url,channel:'site',format:'notes',access:'permitted',observations:[
    weekly,{...weekly,title:'Drink specials',kind:'happy_hour'},show,{...show,start:date+'T17:00'},
  ]}];
  const result=previewResearchedSchedule({venue,documents,checkedOn});
  assert.equal(result.series.length,1);
  assert.ok(result.holds.some(item=>item.reason==='requires_schedule_or_deal_review'));
  assert.deepEqual(result.events.map(event=>event.time),['14:00','17:00']);
});
