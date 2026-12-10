import {useCallback,useEffect,useState} from 'react';
import {useRouter} from 'next/router';
import Head from 'next/head';
import AdminSidebar from '../../components/AdminSidebar';
import VenueResearchWorkerControls from '../../components/VenueResearchWorkerControls';
import {getAdminRole,isSuperAdmin} from '../../lib/admin';
import {supabase} from '../../lib/supabase';
import {viewportInventoryEnabled} from '../../lib/viewport-inventory';

const states=['pending','running','completed','failed','held'];
const kinds={identity:'Identity and contact',hours:'Business hours',menu:'Menu',cover:'Cover photo',gallery:'Gallery photos',
  activity:'Recurring activities',special:'Happy hours and specials',event:'Upcoming events',hot_deal:'Potential Hot Deals',freshness:'Freshness'};
const pageSize=60;

export default function VenueResearch(){
  const router=useRouter();
  const [role,setRole]=useState(null),[session,setSession]=useState(null);
  const [payload,setPayload]=useState(null),[status,setStatus]=useState('pending'),[page,setPage]=useState(0);
  const [limit,setLimit]=useState(12),[size,setSize]=useState(3),[kind,setKind]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');

  useEffect(()=>{
    let active=true;
    async function boot(){
      if(!viewportInventoryEnabled)return router.replace('/');
      const {data:{session:current}}=await supabase.auth.getSession();
      if(!current)return router.replace('/');
      const admin=await getAdminRole(supabase,current.user.id);
      if(!isSuperAdmin(admin))return router.replace('/');
      if(active){setRole(admin);setSession(current);}
    }
    boot().catch(()=>{if(active)setError('Could not verify access.');});
    return()=>{active=false;};
  },[router]);

  const request=useCallback(async(action,data)=>{
    const query=new URLSearchParams({offset:String(page*pageSize)});
    if(status)query.set('status',status);
    const {data:{session:current}}=await supabase.auth.getSession();
    if(!current){await router.replace('/');throw Error('Sign in to continue');}
    const response=await fetch('/api/admin/venue-research'+(action?'':'?'+query),{
      method:action?'POST':'GET',
      headers:{Authorization:'Bearer '+current.access_token,...(action?{'Content-Type':'application/json'}:{})},
      ...(action?{body:JSON.stringify({action,data})}:{}),
    });
    if(response.status===403){await router.replace('/');throw Error('Super admin access required');}
    const answer=await response.json();
    if(!response.ok)throw Error(answer.error||'Research request failed');
    return answer;
  },[status,page,router]);

  useEffect(()=>{
    if(!session)return;
    let active=true;
    request().then(data=>{if(active){setPayload(data);setLimit(data.controls.daily_limit);}}).catch(error=>{if(active)setError(error.message);});
    return()=>{active=false;};
  },[session,request]);

  async function run(action,data){
    setBusy(true);setError('');setNotice('');
    try{
      const result=await request(action,data);
      if(action==='claim'){
        if(result.jobs.length){
          const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
          const link=document.createElement('a');link.href=url;link.download='wadup-research-packet.json';link.click();
          setTimeout(()=>URL.revokeObjectURL(url),1000);
        }
        setNotice(result.jobs.length?result.jobs.length+' tasks leased for 90 minutes.':'No eligible tasks available within today’s limit.');
      }else if(action==='finish')setNotice(result.updated+' research results recorded privately.');
      else setNotice('Research queue updated.');
      const updated=await request();
      setPayload(updated);setLimit(updated.controls.daily_limit);
    }catch(error){setError(error.message);}
    finally{setBusy(false);}
  }

  async function importReceipt(event){
    const file=event.target.files?.[0];event.target.value='';
    if(!file)return;
    if(file.size>210000){setError('The receipt is too large.');return;}
    try{await run('finish',JSON.parse(await file.text()));}
    catch{setError('Choose a JSON receipt from the manual worker.');}
  }

  if(!role&&!error)return <div className="venue-page-status admin-loading" role="status">Checking access…</div>;
  const count=status?payload?.counts[status]??0:states.reduce((total,key)=>total+(payload?.counts[key]??0),0);
  return <>
    <Head><title>Venue Research — WadUp</title><meta name="robots" content="noindex, nofollow"/></Head>
    <div className="admin-shell"><AdminSidebar adminRole={role}/><main className="admin-main">
      <h1 className="admin-page-title">Venue Research</h1>
      {error&&<p role="alert">{error}</p>}
      {notice&&<p role="status">{notice}</p>}
      {session&&<VenueResearchWorkerControls request={request}/>}
      {payload&&<>
        <p>Manual queue {payload.controls.paused?'paused':'ready'} · {payload.controls.today_used} of {payload.controls.daily_limit} tasks leased today (Eastern time)</p>
        <div className="research-controls">
          <button disabled={busy} type="button" onClick={()=>run(payload.controls.paused?'resume':'pause')}>{payload.controls.paused?'Resume queue':'Pause queue'}</button>
          <button disabled={busy} type="button" onClick={()=>run('refresh')}>Refresh missing work</button>
          <label>Daily task limit <input type="number" min="1" max="30" value={limit} onChange={event=>setLimit(event.target.value)}/></label>
          <button disabled={busy} type="button" onClick={()=>run('limit',{daily_limit:Number(limit)})}>Save limit</button>
        </div>
        <div className="research-controls">
          <label>Tasks per packet <input type="number" min="1" max="10" value={size} onChange={event=>setSize(event.target.value)}/></label>
          <label>Task type <select value={kind} onChange={event=>setKind(event.target.value)}><option value="">Any priority</option>{Object.entries(kinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          <button disabled={busy||payload.controls.paused} type="button" onClick={()=>run('claim',{size:Number(size),kind:kind||null})}>Download manual packet</button>
          <label>Import private research receipt <input type="file" accept=".json,application/json" disabled={busy} onChange={importReceipt}/></label>
        </div>
        <div className="research-controls">
          <label>Status <select value={status} onChange={event=>{setStatus(event.target.value);setPage(0);}}><option value="">All tasks</option>{states.map(key=><option key={key} value={key}>{key} ({payload.counts[key]??0})</option>)}</select></label>
        </div>
        {payload.jobs.length===0&&<p>No tasks in this view.</p>}
        {payload.jobs.map(job=><details className="research-task" key={job.id}>
          <summary>{job.name} · {kinds[job.kind]} · {job.status}</summary>
          <p>{job.city} · Priority {job.priority} · {job.attempts} attempts</p>
          <p>{job.status==='running'?'Lease expires':'Due'} {new Date(job.leased_until||job.due_at).toLocaleString()}</p>
          {job.status==='running'&&Date.parse(job.leased_until)<=Date.now()&&<p>Lease expired. The next manual action clears it.</p>}
          {job.note&&<p>{job.note}</p>}
          {job.evidence?.map((item,index)=><div key={index}><a href={item.url} target="_blank" rel="noreferrer">{item.url}</a><p>{item.license} · {item.checkedAt}</p>{item.facts?.length>0&&<pre>{JSON.stringify(item.facts,null,2)}</pre>}</div>)}
          {['held','failed'].includes(job.status)&&<button disabled={busy} type="button" onClick={()=>run('retry',{id:job.id})}>Retry task</button>}
        </details>)}
        <div className="research-controls">
          <button disabled={busy||page===0} type="button" onClick={()=>setPage(n=>n-1)}>Previous</button>
          <span>Page {page+1} · {count} tasks</span>
          <button disabled={busy||(page+1)*pageSize>=count} type="button" onClick={()=>setPage(n=>n+1)}>Next</button>
        </div>
      </>}
    </main></div>
    <style jsx>{`
      .research-controls{display:flex;flex-wrap:wrap;align-items:end;gap:12px;margin:16px 0}
      label{display:flex;flex-direction:column;gap:4px}
      .research-task{padding:10px 0;border-bottom:1px solid #8884;overflow-wrap:anywhere}
      summary{cursor:pointer} pre{white-space:pre-wrap} input[type=number]{width:8rem}
    `}</style>
  </>;
}
