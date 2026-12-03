import {useEffect,useState} from 'react';
import Head from 'next/head';
import Link from 'next/link';
import LocationDashboard from '../../components/business/LocationDashboard';
import {supabase} from '../../lib/supabase';
import {businessDevelopmentEnabled,businessRequest,claimMethods,claimRelationships,claimStatuses} from '../../lib/business-development';

export function getServerSideProps({query}) {
  if (!businessDevelopmentEnabled || process.env.VERCEL_ENV==='production') return {notFound:true};
  const venue=typeof query.claim==='string' && /^[a-f0-9-]{36}$/i.test(query.claim) ? query.claim : null;
  return {props:{venue}};
}

function ClaimForm({venue,session}) {
  const [location,setLocation]=useState(undefined);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [method,setMethod]=useState('email');

  useEffect(()=>{
    let active=true;
    supabase.from('venues').select('id,name,city,state').eq('id',venue).eq('is_hidden',false).maybeSingle()
      .then(({data})=>{if(active)setLocation(data);});
    return ()=>{active=false;};
  },[venue]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const fields=Object.fromEntries(new FormData(event.currentTarget));
      const result=await businessRequest(session,{action:'claim',target:venue,...fields});
      setStatus(claimStatuses[result.status]);
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }

  if (location===undefined) return <p role="status">Loading location…</p>;
  if (!location) return <p>This location is unavailable. <Link href="/venue?claim=1">Find another business</Link></p>;
  if (status) return <p role="status">Claim for {location.name} submitted. {status}. <Link href="/business">My Businesses</Link></p>;
  return <>
    <h2>{location.name}</h2>
    <p>{[location.city,location.state].filter(Boolean).join(', ')}</p>
    <p>Claiming is free. WADUP reviews your authority to represent this location before granting access.</p>
    <form className="auth-form profile-edit-form" onSubmit={submit}>
      <label>Your name<input name="name" autoComplete="name" required minLength={2} maxLength={120}/></label>
      <label>Relationship<select name="relationship" defaultValue="owner">
        {Object.entries(claimRelationships).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>Business email<input name="email" type="email" autoComplete="email" required maxLength={254}/></label>
      <label>Business phone<input name="phone" type="tel" autoComplete="tel" required={method==='phone'} minLength={5} maxLength={40}/></label>
      <label>Verification method<select name="method" value={method} onChange={event=>setMethod(event.target.value)}>
        {Object.entries(claimMethods).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>Supporting evidence<textarea name="evidence" required minLength={10} maxLength={2000}
        placeholder="Describe your authorization and where WADUP can independently verify it."/></label>
      <p className="venue-empty-note">Avoid passwords, identity numbers and financial details. Access to an email or phone alone does not establish ownership.</p>
      {error && <p role="alert">{error}</p>}
      <button className="auth-submit" disabled={busy}>{busy?'Submitting…':'Submit claim'}</button>
    </form>
  </>;
}

function BusinessLocations({session}) {
  const [data,setData]=useState(null);
  const [team,setTeam]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);

  useEffect(()=>{
    let active=true;
    businessRequest(session,{action:'mine'}).then(result=>{if(active)setData(result);})
      .catch(failure=>{if(active)setError(failure.message);});
    return ()=>{active=false;};
  },[session]);

  async function change(action,target,details={}) {
    setError('');
    setBusy(true);
    try {
      const result=await businessRequest(session,{action,target,...details});
      if (action==='accept') setData(await businessRequest(session,{action:'mine'}));
      else setTeam({venue:target,people:action==='team'?result:await businessRequest(session,{action:'team',target})});
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }

  return <>
    <p><Link className="claim-link" href="/venue?claim=1">Claim a Business</Link></p>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading your locations…</p>}
    {data && <>
      <LocationDashboard locations={data.locations.filter(location=>location.status==='active')} session={session}/>
      <h2>Locations</h2>
      {data.locations.length===0 && <p>You don’t manage any locations yet.</p>}
      <div className="browse-grid">{data.locations.map(location=>
        <section id={`location-${location.venue_id}`} className="browse-card" key={location.venue_id}>
          <h3><Link href={`/venue/${location.venue_id}`}>{location.name}</Link></h3>
          <p>{[location.city,location.state].filter(Boolean).join(', ')} · {location.role}</p>
          {location.status==='invited'
            ? <button className="auth-link" disabled={busy} onClick={()=>change('accept',location.venue_id)}>Accept location invitation</button>
            : <p>Verified location</p>}
          {location.status==='active' && location.role==='owner' &&
            <button className="auth-link" disabled={busy} onClick={()=>change('team',location.venue_id)}>Manage location team</button>}
          {team?.venue===location.venue_id && <>
            <ul>{team.people.map(person=><li key={person.member}>{person.username} · {person.role} · {person.status}
              {person.role!=='owner' && <button className="auth-link" disabled={busy}
                onClick={()=>change('remove',location.venue_id,{member:person.member})}>Remove access for {person.username}</button>}
            </li>)}</ul>
            <form className="auth-form profile-edit-form" onSubmit={event=>{
              event.preventDefault();
              change('invite',location.venue_id,Object.fromEntries(new FormData(event.currentTarget)));
            }}>
              <label>WADUP username<input name="username" required maxLength={80}/></label>
              <label>Location role<select name="role"><option value="employee">Employee</option><option value="manager">Manager</option></select></label>
              <button className="auth-submit" disabled={busy}>Invite to this location</button>
            </form>
          </>}
        </section>)}</div>
      <h2>Your claims</h2>
      {data.claims.length===0
        ? <p>No submitted claims.</p>
        : <ul>{data.claims.map(claim=><li key={claim.id}>{claim.name} · {claimStatuses[claim.status]}</li>)}</ul>}
    </>}
  </>;
}

export default function BusinessAccess({venue}) {
  const [session,setSession]=useState(undefined);
  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,active)=>setSession(active));
    return ()=>subscription.unsubscribe();
  },[]);
  return <main className="browse-page">
    <Head><title>{venue?'Claim a Business':'My Businesses'} — WADUP</title><meta name="robots" content="noindex,nofollow"/></Head>
    <header className="browse-header">
      <Link href={venue?`/venue/${venue}`:'/'} className="venue-back-btn" aria-label={venue?'Back to venue':'Back to map'}>←</Link>
      <h1>{venue?'Claim a Business':'My Businesses'}</h1>
    </header>
    {session===undefined ? <p role="status">Loading account…</p> : !session
      ? <p>Sign in with your WADUP account to manage or claim a location. <Link href={venue?`/venue/${venue}`:'/'}>Return to WADUP</Link></p>
      : venue ? <ClaimForm key={session.user.id+venue} venue={venue} session={session}/>
      : <BusinessLocations key={session.user.id} session={session}/>}
  </main>;
}
