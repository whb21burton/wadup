import {useEffect,useId,useState} from 'react';
import Link from 'next/link';
import {supabase} from '../lib/supabase';
import {useFriendPresence} from '../lib/friend-presence';

const time = value => new Date(value).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});

export default function VenuePresence({session,venueId,performance}) {
  const panelId=useId();
  const [expanded,setExpanded]=useState(!venueId);
  const [mine,setMine] = useState(null);
  const [audience,setAudience] = useState('none');
  const [friends,setFriends] = useState([]);
  const [selected,setSelected] = useState([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const member=session.user.id;
  const visibleFriends=useFriendPresence(venueId ? member : null,venueId);

  useEffect(()=>{
    if (!expanded) return;
    let active=true;
    supabase.rpc('wadup_my_presence').then(({data})=>{if(active)setMine(data);});
    return ()=>{active=false;};
  },[member,expanded]);

  useEffect(()=>{
    if (!expanded || audience!=='selected') return;
    let active=true;
    supabase.rpc('wadup_my_friends').then(({data,error})=>{
      if (active) {
        setFriends(data || []);
        if (error) setError('Could not list your mutual friends.');
      }
    });
    return ()=>{active=false;};
  },[member,audience,expanded]);

  useEffect(()=>{
    if (!mine?.expires_at) return;
    const timer=setTimeout(()=>setMine(null),Math.max(0,Date.parse(mine.expires_at)-Date.now()));
    return ()=>clearTimeout(timer);
  },[mine]);

  async function update(method,body) {
    setBusy(true);
    setError('');
    try {
      const response=await fetch('/api/profile/presence',{
        method,headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
        body:body && JSON.stringify(body),
      });
      const result=await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update the check-in.');
      setMine(result.presence);
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }

  function locate() {
    if (!navigator.geolocation) {setError('Device location is unavailable in this browser.');return;}
    setBusy(true);
    setError('');
    navigator.geolocation.getCurrentPosition(({coords,timestamp})=>update('POST',{
      venueId,performance,consent:true,audience,friends:audience==='selected'?selected:[],
      lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy,capturedAt:timestamp,
    }),()=>{setBusy(false);setError('Could not verify your location. Check location permission and try again.');},
    {enableHighAccuracy:true,maximumAge:0,timeout:15000});
  }

  return <>
    {venueId&&<button type="button" className="wu-about-share wu-venue-check-in" aria-expanded={expanded} aria-controls={panelId}
      onClick={()=>setExpanded(value=>!value)}>Check In</button>}
    {visibleFriends?.length>0 && <span className="wu-venue-check-in-friends"
      title={visibleFriends.map(friend=>friend.display_name || '@'+friend.username).join(', ')}>
      {visibleFriends.length} {visibleFriends.length===1?'friend':'friends'} here</span>}
    <section id={panelId} hidden={!expanded} className="wu-venue-check-in-panel" aria-label="Verified check-in">
    <h3>Verified check-in</h3>
    {visibleFriends?.length>0 && <ul>{visibleFriends.map(friend=><li key={friend.member}>
      <Link href={'/profile/'+encodeURIComponent(friend.username)}>{friend.display_name || '@'+friend.username}</Link>
      {' · last verified at '+time(friend.verified_at)}
    </li>)}</ul>}
    {mine && <div>
      <p>Last verified at {time(mine.verified_at)}. Expires at {time(mine.expires_at)}.
        {mine.audience==='none' && ' This check-in is private.'}</p>
      <button type="button" className="auth-link" disabled={busy} onClick={()=>update('DELETE')}>End check-in now</button>
    </div>}
    {venueId && <div className="auth-form profile-edit-form">
      <label>Share check-in with{' '}
        <select value={audience} onChange={event=>setAudience(event.target.value)} disabled={busy}>
          <option value="none">Nobody</option>
          <option value="all">All mutual friends</option>
          <option value="selected">Selected mutual friends</option>
        </select>
      </label>
      {audience==='selected' && <fieldset>
        <legend>Choose mutual friends</legend>
        {friends.length===0 && <p>No mutual friends available.</p>}
        {friends.map(friend=><label key={friend.id} style={{display:'block'}}>
          <input type="checkbox" checked={selected.includes(friend.id)} disabled={busy}
            onChange={event=>setSelected(current=>event.target.checked?[...current,friend.id]:current.filter(id=>id!==friend.id))}/>
          {friend.display_name || '@'+friend.username}
        </label>)}
      </fieldset>}
      <button type="button" className="auth-submit" disabled={busy || (audience==='selected' && !selected.length)} onClick={locate}>
        {performance?'Verify location for this saved showtime':'Verify my device location once'}
      </button>
    </div>}
    {error && <p role="alert">{error}</p>}
    </section>
  </>;
}
