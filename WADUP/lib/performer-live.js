export function liveOccurrenceKey(performance,date) {
  return performance+'/'+date;
}

export function liveOccurrenceState(rows,performance,date,now=Date.now()) {
  const row=rows[liveOccurrenceKey(performance,date)];
  return row&&Date.parse(row.expires_at)>now?row.state:null;
}

export function performerLiveLabel(state) {
  if(state==='confirmed')return 'Venue-confirmed LIVE';
  if(state==='reported')return 'LIVE · Performer-reported';
  return 'Scheduled';
}
