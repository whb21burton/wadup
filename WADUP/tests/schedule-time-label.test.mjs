import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleTimeLabel} from '../lib/schedule-time-label.mjs';
const offer={kind:'happy_hour',title:'All-day Happy Hour',description:'Every day during operating hours. Select shots $4.99.'};
const label=overrides=>scheduleTimeLabel({...offer,...overrides},value=>value);
test('explicit operating-hour offer displays its scope without invented times',()=>{
  assert.equal(label({}),'During operating hours');
  for(const other of [{kind:'music'},{title:'Happy Hour'},{description:null},{end:'18:00'},{description:'Not every day during operating hours.'}])
    assert.equal(label(other),'Time not listed');
});
test('explicit clock times and brunch end retain precedence',()=>{
  assert.equal(label({start:'14:00',end:'18:00'}),'14:00 – 18:00');
  assert.equal(label({kind:'brunch',end:'14:00'}),'Until 14:00');
});
