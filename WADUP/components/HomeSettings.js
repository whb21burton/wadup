import {useEffect,useState} from 'react';

const fields = {street:'Street address',city:'City',state:'State',zip:'ZIP code'};
const blank = {street:'',city:'',state:'',zip:''};

export default function HomeSettings({token,onStatusChange}) {
  const [settings,setSettings] = useState(null);
  const [slot,setSlot] = useState(1);
  const [form,setForm] = useState(blank);
  const [consent,setConsent] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');

  async function request(method,body,signal) {
    const response = await fetch('/api/profile/homes',{
      method,signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:body && JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load your private home settings.');
    return result;
  }

  useEffect(() => {
    const controller = new AbortController();
    request('GET',null,controller.signal).then(setSettings).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  },[token]);

  async function modify(method,body,confirmation) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await request(method,body);
      setSettings(result);
      onStatusChange(result.homes.some(home=>home.slot===1 || home.days>=result.required_days));
      if (method==='PUT') {
        setForm(blank);
        setConsent(false);
      }
      setMessage(confirmation);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  function verifyDay() {
    if (!navigator.geolocation) { setError('Device location is unavailable in this browser.'); return; }
    setBusy(true);
    setError('');
    setMessage('');
    navigator.geolocation.getCurrentPosition(
      ({coords,timestamp}) => modify('POST',{
        consent:true,lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy,captured_at:timestamp,
      },'Second-home location checked for today.'),
      () => { setBusy(false); setError('Location could not be checked. Try again with location permission enabled.'); },
      {enableHighAccuracy:true,maximumAge:0,timeout:15000}
    );
  }

  return <section aria-labelledby="home-settings-heading">
    <h2 id="home-settings-heading">Private home settings</h2>
    <p>A matched address gives Local rating weight within {settings?.radius_miles ?? 25} miles. Address matching alone cannot verify residency. Your address stays private on WADUP.</p>
    {settings?.homes.map(home=><div key={home.slot}>
      <strong>{home.slot===1?'Primary home':'Second home'}</strong>
      <p>{home.address}</p>
      <button type="button" className="auth-link" disabled={busy}
        onClick={()=>modify('DELETE',{slot:home.slot},'Home removed.')}>Remove {home.slot===1?'primary':'second'} home</button>
      {home.slot===2 && <>
        <p>{home.days} of {settings.required_days} qualifying days in the last {settings.window_days} days.</p>
        <button type="button" className="auth-link" disabled={busy} onClick={verifyDay}>Share my location once and verify today</button>
      </>}
    </div>)}
    <form className="auth-form profile-edit-form" onSubmit={event=>{event.preventDefault();modify('PUT',{slot,consent,...form},'Private home saved.');}}>
      <label htmlFor="home-slot">Home to validate</label>
      <select id="home-slot" value={slot} onChange={event=>setSlot(Number(event.target.value))}>
        <option value={1}>Primary home</option>
        <option value={2}>Second home</option>
      </select>
      {Object.entries(fields).map(([key,label])=><div key={key} className="profile-edit-field">
        <label htmlFor={'home-'+key}>{label}</label>
        <input id={'home-'+key} value={form[key]} required maxLength={key==='state'?2:key==='zip'?5:120}
          onChange={event=>setForm(previous=>({...previous,[key]:event.target.value}))}/>
      </div>)}
      <label><input type="checkbox" required checked={consent} onChange={event=>setConsent(event.target.checked)}/>
        Send this address to the US Census Geocoder to match its location
      </label>
      <button className="auth-submit" disabled={busy || !settings}>Validate and save home</button>
    </form>
    {error && <div className="auth-error" role="alert">{error}</div>}
    {message && <div className="auth-info" role="status">{message}</div>}
  </section>;
}
