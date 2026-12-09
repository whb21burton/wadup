export const monthOrdinals = [[1,'First'],[2,'Second'],[3,'Third'],[4,'Fourth'],[-1,'Last']];

export function scheduleRepeatLabel(item,days) {
  if (item.recurrence!=='weekly') return item.event_date;
  const weekdays = (item.weekdays||[]).map(day=>days[day]).join(', ');
  if (item.month_ordinals?.length) {
    const months = monthOrdinals.filter(([n])=>item.month_ordinals.includes(n)).map(([,label])=>label);
    return months.join(', ')+' '+weekdays+' of the month';
  }
  return item.week_interval===2 ? 'Every other week · '+weekdays : weekdays;
}

export default function ScheduleRepeatPattern({item,update,anchorInput=false}) {
  const monthly = Boolean(item.month_ordinals?.length);
  const type = monthly ? 'monthly' : item.week_interval===2 ? 'alternate' : 'weekly';
  return <>
    <label>Repeat pattern<select value={type} onChange={event=>{
      const pattern=event.target.value;
      update(value=>({...value,week_interval:pattern==='alternate'?2:1,
        month_ordinals:pattern==='monthly'?[1]:[]}));
    }}>
      <option value="weekly">Every week</option>
      <option value="alternate">Every other week</option>
      <option value="monthly">Selected weeks of the month</option>
    </select></label>
    {monthly&&<fieldset><legend>Which occurrences of each selected weekday?</legend>
      {monthOrdinals.map(([number,label])=><label key={number}>
        <input type="checkbox" checked={item.month_ordinals.includes(number)} onChange={()=>{
          update(value=>{
            const ordinals=value.month_ordinals.includes(number)
              ? value.month_ordinals.filter(n=>n!==number) : [...value.month_ordinals,number];
            return ordinals.length ? {...value,month_ordinals:ordinals} : value;
          });
        }}/>{label}
      </label>)}
    </fieldset>}
    {anchorInput&&type==='alternate'&&<label>First active week starts on<input type="date" required
      value={item.starts_on||''} onChange={event=>update(value=>({...value,starts_on:event.target.value}))}/></label>}
  </>;
}
