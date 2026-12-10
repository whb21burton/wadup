import {useEffect,useState} from 'react';
import Link from 'next/link';
import {supabase} from '../lib/supabase';
import {getImageContents} from '../lib/business-menu';
import {formatTime,localIsoDate} from '../lib/data';
import {shiftScheduleDate} from '../lib/schedule-publication';
import {performerKinds,performanceKinds,performerRequest,performerOccurrences} from '../lib/performers';
import {changePerformerLive,getPerformerDeviceSample,usePerformerLive} from './performer-live';
import {liveOccurrenceState,performerLiveLabel} from '../lib/performer-live';
import {getEventIcon} from '../lib/event-icons';

const links=['website','instagram','youtube','facebook','tiktok'];
const weekdayLabels=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const coverUrl=path=>supabase.storage.from('profile-avatars').getPublicUrl(path).data.publicUrl;
const formData=event=>new FormData(event.currentTarget);
const text=(form,name)=>String(form.get(name)||'').trim();
const idDate=value=>localIsoDate(value);

function usePerformerCommand(session,initial){
  const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!session)return;
    let active=true;
    performerRequest(session,initial).then(response=>{if(active)setData(response.result);})
      .catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[session,initial.action,initial.target]);
  async function execute(payload){
    setBusy(true);setError('');
    try{
      await performerRequest(session,payload);
      setData((await performerRequest(session,initial)).result);
      return true;
    }catch(e){setError(e.message);return false;}finally{setBusy(false);}
  }
  return {data,error,busy,execute};
}

