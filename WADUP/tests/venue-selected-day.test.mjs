import test from 'node:test';
import assert from 'node:assert/strict';
import {selectedVenueHours} from '../lib/public-venue-hours.js';

const weekly=['Closed',null,'11 AM – 2 PM, 5 PM – 9 PM','Open 24 hours','11 AM – 2 AM','11 AM – 3 AM','10 AM – 3 AM'];
const raw={research_version:1,weekly,exceptions:{'2026-12-24':'Holiday hours unconfirmed','2026-12-25':'Closed'}};

test('selected date uses its local weekday, including overnight, split and 24-hour schedules',()=>{
  for (let i=0;i<7;i++) {
    assert.equal(selectedVenueHours('2026-12-'+(13+i),null,raw),weekly[i]??'Hours unavailable');
  }
});

test('only the selected holiday overrides regular hours, including across months',()=>{
  assert.equal(selectedVenueHours('2026-12-24',null,raw),'Holiday hours unconfirmed');
  assert.equal(selectedVenueHours('2026-12-25',null,raw),'Closed');
  assert.equal(selectedVenueHours('2027-01-01',null,raw),'11 AM – 3 AM');
});

test('owner hours and temporary closures take precedence on the affected dates',()=>{
  const business={hours:weekly,holidays:[{date:'2026-12-25',hours:'Noon – 4 PM'}],
    closure:{start:'2026-12-26',end:'2026-12-28'}};
  assert.equal(selectedVenueHours('2026-12-25',business,raw),'Noon – 4 PM');
  for (const day of [26,27,28]) assert.equal(selectedVenueHours('2026-12-'+day,business,raw),'Temporarily closed');
  assert.equal(selectedVenueHours('2026-12-29',business,raw),weekly[2]);
});

test('legacy hours use only the selected day and never fill an explicitly unknown weekday',()=>{
  const rows=[{day_of_week:1,open_time:'17:00',close_time:'22:00'},{day_of_week:1,open_time:'11:00',close_time:'14:00'}];
  assert.equal(selectedVenueHours('2026-12-14',null,null,rows),'11:00 AM – 2:00 PM, 5:00 PM – 10:00 PM');
  assert.equal(selectedVenueHours('2026-12-14',null,raw,rows),'Hours unavailable');
  assert.equal(selectedVenueHours('2026-12-15',null,null,rows),'Hours unavailable');
});
