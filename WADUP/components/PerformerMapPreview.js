import {useEffect,useState} from 'react';
import Link from 'next/link';
import {supabase} from '../lib/supabase';
import {formatTime} from '../lib/data';
import {getEventIcon} from '../lib/event-icons';
import {liveOccurrenceState,performerLiveLabel} from '../lib/performer-live';
import {performanceKinds} from '../lib/performers';

export function performerAvatar(path) {
  if(typeof path!=='string'||!/^\w[\w-]*\/[0-9a-f-]{36}\.webp$/.test(path))return null;
  return supabase.storage.from('profile-avatars').getPublicUrl(path).data.publicUrl;
}

function PerformerPreviewRow({show,venue,session,onSignIn,state}) {
  const [connection,setConnection]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    if(!session)return;
    let active=true;
    supabase.rpc('wadup_social_profile',{profile_id:show.member}).then(({data})=>{if(active)setConnection(data);});
    return ()=>{active=false;};
  },[show.member,session]);
  async function follow(){
    if(!session){onSignIn();return;}
    if(!connection?.can_follow)return;
    setBusy(true);setError('');
    try{
      const response=await fetch('/api/profile/connection',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({profileId:show.member,action:connection.i_follow?'unfollow':'follow'})});
      if(!response.ok)throw Error('Could not update following.');
      setConnection(state=>({...state,i_follow:!state.i_follow}));
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const avatar=performerAvatar(show.avatar_path);
  return <article className="wu-performer-preview-row">
    {avatar&&<img width="42" height="42" alt="" src={avatar}/>}
    <div><strong>{show.performer}</strong><p>{getEventIcon(show.event_type,'🎫')} {performanceKinds[show.event_type]||'Performance'}</p>
      <p>{show.title} · {venue}</p><p>{show.start_time.slice(0,10)} · {formatTime(show.start_time.slice(11,16))} – {formatTime(show.end_time?.slice(11,16))}</p>
      <p>{performerLiveLabel(state)}</p>
      {(!session||connection?.can_follow)&&<button type="button" className="auth-link" disabled={busy} onClick={follow}>{connection?.i_follow?'Unfollow':'Follow'}</button>}{' '}
      <Link href={'/profile/'+encodeURIComponent(show.username)}>Full performer profile</Link>
      {error&&<p role="alert">{error}</p>}
    </div>
  </article>;
}

export default function PerformerMapPreview({shows,venue,session,onClose,onSignIn,liveRows}) {
  useEffect(()=>{
    const escape=event=>{if(event.key==='Escape')onClose();};
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[onClose]);
  return <div className="wu-performer-preview-backdrop" onClick={onClose}>
    <section className="wu-performer-preview" role="dialog" aria-modal="true" aria-label="Performance preview" onClick={event=>event.stopPropagation()}>
      <button type="button" className="right-sidebar-close" autoFocus onClick={onClose} aria-label="Close performance preview">✕</button>
      {shows.map(show=><PerformerPreviewRow key={show.id} show={show} venue={venue} session={session} onSignIn={onSignIn}
        state={liveOccurrenceState(liveRows,show.series_id,show.originalDate)}/>)}
    </section>
  </div>;
}
