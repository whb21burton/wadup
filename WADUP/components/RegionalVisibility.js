import {useEffect,useState} from 'react';

export default function RegionalVisibility({request,chains}){
  const [rows,setRows]=useState([]),[venue,setVenue]=useState(''),[chain,setChain]=useState(''),[override,setOverride]=useState('default');
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    request('visibility_status',{}).then(value=>{if(active)setRows(value.venues);}).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[request]);

  async function save(event){
    event.preventDefault();
    setBusy(true);setError('');setMessage('');
    try{
      const result=await request('visibility_set',{venue:venue.trim(),chain,override});
      setRows(result.venues);setMessage('Venue visibility decision saved.');
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }

  return <section>
    <h3>Venue chain assignments and overrides</h3>
    {error&&<p role="alert">{error}</p>}
    {message&&<p role="status">{message}</p>}
    <p>Use the venue ID from its profile URL. To remove its chain and override, select No chain and Follow chain policy.</p>
    <form onSubmit={save}>
      <label>Venue ID <input value={venue} onChange={e=>setVenue(e.target.value)} required maxLength={36}/></label>{' '}
      <label>Chain <select value={chain} onChange={e=>setChain(e.target.value)}><option value="">No chain</option>
        {chains.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>{' '}
      <label>Venue decision <select value={override} onChange={e=>setOverride(e.target.value)}>
        <option value="default">Follow chain policy</option><option value="exclude">Exclude venue</option><option value="allow">Allow venue</option>
      </select></label>{' '}
      <button type="submit" disabled={busy}>Save visibility decision</button>
    </form>
    <ul>{rows.map(item=><li key={item.id}>
      {item.name} · {item.regional_excluded?'Excluded':'Not excluded by chain policy'}{' '}
      <button type="button" onClick={()=>{setVenue(item.id);setChain(item.chain_id??'');setOverride(item.override??'default');}}>Edit {item.name}</button>
    </li>)}</ul>
  </section>;
}
