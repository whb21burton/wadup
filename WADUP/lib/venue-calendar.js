import {visibleEvent,dragRacing} from './event-visibility.mjs';
import {scheduleOccurrencesOn} from './schedule-occurrences.js';
import {formatSchedulePrice} from './schedule-prices.js';
import {shiftScheduleDate} from './schedule-publication.js';
import {matchesPerformerOccurrence} from './performers.js';
import {liveOccurrenceState} from './performer-live.js';
import {reviewedRecurringTicket} from './ticket-quality.js';
import {getEventIcon} from './event-icons.js';

export function buildVenueCalendar(date, schedule, events, offers, liveRows={}) {
  const entries = schedule.flatMap(item => scheduleOccurrencesOn(item,date).map(occurrence=>({
    ...occurrence,price:formatSchedulePrice(item),ticketUrl:occurrence.source==='owner_correction' ? null : reviewedRecurringTicket(item.source_url),
  })));
  for (const event of events) {
    if (event.canceled || event.start_time?.slice(0,10)!==date) continue;
    const duplicate=entries.findIndex(item=>matchesPerformerOccurrence(event,{
      title:item.title,event_type:item.kind,start_time:item.date+'T'+item.start,
    }));
    const schedule=duplicate<0?null:entries.splice(duplicate,1)[0];
    entries.push({id:'event-'+event.id,date,title:event.title,kind:event.event_type,
      start:event.start_time.slice(11,16),end:event.end_time?.slice(11,16),
      description:event.description||schedule?.description,ticketUrl:event.ticket_url,performerUsername:event.username,presenceRequired:Boolean(event.member),
      performerLive:liveOccurrenceState(liveRows,event.series_id,event.originalDate),
      endDate:event.end_time?.slice(0,10),performer:event.performer,isFree:event.is_free,
      restrictions:event.restrictions,price:event.price_range??(event.price_cents==null?schedule?.price:
        event.price_cents===0?'Free':formatSchedulePrice({offer_price_cents:event.price_cents})),
      source:event.owner_corrected_at?'owner_correction':null,itemId:schedule?.itemId,originalDate:schedule?.originalDate});
  }
  for (const offer of offers) {
    if (offer.date!==date) continue;
    entries.push({id:'offer-'+offer.id,date,title:offer.title,kind:'happy_hour',exceptional:true,
      start:offer.start_time.slice(0,5),end:offer.end_time.slice(0,5),restrictions:offer.terms,
      regularCents:offer.regular_cents,offerCents:offer.offer_cents});
  }
  return entries.filter(visibleEvent).sort((a,b)=>(a.start || '99:99').localeCompare(b.start || '99:99') || (a.title||'').localeCompare(b.title||''));
}

export function calendarActivityIcon(entry) {
  if (dragRacing(entry)) return '🏎️';
  return getEventIcon(entry.kind,'🎫');
}

export function buildUpcomingVenueAgenda(local, days, schedule, events, offers, liveRows={}) {
  const now=local.date+'T'+local.time;
  // An overnight event is kept under its original date while it is still live.
  const overnightDates=events.filter(event=>!event.canceled && event.start_time?.slice(0,10)<local.date &&
    event.end_time?.slice(0,16).replace(' ','T')>now).map(event=>event.start_time.slice(0,10));
  const dates=[...new Set([...overnightDates,...Array.from({length:days},(_,offset)=>shiftScheduleDate(local.date,offset))])].sort();
  return dates.flatMap(date=>{
    const items=buildVenueCalendar(date,schedule,events,offers,liveRows).flatMap(entry=>{
      const end=entry.end && (entry.endDate||date)+'T'+entry.end;
      const live=Boolean(entry.performerLive || !entry.presenceRequired && entry.start && date+'T'+entry.start<=now && end && now<end);
      if((end && end<=now) || (date<local.date && !live))return [];
      return [{...entry,live}];
    });
    items.sort((a,b)=>Number(b.live)-Number(a.live));
    return items.length?[{date,items}]:[];
  });
}

export function venueAddressLabel(address, city, state) {
  const parts=[address,city,state].map(part=>part?.trim()||'');
  const [street,town,region]=parts;
  if(!street)return [town,region].filter(Boolean).join(', ');
  const normalize=value=>value.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const suffix=' '+normalize(street.replace(/,?\s+(?:USA|United States(?: of America)?)$/i,'').replace(/\s+\d{5}(?:-\d{4})?$/,''));
  const locality=normalize([town,region].filter(Boolean).join(' '));
  if(!locality||suffix.endsWith(' '+locality))return street;
  if(town&&suffix.endsWith(' '+normalize(town)))return [street,region].filter(Boolean).join(', ');
  if(region&&suffix.endsWith(' '+normalize(region))){
    const last=street.match(/(?:,|\s)+[A-Za-z]{2}(?:\s+\d{5}(?:-\d{4})?)?(?:,?\s+(?:USA|United States(?: of America)?))?$/i);
    if(last&&town)return [street.slice(0,last.index).trim(),town,last[0].replace(/^[,\s]+/,'')].filter(Boolean).join(', ');
    return street;
  }
  return parts.filter(Boolean).join(', ');
}
