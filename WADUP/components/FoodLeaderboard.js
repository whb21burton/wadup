import {useEffect,useState} from 'react';
import Link from 'next/link';
import {supabase} from '../lib/supabase';

const cache = new Map();

export default function FoodLeaderboard({city=null,state=null,profile,onShowMap}) {
  const [categories,setCategories] = useState([]);
  const [food,setFood] = useState('pizza');
  const [leaderboard,setLeaderboard] = useState([]);
  const [selected,setSelected] = useState(null);
  const [places,setPlaces] = useState([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const selectedMember = profile?.id || selected?.member;
  const area = {area_city:city,area_state:state};
  const areaName = [city,state].filter(Boolean).join(', ') || 'United States';

  useEffect(()=>{
    let active=true;
    supabase.from('food_specialties').select('id,label').order('label').then(({data,error})=>{
      if (active) {
        setCategories(data || []);
        if (error) setError('Food specialties are unavailable.');
      }
    });
    return ()=>{active=false;};
  },[]);

  useEffect(()=>{
    setSelected(null);
    if (profile) return;
    let active=true;
    setBusy(true);
    setLeaderboard([]);
    setError('');
    const key=JSON.stringify([food,state,city]);
    const timer=setTimeout(async ()=>{
      const recent=cache.get(key);
      if (recent && Date.now()-recent.at<300_000) {
        if (active) {setLeaderboard(recent.rows);setBusy(false);}
        return;
      }
      const {data,error}=await supabase.rpc('wadup_food_leaderboard',{food,...area});
      if (!error) {
        if (cache.size>=100) cache.delete(cache.keys().next().value);
        cache.set(key,{at:Date.now(),rows:data || []});
      }
      if (!active) return;
      if (error) setError('Food rankings are temporarily unavailable.');
      setLeaderboard(data || []);
      setBusy(false);
    },450);
    return ()=>{active=false;clearTimeout(timer);};
  },[food,city,state,profile]);

  useEffect(()=>{
    setPlaces([]);
    if (!selectedMember) return;
    let active=true;
    supabase.rpc('wadup_food_top_places',{member:selectedMember,food,...area}).then(({data,error})=>{
      if (active) {
        if (error) setError('Personal rankings are temporarily unavailable.');
        setPlaces(data || []);
      }
    });
    return ()=>{active=false;};
  },[selectedMember,food,city,state]);

  return <div>
    <label>Food specialty{' '}
      <select value={food} onChange={event=>setFood(event.target.value)}>
        {categories.map(category=><option key={category.id} value={category.id}>{category.label}</option>)}
      </select>
    </label>
    {!profile && <>
      <p>All-time food raters in {areaName}</p>
      {busy ? <p role="status">Loading food rankings…</p> : !leaderboard.length && <p>No qualifying food ratings in this area yet.</p>}
      <ol>
        {leaderboard.map(member=><li key={member.member}>
          <button type="button" className="auth-link" onClick={()=>setSelected(member)}>
            {member.display_name || '@'+member.username}
          </button>{' '}{member.rating_count} ratings at {member.restaurant_count} restaurants{member.earned ? ' · Pro' : ''}
        </li>)}
      </ol>
    </>}
    {selected && <div>
      {selected.avatar_path && <img width="32" height="32" alt="" loading="lazy"
        src={supabase.storage.from('profile-avatars').getPublicUrl(selected.avatar_path).data.publicUrl}/>}
      <Link href={'/profile/'+encodeURIComponent(selected.username)}>@{selected.username}</Link>
      <p>#{selected.rank_position} in {areaName}{selected.earned?' · Pro Food Rater':''}</p>
    </div>}
    {selectedMember && <>
      <h3>Personal Top 10</h3>
      {places.length ? <ol>{places.map(place=><li key={place.venue_id}>
        <Link href={'/venue/'+place.venue_id}>{place.name}</Link>{' '}
        {Number(place.score).toFixed(1)}/10
      </li>)}</ol> : <p>No ratings for this specialty in {areaName}.</p>}
      {places.length>0 && onShowMap && <button type="button" className="auth-submit"
        onClick={()=>onShowMap(places)}>Show these rankings on the map</button>}
    </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
