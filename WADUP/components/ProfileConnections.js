import {useEffect,useState} from 'react';
import Link from 'next/link';
import {supabase} from '../lib/supabase';

export default function ProfileConnections({profile,session}) {
  const [state,setState] = useState(null);
  const [direction,setDirection] = useState(null);
  const [members,setMembers] = useState([]);
  const [reportOpen,setReportOpen] = useState(false);
  const [reason,setReason] = useState('');
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);

  async function refresh() {
    const {data,error}=await supabase.rpc('wadup_social_profile',{profile_id:profile.id});
    if (error) throw new Error('Could not load profile connections.');
    return data;
  }
  useEffect(()=>{
    let active=true;
    refresh().then(data=>{if(active)setState(data);}).catch(failure=>{if(active)setError(failure.message);});
    return ()=>{active=false;};
  },[profile.id,session?.user.id]);
  useEffect(()=>{
    setMembers([]);
    if (!direction) return;
    let active=true;
    supabase.rpc('wadup_profile_connections',{profile_id:profile.id,direction}).then(({data,error})=>{
      if (active) {
        if (error) setError('Could not load these profile connections.');
        else setMembers(data || []);
      }
    });
    return ()=>{active=false;};
  },[profile.id,direction,state]);

  async function change(action,message) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response=await fetch('/api/profile/connection',{
        method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({profileId:profile.id,action,message}),
      });
      const result=await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update the connection.');
      setState(await refresh());
      if (action==='report') {setReportOpen(false);setReason('');setNotice('Report submitted.');}
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }
  const canChange=Boolean(session && session.user.id!==profile.id && state);
  return <section aria-label="Profile connections">
    {state && <>
      <button type="button" className="auth-link" onClick={()=>setDirection(direction==='followers'?null:'followers')}>
        {state.followers} followers
      </button>{' '}
      <button type="button" className="auth-link" onClick={()=>setDirection(direction==='following'?null:'following')}>
        {state.following} following
      </button>
      {state.friends && <span> · WADUP friend</span>}
    </>}
    {direction && <ul>{members.map(member=><li key={member.id}>
      <Link href={'/profile/'+encodeURIComponent(member.username)}>{member.display_name || '@'+member.username}</Link>
    </li>)}</ul>}
    {canChange && <div>
      {state.can_follow && <button type="button" className="auth-link" disabled={busy}
        onClick={()=>change(state.i_follow?'unfollow':'follow')}>{state.i_follow?'Unfollow':'Follow'}</button>}
      {' '}<button type="button" className="auth-link" disabled={busy}
        onClick={()=>change(state.blocked_by_me?'unblock':'block')}>{state.blocked_by_me?'Unblock':'Block'}</button>
      {' '}<button type="button" className="auth-link" aria-expanded={reportOpen} onClick={()=>setReportOpen(open=>!open)}>Report profile</button>
      {reportOpen && <form className="auth-form" onSubmit={event=>{event.preventDefault();change('report',reason);}}>
        <label htmlFor="profile-report-reason">Reason for reporting</label>
        <textarea id="profile-report-reason" required maxLength={500} value={reason} onChange={event=>setReason(event.target.value)}/>
        <button className="auth-submit" disabled={busy}>Submit report</button>
      </form>}
    </div>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
