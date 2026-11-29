import {useEffect,useState} from 'react';
import Link from 'next/link';

export default function ProfileReportQueue({token}) {
  const [reports,setReports]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function request(method,body,signal) {
    const response=await fetch('/api/admin/profile-reports',{
      method,signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:body && JSON.stringify(body),
    });
    const result=await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load profile reports.');
    return result;
  }

  useEffect(()=>{
    const controller=new AbortController();
    request('GET',null,controller.signal).then(data=>setReports(data.reports)).catch(failure=>{
      if (!controller.signal.aborted) setError(failure.message);
    });
    return ()=>controller.abort();
  },[token]);

  async function review({target,reporter}) {
    setBusy(true);
    setError('');
    try {
      await request('PATCH',{target,reporter});
      setReports(previous=>previous.filter(row=>row.target!==target || row.reporter!==reporter));
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }

  return <section aria-label="Profile reports">
    {error && <p role="alert">{error}</p>}
    {reports?.length===0 && <p>No pending profile reports.</p>}
    {reports?.map(row=><div className="review-card" key={row.target+row.reporter}>
      <Link href={'/profile/'+encodeURIComponent(row.username)}>@{row.username}</Link>
      <p>{row.reason}</p>
      <button className="admin-save-btn" type="button" disabled={busy} onClick={()=>review(row)}>Mark reviewed</button>
    </div>)}
  </section>;
}
