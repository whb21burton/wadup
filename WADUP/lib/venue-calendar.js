import {scheduleOccurrencesOn} from './schedule-occurrences.js';
import {formatSchedulePrice} from './schedule-prices.js';
import {getEventIcon} from './event-icons.js';

export function buildVenueCalendar(date, schedule, events, offers) {
  const entries = schedule.flatMap(item => scheduleOccurrencesOn(item,date).map(occurrence=>({
    ...occurrence,price:formatSchedulePrice(item),
  })));
  for (const event of events) {
    if (event.canceled || event.start_time?.slice(0,10)!==date) continue;
    entries.push({id:'event-'+event.id,date,title:event.title,kind:event.event_type,
      start:event.start_time.slice(11,16),end:event.end_time?.slice(11,16),
      description:event.description,ticketUrl:event.ticket_url,
      source:event.owner_corrected_at?'owner_correction':null});
  }
  for (const offer of offers) {
    if (offer.date!==date) continue;
    entries.push({id:'offer-'+offer.id,date,title:offer.title,kind:'happy_hour',exceptional:true,
      start:offer.start_time.slice(0,5),end:offer.end_time.slice(0,5),description:offer.terms,
      regularCents:offer.regular_cents,offerCents:offer.offer_cents});
  }
  return entries.sort((a,b)=>(a.start || '99:99').localeCompare(b.start || '99:99') || (a.title||'').localeCompare(b.title||''));
}

export function calendarActivityIcon(entry) {
  return getEventIcon(entry.kind,'🎫');
}
