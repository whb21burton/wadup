import {pageViewportVenues} from './viewport-inventory.js';
import {performerOccurrences,matchesPerformerOccurrence} from './performers.js';

export async function readIdPages(queryForCursor) {
  return pageViewportVenues(async cursor => {
    const {data,error}=await queryForCursor(cursor);
    if(error)throw Error(error.message);
    return data;
  });
}

export async function readPerformerSeries(client,from,to) {
  return readIdPages(cursor=>client.rpc('wadup_performer_series_page',{
    p_from:from,p_to:to,p_after:cursor,
  }).order('id',{ascending:true}));
}

export function mergeCalendarPerformers(events,series,from,to) {
  const shows=performerOccurrences(series,from,to);
  const bySlot=new Map();
  const slot=event=>JSON.stringify([event.venue_id,event.start_time?.replace(' ','T').slice(0,16),event.event_type]);
  for(const event of events){
    const key=slot(event);
    const group=bySlot.get(key)??[];
    group.push(event);
    bySlot.set(key,group);
  }
  const replaced=new Set();
  for(const show of shows){
    const duplicate=bySlot.get(slot(show))?.find(event=>!replaced.has(event)&&matchesPerformerOccurrence(show,event));
    if(duplicate)replaced.add(duplicate);
  }
  return [...events.filter(event=>!replaced.has(event)),...shows];
}
