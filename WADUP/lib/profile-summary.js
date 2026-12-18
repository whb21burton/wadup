// Keep denominators aligned with the profile audit. Never treat a populated field
// or a successful HTTP request as independent corroboration.
const essentials=['address','phone','website','hours'];
export function summarizeProfiles(rows){
  const unique=new Map(rows.map(r=>[r.id,r.audit]));
  if(unique.size!==rows.length)throw Error('Duplicate profile on a completeness page');
  const n=unique.size;
  const summary={total:n,mean:null,verified:0,awaiting:0,conflicts:0,bound:0,address:0,phone:0,website:0,hours:0};
  let sum=0;
  for(const a of unique.values()){
    sum+=a.score;
    if(a.bound)summary.bound++;
    if(a.contested)summary.conflicts++;
    // Verification coverage has an intentionally narrow meaning. These three
    // fields require exact current values linked to reviewed, dated evidence.
    if(!a.contested&&essentials.slice(0,3).some(k=>a.fields[k].status==='verified'))summary.verified++;
    else summary.awaiting++;
    for(const k of essentials)if(!a.fields[k].lines.length)summary[k]++;
  }
  if(n)summary.mean=Math.round(sum*100/n)/100;
  return summary;
}
export function geography(rows,by){
  const groups=new Map();
  for(const r of rows){
    const label=by==='city'?[r.city,r.state].filter(Boolean).join(', ')||'Unknown city':r.audit.county||'Unassigned';
    if(!groups.has(label))groups.set(label,[]);
    groups.get(label).push(r);
  }
  return [...groups].map(([place,list])=>({place,...summarizeProfiles(list)}))
    .sort((a,b)=>b.total-a.total||a.place.localeCompare(b.place));
}
// Closing observation for each sampled period. No interpolation across missing dates.
export function historyRows(days,period){
  const seen=new Map();
  for(const row of [...days].sort((a,b)=>a.day.localeCompare(b.day))){
    let key=row.day;
    if(period==='month')key=key.slice(0,7);
    if(period==='week'){
      const d=new Date(key+'T00:00:00Z');
      d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
      key=d.toISOString().slice(0,10);
    }
    seen.set(key,{...row,period:key});
  }
  return [...seen.values()].reverse();
}