function ShowList({shows,renderActions,liveRows={}}){
  if(!shows.length)return <p>No performances scheduled for this period.</p>;
  return <ul>{shows.map(show=><li key={show.id} style={{marginBlock:12,listStyle:'none'}}>
    <strong>{getEventIcon(show.event_type,'🎫')} {show.title}</strong>
    <div>{show.start_time.slice(0,10)} · {formatTime(show.start_time.slice(11,16))} – {formatTime(show.end_time.slice(11,16))}</div>
    <Link href={'/venue/'+show.venue_id}>{show.venue_name}</Link>
    {show.description&&<p>{show.description}</p>}
    {show.price_cents!=null&&<div>{show.price_cents===0?'Free':money.format(show.price_cents/100)}</div>}
    {/^https:\/\//i.test(show.ticket_url||'')&&<a href={show.ticket_url} target="_blank" rel="noreferrer">Tickets</a>}
    <div>{performerLiveLabel(liveOccurrenceState(liveRows,show.series_id,show.originalDate))}</div>
    {renderActions?.(show)}
  </li>)}</ul>;
}

export function PublicPerformerProfile({member,session}){
  const [data,setData]=useState(null),[reported,setReported]=useState(false),[error,setError]=useState('');
  const liveRows=usePerformerLive(Boolean(data?.profile));
  useEffect(()=>{
    const controller=new AbortController();
    const today=idDate(new Date());
    fetch('/api/performers?'+new URLSearchParams({member,from:today,to:shiftScheduleDate(today,60)}),{signal:controller.signal})
      .then(response=>response.ok?response.json():null).then(result=>{if(!controller.signal.aborted)setData(result);}).catch(()=>{});
    return ()=>controller.abort();
  },[member]);
  if(!data?.profile)return null;
  const profile=data.profile;
  return <section className="venue-section" aria-label="Performer profile">
    {profile.cover_path&&<img src={coverUrl(profile.cover_path)} alt="" style={{width:'100%',maxHeight:220,objectFit:'cover',borderRadius:12}}/>}
    <h2>{profile.stage_name}</h2>
    <p>{[performerKinds[profile.kind],profile.genre,profile.followers+' followers'].filter(Boolean).join(' · ')}</p>
    {profile.biography&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{profile.biography}</p>}
    <div className="venue-social-row">{links.filter(name=>profile.links?.[name]).map(name=><a key={name} href={profile.links[name]} target="_blank" rel="noreferrer">{name}</a>)}</div>
    <h3>Upcoming performances</h3><ShowList shows={data.events} liveRows={liveRows}/>
    {session&&session.user.id!==member&&<details><summary>Report performer</summary>
      {reported?<p role="status">Report sent for review.</p>:<form className="auth-form" onSubmit={async event=>{
        event.preventDefault();const reason=text(formData(event),'note');
        try{await performerRequest(session,{action:'report',target:member,note:reason});setReported(true);}catch(e){setError(e.message);}
      }}><label>Reason<textarea name="note" required minLength={10} maxLength={500}/></label><button className="auth-submit">Send report</button></form>}
      {error&&<p role="alert">{error}</p>}
    </details>}
  </section>;
}

function VenuePicker({selected,setSelected}){
  const [search,setSearch]=useState(''),[options,setOptions]=useState([]),[error,setError]=useState('');
  async function find(){
    setError('');
    const term=search.trim().replace(/[%_]/g,'');
    if(term.length<2)return;
    const {data,error}=await supabase.from('venues').select('id,name,city,state').eq('is_hidden',false)
      .or('is_private.is.null,is_private.eq.false').ilike('name','%'+term+'%').order('name').limit(20);
    if(error)setError('Could not search the venue inventory.');
    setOptions(data||[]);
  }
  return <div>
    {selected&&<p>Selected venue: {selected.name}</p>}
    <label>Find an existing venue<input type="search" maxLength={100} value={search} onChange={event=>setSearch(event.target.value)}/></label>
    <button type="button" className="auth-link" onClick={find}>Search venues</button>
    {error&&<p role="alert">{error}</p>}
    {options.length>0&&<label>Matching venues<select value={options.some(v=>v.id===selected?.id)?selected.id:''} onChange={event=>setSelected(options.find(v=>v.id===event.target.value))}>
      <option value="">Select a venue</option>{options.map(v=><option key={v.id} value={v.id}>{v.name} · {v.city}, {v.state}</option>)}
    </select></label>}
  </div>;
}

function PerformanceForm({row,busy,execute,onDone}){
  const [venue,setVenue]=useState(row?{id:row.venue_id,name:row.venue_name}:null);
  const [repeat,setRepeat]=useState(!!row?.weekdays.length);
  return <form className="auth-form profile-edit-form" onSubmit={async event=>{
    event.preventDefault();if(!venue)return;
    const f=formData(event);
    const starts_on=text(f,'starts_on'),price=text(f,'price');
    if(await execute({action:'save',...(row?{target:row.id,revision:row.revision}:{}),venue_id:venue.id,title:text(f,'title'),
      kind:text(f,'kind'),description:text(f,'description'),starts_on,ends_on:repeat?text(f,'ends_on'):starts_on,
      weekdays:repeat?f.getAll('weekdays').map(Number):[],start_time:text(f,'start_time'),end_time:text(f,'end_time'),
      ticket_url:text(f,'ticket_url')||null,price_cents:price?Math.round(Number(price)*100):null}))onDone();
  }}>
    <h3>{row?'Edit performance':'New performance'}</h3>
    <VenuePicker selected={venue} setSelected={setVenue}/>
    <label>Title<input name="title" required minLength={2} maxLength={120} defaultValue={row?.title}/></label>
    <label>Performance type<select name="kind" defaultValue={row?.kind}>{Object.entries(performanceKinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <label>Description<textarea name="description" maxLength={1600} defaultValue={row?.description}/></label>
    <label>{repeat?'First date':'Performance date'}<input type="date" name="starts_on" required defaultValue={row?.starts_on}/></label>
    <label><input type="checkbox" checked={repeat} onChange={event=>setRepeat(event.target.checked)}/>Repeat weekly</label>
    {repeat&&<><label>Last date<input type="date" name="ends_on" required defaultValue={row?.ends_on}/></label>
      <fieldset><legend>Repeat on</legend>{weekdayLabels.map((day,index)=><label key={day}><input type="checkbox" name="weekdays" value={index} defaultChecked={row?.weekdays.includes(index)}/>{day}</label>)}</fieldset>
    </>}
    <label>Start (venue time)<input type="time" name="start_time" required defaultValue={row?.start_time?.slice(0,5)}/></label>
    <label>End (venue time)<input type="time" name="end_time" required defaultValue={row?.end_time?.slice(0,5)}/></label>
    <label>Ticket link<input type="url" name="ticket_url" defaultValue={row?.ticket_url}/></label>
    <label>Admission ($)<input type="number" name="price" min="0" max="10000" step="0.01" defaultValue={row?.price_cents==null?'':row.price_cents/100}/></label>
    <button className="auth-submit" disabled={busy||!venue}>Save performance</button>
    <button type="button" className="auth-link" onClick={onDone}>Close form</button>
  </form>;
}

function PerformerLiveControls({session,show,status}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function update(){
    setBusy(true);setError('');
    const occurrence={target:show.series_id,date:show.originalDate};
    try{
      if(status)await changePerformerLive(session,{action:'end',...occurrence});
      else{
        const {challenge}=await changePerformerLive(session,{action:'challenge',...occurrence});
        const sample=await getPerformerDeviceSample();
        await changePerformerLive(session,{action:'start',...occurrence,challenge,consent:true,...sample});
      }
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <div>
    {!status&&<p>Checking in shares your LIVE status publicly. Your device coordinates remain private.</p>}
    <button type="button" className="auth-link" disabled={busy} onClick={update}>{status?'End LIVE status':'Check in and go LIVE'}</button>
    {error&&<p role="alert">{error}</p>}
  </div>;
}

export function PerformerStudio({session}){
  const {data,error,busy,execute}=usePerformerCommand(session,{action:'mine'});
  const liveRows=usePerformerLive(data?.profile?.status==='approved');
  const [editing,setEditing]=useState(null),[photoError,setPhotoError]=useState(''),[occurrence,setOccurrence]=useState(null);
  const profile=data?.profile;
  const today=idDate(new Date());
  const series=data?.series||[];
  const schedule=series.filter(row=>row.status==='published');
  const upcoming=performerOccurrences(schedule,shiftScheduleDate(today,-1),shiftScheduleDate(today,30))
    .filter(show=>show.start_time.slice(0,10)>=today||liveOccurrenceState(liveRows,show.series_id,show.originalDate));
  const previous=performerOccurrences(schedule,shiftScheduleDate(today,-30),shiftScheduleDate(today,-1)).reverse();
  async function editOccurrence(show,payload){
    const row=schedule.find(item=>item.id===show.series_id);
    if(row && await execute({action:'occurrence',target:row.id,revision:row.revision,date:show.originalDate,...payload}))setOccurrence(null);
  }
  return <details className="venue-section"><summary><strong>Performer profile and calendar</strong>
    {series.some(row=>['removed','disputed','upheld'].includes(row.status))&&<span role="status"> · Venue removal notice</span>}
  </summary>
    {error&&<p role="alert">{error}</p>}{photoError&&<p role="alert">{photoError}</p>}
    {!data?<p>Loading performer account…</p>:<>
      {profile&&<p>Status: <strong>{profile.status}</strong>{profile.review_note?' · '+profile.review_note:''}</p>}
      {profile?.status!=='suspended'&&<form className="auth-form profile-edit-form" key={profile?.revision||0} onSubmit={event=>{
        event.preventDefault();const f=formData(event);
        execute({action:'submit',...(profile?{revision:profile.revision}:{}),stage_name:text(f,'stage_name'),kind:text(f,'kind'),
          genre:text(f,'genre'),biography:text(f,'biography'),links:Object.fromEntries(links.map(field=>[field,text(f,field)]).filter(([,value])=>value))});
      }}>
        <label>Stage name<input name="stage_name" required minLength={2} maxLength={80} defaultValue={profile?.stage_name}/></label>
        <label>Entertainment type<select name="kind" defaultValue={profile?.kind}>{Object.entries(performerKinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>Genre<input name="genre" maxLength={80} defaultValue={profile?.genre}/></label>
        <label>Performer biography<textarea name="biography" maxLength={1600} defaultValue={profile?.biography}/></label>
        {links.map(name=><label key={name}>{name}<input name={name} type="url" defaultValue={profile?.links?.[name]}/></label>)}
        <p>Your existing profile picture appears with your performer profile. Profile changes go back to moderation.</p>
        <button className="auth-submit" disabled={busy}>Submit for review</button>
      </form>}
      {profile&&profile.status!=='suspended'&&<label>Performer cover image<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={async event=>{
        const file=event.target.files?.[0];event.target.value='';if(!file)return;
        setPhotoError('');try{await execute({action:'cover',revision:profile.revision,image:await getImageContents(file)});}catch(e){setPhotoError(e.message);}
      }}/></label>}
      {profile?.cover_path&&profile.status!=='suspended'&&<button type="button" className="auth-link" disabled={busy} onClick={()=>execute({action:'cover',revision:profile.revision,image:null})}>Remove cover</button>}
      {profile?.status==='approved'&&<button type="button" className="auth-submit" onClick={()=>setEditing('new')}>Schedule a performance</button>}
      {editing&&profile?.status==='approved'&&<PerformanceForm key={editing.id||editing} row={editing==='new'?null:editing} busy={busy} execute={execute} onDone={()=>setEditing(null)}/>}
      {profile&&<>
        <h3>Upcoming dates</h3><ShowList shows={upcoming} liveRows={liveRows} renderActions={show=><div>
          {profile.status==='approved'&&show.start_time.slice(0,10)<=shiftScheduleDate(today,1)&&<PerformerLiveControls
            session={session} show={show} status={liveOccurrenceState(liveRows,show.series_id,show.originalDate)}/>}
          <button type="button" className="auth-link" onClick={()=>setOccurrence(show)}>Reschedule this date</button>{' '}
          <button type="button" className="auth-link" disabled={busy} onClick={()=>{if(confirm('Cancel this occurrence?'))editOccurrence(show,{mode:'cancel'});}}>Cancel this date</button>
        </div>}/>
        {occurrence&&<form className="auth-form profile-edit-form" key={occurrence.id} onSubmit={event=>{
          event.preventDefault();const form=formData(event);
          editOccurrence(occurrence,{mode:'reschedule',new_date:text(form,'date'),start_time:text(form,'start'),end_time:text(form,'end')});
        }}><h4>Reschedule {occurrence.title}</h4>
          <label>Date<input name="date" type="date" required defaultValue={occurrence.start_time.slice(0,10)}/></label>
          <label>Start<input name="start" type="time" required defaultValue={occurrence.start_time.slice(11,16)}/></label>
          <label>End<input name="end" type="time" required defaultValue={occurrence.end_time.slice(11,16)}/></label>
          <button className="auth-submit" disabled={busy}>Save this date</button>
        </form>}
        <details><summary>Previous dates (last 30 days)</summary><ShowList shows={previous}/></details>
      </>}
      {[['Manage scheduled series',series.filter(row=>row.ends_on>=today)],['Archived series',series.filter(row=>row.ends_on<today)]].map(([label,rows])=><section key={label}>
        <h3>{label}</h3>{rows.map(row=><article className="review-card" key={row.id}>
          <strong>{row.title} · {row.venue_name}</strong><p>{row.starts_on}{row.starts_on!==row.ends_on?' through '+row.ends_on:''} · {formatTime(row.start_time)} – {formatTime(row.end_time)}{row.weekdays.length?' · '+row.weekdays.map(day=>weekdayLabels[day]).join(', '):''}</p>
          <p>{row.status}{row.removal_note?' · Venue removed listing: '+row.removal_note:''}</p>
          {row.status==='published'&&row.ends_on>=today&&<><button type="button" className="auth-link" disabled={busy||profile.status!=='approved'} onClick={()=>setEditing(row)}>Edit or reschedule</button>{' '}
            <button type="button" className="auth-link" disabled={busy} onClick={()=>{if(confirm('Cancel this performance or recurring series?'))execute({action:'cancel',target:row.id,revision:row.revision});}}>Cancel</button></>}
          {row.status==='removed'&&<ReviewAction label="Request review" busy={busy} onSubmit={note=>execute({action:'dispute',target:row.id,revision:row.revision,note})}/>}
        </article>)}</section>)}
    </>}
  </details>;
}

function ReviewAction({label,onSubmit,busy}){
  return <form className="auth-form" onSubmit={event=>{event.preventDefault();onSubmit(text(formData(event),'note'));}}>
    <label>Reason<input name="note" required minLength={10} maxLength={500}/></label>
    <button className="auth-link" disabled={busy}>{label}</button>
  </form>;
}

export function PerformerModeration({session}){
  const {data,error,busy,execute}=usePerformerCommand(session,{action:'queue'});
  return <details className="venue-section"><summary><strong>Performer moderation</strong></summary>
    {error&&<p role="alert">{error}</p>}
    {data?.profiles.map(p=><article className="review-card" key={p.member}>
      <strong>{p.stage_name} · @{p.username} · {p.status}</strong><p>{performerKinds[p.kind]} · {p.genre}</p><p>{p.biography}</p>
      {links.filter(name=>p.links?.[name]).map(name=><p key={name}><a href={p.links[name]} target="_blank" rel="noreferrer">{name}</a></p>)}
      {p.cover_path&&<img src={coverUrl(p.cover_path)} width="150" alt="Cover submitted for review"/>}
      {p.avatar_path&&<img src={coverUrl(p.avatar_path)} width="64" alt="Account profile picture"/>}
      {p.member!==session.user.id&&<ReviewAction key={p.revision} label={p.status==='approved'?'Suspend performer':'Approve performer'} busy={busy}
        onSubmit={note=>execute({action:p.status==='approved'?'suspend':'approve',target:p.member,revision:p.revision,note})}/>}
    </article>)}
    {data?.disputes.map(p=><article className="review-card" key={p.id}><strong>{p.title}</strong><p>Removal: {p.removal_note}</p><p>Dispute: {p.dispute_note}</p>
      <ReviewAction label="Restore performance" busy={busy} onSubmit={note=>execute({action:'restore',target:p.id,revision:p.revision,note})}/>
      <ReviewAction label="Uphold venue removal" busy={busy} onSubmit={note=>execute({action:'uphold',target:p.id,revision:p.revision,note})}/>
    </article>)}
    {data?.reports.map(r=><article className="review-card" key={r.member+r.reporter}><p>Performer report: {r.reason}</p>
      <ReviewAction label="Mark reviewed" busy={busy} onSubmit={note=>execute({action:'dismiss_report',target:r.member,reporter:r.reporter,note})}/>
    </article>)}
  </details>;
}

export function VenuePerformerModeration({session,venue,liveRows,onRemove}){
  const [liveError,setLiveError]=useState(''),[liveBusy,setLiveBusy]=useState(false);
  async function updateLive(action,row,note){
    setLiveBusy(true);setLiveError('');
    try{await changePerformerLive(session,{action,target:row.performance,date:row.original_date,...(note?{note}:{})});}
    catch(e){setLiveError(e.message);}finally{setLiveBusy(false);}
  }
  const {data,error,busy,execute}=usePerformerCommand(session,{action:'venue_queue',target:venue});
  if(!data?.length)return null;
  return <details><summary>Manage performer listings</summary>{(error||liveError)&&<p role="alert">{error||liveError}</p>}
    {data.map(p=><article className="review-card" key={p.id}><p>{p.stage_name} · {p.title} · {p.starts_on}</p>
      {Object.values(liveRows).filter(row=>row.performance===p.id).map(row=><section key={row.original_date}>
        <p>{performerLiveLabel(row.state)}</p>
        {row.state==='reported'&&p.member!==session.user.id&&<button type="button" className="auth-link" disabled={liveBusy}
          onClick={()=>{if(confirm("Confirm that you independently verified the performer is at this venue?"))updateLive('confirm',row);}}>Confirm LIVE presence</button>}
        <ReviewAction label="End incorrect LIVE status" busy={liveBusy} onSubmit={note=>updateLive('terminate',row,note)}/>
      </section>)}
      <ReviewAction label="Remove incorrect listing" busy={busy} onSubmit={async note=>{
        if(await execute({action:'remove',target:p.id,revision:p.revision,note}))onRemove();
      }}/>
    </article>)}
  </details>;
}
