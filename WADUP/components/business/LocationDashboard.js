import {ManageHotDeals} from './HotDeals';
import {hotDealsEnabled} from '../../lib/hot-deals';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {businessListingEnabled,businessMenuEnabled,businessRequest} from '../../lib/business-development';

function Schedule({items}) {
  return <ul>{items.map(item=><li key={item.id}>
    {item.start && <><time>{item.start}</time>{' · '}</>}{item.title}{' · '}
    <span>{item.source === 'owner_correction' ? 'Owner corrected' : item.source === 'schedule' ? 'Venue schedule' : item.imported ? 'Imported event' : 'Listed event'}</span>
    {item.ticketUrl && <>{' · '}<a href={item.ticketUrl} target="_blank" rel="noreferrer">Tickets for {item.start}</a></>}
  </li>)}</ul>;
}

export default function LocationDashboard({locations,session}) {
  const [selected,setSelected]=useState('');
  const [loaded,setLoaded]=useState(null);
  const [review,setReview]=useState(null);
  const [refresh,setRefresh]=useState(0);
  const venue=locations.find(location=>location.venue_id===selected)?.venue_id ?? locations[0]?.venue_id;

  useEffect(()=>{
    if (!venue) return;
    let current=true;
    businessRequest(session,{action:'dashboard',target:venue})
      .then(result=>{if(current)setLoaded({venue,result});})
      .catch(error=>{if(current)setLoaded({venue,error:error.message});});
    return ()=>{current=false;};
  },[session,venue,refresh]);

  if (!venue) return null;
  const state=loaded?.venue===venue ? loaded : null;
  const dashboard=state?.result;
  const todayItems=dashboard?.agenda.find(day=>day.date===dashboard.today)?.items ?? [];

  async function resolveConflict(conflict,resolution) {
    setReview({venue,pending:true});
    try {
      await businessRequest(session,{action:'resolve_calendar_conflict',target:venue,conflict,resolution});
      setRefresh(value=>value+1);
      setReview(null);
    } catch(error) {
      setReview({venue,error:error.message});
    }
  }
  return <section aria-labelledby="business-dashboard-heading">
    <h2 id="business-dashboard-heading">Location dashboard</h2>
    <div className="auth-form profile-edit-form">
      <label>Business location<select value={venue} onChange={event=>{
        setLoaded(null);
        setSelected(event.target.value);
      }}>
        {locations.map(location=><option key={location.venue_id} value={location.venue_id}>
          {location.name}{location.city ? ` · ${location.city}` : ''}
        </option>)}
      </select></label>
    </div>
    {!state && <p role="status">Loading dashboard…</p>}
    {state?.error && <p role="alert">{state.error}</p>}
    {dashboard && <div className="browse-grid">
      <section className="browse-card">
        {dashboard.image && <img width="64" height="64" src={dashboard.image} alt=""/>}
        <h3>{dashboard.location.name}</h3>
        <p>Verified · {dashboard.location.role}</p>
        <ul>
          <li><Link href={`/venue/${venue}`}>Preview public listing</Link></li>
          {businessListingEnabled && dashboard.location.role!=='employee'
            ? <li><Link href={`/business/listing?venue=${venue}`}>Manage listing and reviews</Link></li>
            : <li><Link href={`/venue/${venue}#venue-reviews`}>Read customer reviews</Link></li>}
          {businessMenuEnabled && dashboard.restaurant && dashboard.location.role!=='employee' &&
            <li><Link href={`/business/menu?venue=${venue}`}>Manage permanent menu</Link></li>}
          {dashboard.location.role==='owner' && <li><a href={`#location-${venue}`}>Employee access</a></li>}
          <li><a href="#business-calendar">Business calendar</a></li>
          {dashboard.location.role!=='employee' && <li><Link href={'/venue/'+venue+'?tab=schedule'}>Manage calendar</Link></li>}
        </ul>
        <p>Billing is currently unavailable.</p>
      </section>
      {hotDealsEnabled&&['owner','manager'].includes(dashboard.location.role)&&
        <ManageHotDeals key={venue} venue={venue} session={session} role={dashboard.location.role}/>}
      <section className="browse-card">
        <h3>Activity in the last 30 days</h3>
        <dl>
          <dt>Profile views</dt><dd>{dashboard.counts.views}</dd>
          <dt>Check-ins</dt><dd>{dashboard.counts.checkins}</dd>
          <dt>New written reviews</dt><dd>{dashboard.counts.reviews}</dd>
          <dt>Website clicks</dt><dd>Tracking unavailable</dd>
          <dt>Direction clicks</dt><dd>Tracking unavailable</dd>
        </dl>
      </section>
      <section className="browse-card">
        <h3>Organic ratings</h3>
        {dashboard.ratings.count>0
          ? <p>{Number(dashboard.ratings.score).toFixed(1)} / 10 · {dashboard.ratings.count} ratings</p>
          : <p>No organic rating is available yet.</p>}
        <p>Geographic ranking details are currently unavailable.</p>
      </section>
      <section className="browse-card">
        <h3>Today’s activities and promotions</h3>
        {todayItems.length ? <Schedule items={todayItems}/>
          : <p>{dashboard.today ? 'No activities are scheduled for today.' : 'The venue’s time zone is unavailable.'}</p>}
      </section>
      {dashboard.attention && <section className="browse-card" aria-labelledby="calendar-attention-heading">
        <h3 id="calendar-attention-heading">Needs Attention</h3>
        {review?.venue===venue && review.error && <p role="alert">{review.error}</p>}
        {!dashboard.attention.conflicts.length && !dashboard.attention.schedules.length && <p>Nothing needs attention.</p>}
        {dashboard.attention.conflicts.map(conflict=><div key={conflict.id}>
          <h4>{conflict.current_title}</h4>
          <p>Imported update: {conflict.proposed_title}</p>
          {conflict.current_description!==conflict.proposed_description && <>
            <p>Current: {conflict.current_description}</p>
            <p>Imported: {conflict.proposed_description}</p>
          </>}
          {dashboard.location.role==='owner' && <>
            <button type="button" disabled={review?.venue===venue && review.pending} onClick={()=>resolveConflict(conflict.id,'retain_correction')}>Keep my correction</button>
            <button type="button" disabled={review?.venue===venue && review.pending} onClick={()=>resolveConflict(conflict.id,'accept_source')}>Accept source update</button>
          </>}
        </div>)}
        {dashboard.attention.schedules.length>0 && <ul>{dashboard.attention.schedules.map(item=><li key={item.id+item.kind}>
          {item.title} · {item.kind} <time dateTime={item.date}>{item.date}</time>
          {item.days ? ' · '+item.days+' days remaining' : ''}
        </li>)}</ul>}
      </section>}
      <section className="browse-card" id="business-calendar">
        <h3>Business calendar</h3>
        <p>Next 30 days in the venue’s local time.</p>
        {dashboard.calendarLimited && <p>This preview shows up to 200 items from each schedule source.</p>}
        {dashboard.agenda.length===0 && <p>No upcoming activities are available.</p>}
        {dashboard.agenda.map(day=><div key={day.date}>
          <h4><time dateTime={day.date}>{new Intl.DateTimeFormat('en-US',{
            dateStyle:'medium',timeZone:'UTC',
          }).format(new Date(day.date))}</time></h4>
          <Schedule items={day.items}/>
        </div>)}
      </section>
    </div>}
  </section>;
}
