import {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';

export default function ManageFoodSpecialties({venueId,token}) {
  const [options,setOptions]=useState([]);
  const [selected,setSelected]=useState([]);
  const [busy,setBusy]=useState(true);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    Promise.all([
      supabase.from('food_specialties').select('id,label').order('label'),
      supabase.from('venue_food_specialties').select('specialty').eq('venue_id',venueId),
    ]).then(([all,current])=>{
      if (!active) return;
      if (all.error||current.error) {setError('Could not load available food specialties.');return;}
      setOptions(all.data || []);
      setSelected((current.data || []).map(row=>row.specialty));
      setBusy(false);
    });
    return ()=>{active=false;};
  },[venueId]);

  async function save() {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response=await fetch('/api/admin/food-specialties',{
        method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({venueId,foods:selected}),
      });
      const result=await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save food specialties.');
      setMessage('Food specialties saved.');
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }
  return <fieldset>
    <legend>Eligible food ratings</legend>
    <div className="admin-checkbox-grid">
      {options.map(food=><label className="admin-checkbox-item" key={food.id}>
        <input type="checkbox" checked={selected.includes(food.id)} disabled={busy}
          onChange={event=>setSelected(previous=>event.target.checked?[...previous,food.id]:previous.filter(id=>id!==food.id))}/>
        {food.label}
      </label>)}
    </div>
    <button type="button" className="admin-save-btn" onClick={save} disabled={busy}>Save eligible food ratings</button>
    {error && <div className="admin-modal-error" role="alert">{error}</div>}
    {message && <p role="status">{message}</p>}
  </fieldset>;
}
