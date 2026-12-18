import Head from 'next/head';
import { useEffect, useRef, useState } from 'react';
import AdminSidebar from '../../components/AdminSidebar';
import { supabase } from '../../lib/supabase';

export function getServerSideProps({req}) {
  if (process.env.VERCEL_ENV !== 'preview' || req.headers.host !== 'dev.wadup.app' ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== 'https://abershsbvasnmexgaeje.supabase.co') return {notFound:true};
  return {props:{}};
}

async function request(query='',body) {
  const {data:{session}}=await supabase.auth.getSession();
  if (!session) throw new Error('Sign in on the map as a super admin to review rankings.');
  const response=await fetch('/api/admin/rankings'+query,{
    method:body?'POST':'GET',cache:'no-store',
    headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,
  });
  const result=await response.json().catch(()=>null);
  if (!response.ok || !result) throw new Error(result?.error || 'Could not load ranking controls.');
  return result;
}

const expiresIn=hours=>new Date(Date.now()+hours*3600000).toISOString();
const points=value=>Number(value).toFixed(2);
const signed=value=>(value>0?'+':'')+value;

export default function Rankings() {
  const [data,setData]=useState(null);
  const [mode,setMode]=useState('event');
  const [q,setQ]=useState('');
  const [matches,setMatches]=useState(null);
  const [selected,select]=useState(null);
  const [adjustment,setAdjustment]=useState('0');
  const [priority,setPriority]=useState(false);
  const [reason,setReason]=useState('');
  const [duration,setDuration]=useState('168');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const editor=useRef(null);
  const artist=selected?.target_type==='artist';
  const reset=selected?.expires_at && !priority && Number(adjustment)===0;

  useEffect(()=>{
    let live=true;
    request().then(result=>{if (live) setData(result);}).catch(err=>{if(live)setStatus(err.message);});
    const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
      if(event==='SIGNED_OUT') {live=false;setData(null);setMatches(null);select(null);setStatus('Signed out.');}
    });
    return ()=>{live=false;subscription.unsubscribe();};
  },[]);

  function choose(row,kind='event') {
    const target_type=row.target_type||kind;
    select({...row,target_type,catalog_id:target_type==='artist'?(row.catalog_id??row.id):null});
    setAdjustment(String(row.adjustment||0));setPriority(Boolean(row.priority));setReason('');setStatus('');
    requestAnimationFrame(()=>editor.current?.scrollIntoView({block:'start'}));
  }
  async function search(e) {
    e.preventDefault();setStatus('');setBusy(true);setMatches(null);
    try {
      const result=await request('?'+new URLSearchParams({mode,q}));
      setMatches(result.matches);
    } catch(err){setStatus(err.message);}
    finally{setBusy(false);}
  }
  async function save(e) {
    e.preventDefault();
    if (busy || (!priority && !reset && Number(adjustment)===0)) return;
    setStatus('');setBusy(true);
    try {
      const {target_type,name,venue,day,catalog_id}=selected;
      await request('',{target_type,name,venue,day,catalog_id,priority,
        adjustment:priority?0:Number(adjustment),reason:reason.trim(),expires_at:expiresIn(Number(duration))});
      select(null);setStatus(reset?'Adjustment removed.':'Adjustment saved. Reopen the map to refresh.');
      setData(await request());
    } catch(err){setStatus(err.message);}
    finally{setBusy(false);}
  }
  function rows(items,kind='event') {
    return items.map((row,i)=><div key={i} className="entry">
      <div>
        <strong>{row.name}</strong>
        {row.score!=null && <span> · {points(row.score)}</span>}
        {row.expires_at && <span> · {row.priority?'Priority':signed(row.adjustment)+' points'}</span>}
        <small>{[row.day,row.venue,row.city,row.as_of].filter(Boolean).join(' · ')}</small>
        <small>{row.reason || row.basis}</small>
        {row.expires_at && <small>Expires {new Date(row.expires_at).toLocaleString()}</small>}
        {/^https:\/\//i.test(row.source_url||'') && <a href={row.source_url} rel="noreferrer" target="_blank">Check source ↗</a>}
      </div>
      <button disabled={busy} onClick={()=>choose(row,kind)}>{row.expires_at?'Edit':'Review'}</button>
    </div>);
  }

  if (!data) return <div className="venue-page-status admin-loading">
    {status?<div>{status} <a href="/">Return to map</a></div>:<div className="cover-spin" />}</div>;
  return <div className="admin-shell ranking-admin">
    <Head><title>Event rankings · WadUp</title><meta name="robots" content="noindex,nofollow" /></Head>
    <AdminSidebar adminRole={{role:'super_admin'}} />
    <main className="admin-main">
      <h1 className="admin-page-title">Event rankings</h1>
      <p className="admin-page-sub">Development only · Review the next shows and make temporary corrections. Scores apply to matching listings only. An adjustment never creates an event.</p>
      <h2>Find an event or artist</h2>
      <form className="search" onSubmit={search}>
        <select aria-label="Search by" value={mode} disabled={busy} onChange={e=>{setMode(e.target.value);setMatches(null);}}>
          <option value="event">Event title</option><option value="venue">Venue</option><option value="artist">Music artist</option>
        </select>
        <input aria-label="Search term" placeholder="Leave blank for top scores" maxLength={100} value={q} disabled={busy} onChange={e=>{setQ(e.target.value);setMatches(null);}} />
        <button disabled={busy}>Search</button>
      </form>
      <button className="manual" disabled={busy} onClick={()=>choose({name:'',venue:'',day:'',manual:true})}>Enter an exact listing</button>
      <div ref={editor}>
        {status && <p role="status">{status}</p>}
        {selected && <form onSubmit={save} className="edit">
          <fieldset disabled={busy}>
            <h2>{artist?'Artist adjustment':'Event adjustment'}</h2>
            {selected.manual ? <>
              <small>Copy the full event name, local date and venue exactly from the listing.</small>
              {['name','day','venue'].map(k=><label key={k}>{{name:'Exact event name',day:'Local date',venue:'Exact venue name'}[k]}
                <input type={k==='day'?'date':'text'} required maxLength={240} value={selected[k]} onChange={e=>select({...selected,[k]:e.target.value})} /></label>)}
            </> : <><strong>{selected.name}</strong><small>{artist?'Catalog ID '+selected.catalog_id:selected.day+' · '+selected.venue}</small></>}
            {!artist && <label><input type="checkbox" checked={priority} onChange={e=>{setPriority(e.target.checked);setAdjustment('0');}} /> Official event priority · 99.90</label>}
            {!priority && <label>Change in points (−20 to +20)
              <input required type="number" step={1} min={-20} max={20} value={adjustment} onChange={e=>setAdjustment(e.target.value)} /></label>}
            {selected.score!=null && <small>Reference score {points(selected.score)} → {priority?'99.90':points(Math.max(0,Math.min(99.8,Number(selected.score)+Number(adjustment))))}. Final map position depends on eligible listings.</small>}
            {selected.expires_at && <small>Use zero points with priority off to remove this adjustment.</small>}
            <label>Reason for this change<input required minLength={5} maxLength={280} value={reason} onChange={e=>setReason(e.target.value)} /></label>
            {!reset && <label>Expires after<select value={duration} onChange={e=>setDuration(e.target.value)}>
              <option value="24">24 hours</option><option value="72">3 days</option><option value="168">7 days</option><option value="720">30 days</option><option value="2160">90 days</option>
            </select></label>}
            <small>A new save replaces the previous adjustment for this target. Every change is logged.</small>
            <button className="submit" disabled={reason.trim().length<5 || (!priority&&!reset&&Number(adjustment)===0)}>{reset?'Remove adjustment':'Save adjustment'}</button>
            <button type="button" onClick={()=>{select(null);setStatus('');}}>Cancel</button>
          </fieldset>
        </form>}
      </div>
      {matches && <><h2>Search results · up to 20</h2>{matches.length?rows(matches,mode==='artist'?'artist':'event'):<small>No matches in the ranking catalog.</small>}</>}
      <h2>Weekly review</h2>
      <small>Private suggestions. Verify the source before applying an adjustment.</small>
      {data.review.length?rows(data.review):<p>No upcoming suggestions.</p>}
      <h2>Active adjustments</h2>
      {data.active.length?rows(data.active):<p>No active adjustments.</p>}
      {data.active.length===100 && <small>Showing the 100 most recent active changes.</small>}
    </main>
    <style jsx>{`
      .admin-main {min-width:0;overflow-wrap:anywhere}
      .search,.entry {display:flex;gap:10px;align-items:center;justify-content:space-between}
      .search {flex-wrap:wrap}
      .search input {flex:1 1 200px}
      .entry {border-bottom:1px solid #264050;padding:12px 0}
      .entry span,a {color:var(--cyan)}
      small,p {display:block;color:#b3d1dc;font-size:16px;line-height:1.4}
      p[role=status] {padding:12px 0;color:var(--yellow)}
      input,select,button {background:var(--navy);border:1px solid #305267;border-radius:8px;padding:10px;font-size:16px;color:#edfaff;max-width:100%}
      button {cursor:pointer;font-weight:700;font-size:14px}
      button:disabled {opacity:.5;cursor:default}
      .edit {padding:16px;border:1px solid #246478;border-radius:14px;background:#071221}
      fieldset {border:0;min-width:0}
      .edit h2 {margin-top:0}
      label {display:block;margin:12px 0}
      label input:not([type=checkbox]),label select {display:block;width:100%;margin-top:4px;color-scheme:dark}
      .manual {color:var(--cyan);margin:12px 0}
      .submit {background:var(--yellow);color:var(--black);margin:10px 8px 0 0}
      @media(max-width:720px){
        .ranking-admin {flex-direction:column}
        .ranking-admin :global(.admin-sidebar){width:100%}
        .ranking-admin :global(.admin-nav){flex-direction:row;overflow-x:auto;white-space:nowrap;flex:none}
        .ranking-admin :global(.admin-sidebar-footer){display:none}
        .admin-main {padding:12px 16px 48px}
      }
    `}</style>
  </div>;
}
