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
  const venue=locations.find(location=>location.venue_id===selected)?.venue_id ?? locations[0]?.venue_id;

  useEffect(()=>{
    if (!venue) return;
    let current=true;
    businessRequest(session,{action:'dashboard',target:venue})
      .then(result=>{if(current)setLoaded({venue,result});})
      .catch(error=>{if(current)setLoaded({venue,error:error.message});});
    return ()=>{current=false;};
  },[session,venue]);

  if (!venue) return null;
  const state=loaded?.venue===venue ? loaded : null;
  const dashboard=state?.result;
  const todayItems=dashboard?.agenda.find(day=>day.date===dashboard.today)?.items ?? [];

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
