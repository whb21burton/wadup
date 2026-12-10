import {socialDevelopmentEnabled} from './social-development.js';
import {scheduleOccurrencesOn} from './schedule-occurrences.js';
import {shiftScheduleDate} from './schedule-publication.js';

export const performersEnabled=socialDevelopmentEnabled &&
  process.env.NEXT_PUBLIC_SUPABASE_URL==='https://abershsbvasnmexgaeje.supabase.co';
export const performerKinds={musician:'Musician',band:'Band',dj:'DJ',comedian:'Comedian',other:'Other entertainer'};
export const performanceKinds={live_music:'Live music',dj:'DJ set',comedy:'Comedy',special_event:'Performance'};

export function performerOccurrences(series,from,to) {
  return series.flatMap(row=>{
    const recurring=row.weekdays.length>0;
    const item={...row,recurrence:recurring?'weekly':'one_time',event_date:row.starts_on};
    const events=[];
    for(let date=from;date<=to;date=shiftScheduleDate(date,1)){
      for(const show of scheduleOccurrencesOn(item,date)) events.push({
        id:show.id,series_id:row.id,originalDate:show.originalDate,venue_id:row.venue_id,title:show.title,description:show.description,
        event_type:show.kind,start_time:date+'T'+show.start+':00',end_time:date+'T'+show.end+':00',
        ticket_url:row.ticket_url,price_cents:row.price_cents,performer:row.stage_name,source:'performer',
        member:row.member,username:row.username,avatar_path:row.avatar_path,venue_name:row.venue_name,
      });
    }
    return events;
  }).sort((a,b)=>a.start_time.localeCompare(b.start_time)||a.id.localeCompare(b.id));
}

const normal=value=>String(value||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export function matchesPerformerOccurrence(show,other) {
  return show.source==='performer' && other.source!=='performer' && !other.member &&
    other.start_time?.replace(' ','T').slice(0,16)===show.start_time.slice(0,16) &&
    (!other.venue_id || other.venue_id===show.venue_id) &&
    other.event_type===show.event_type &&
    (normal(other.title)===normal(show.title) || Boolean(other.performer && normal(other.performer)===normal(show.performer)));
}

export async function performerRequest(session,body) {
  const response=await fetch('/api/performers',{method:'POST',headers:{
    Authorization:'Bearer '+session.access_token,'Content-Type':'application/json',
  },body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error || 'Performer request failed.');
  return data;
}
