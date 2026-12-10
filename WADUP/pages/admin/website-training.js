import {useCallback,useEffect,useState} from 'react';
import Head from 'next/head';
import {useRouter} from 'next/router';
import AdminSidebar from '../../components/AdminSidebar';
import {getAdminRole,isSuperAdmin} from '../../lib/admin';
import {supabase} from '../../lib/supabase';

export default function WebsiteAgentTraining(){
  const router=useRouter();
  const [role,setRole]=useState(null),[payload,setPayload]=useState(null),[key,setKey]=useState('blue-moose');
  const [kind,setKind]=useState('missed'),[note,setNote]=useState(''),[strategy,setStrategy]=useState('exact_branch');
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);

  useEffect(()=>{
    let active=true;
    async function authorize(){
      const {data:{session}}=await supabase.auth.getSession();
      const role=session?await getAdminRole(supabase,session.user.id):null;
      if(!active)return;
      if(!isSuperAdmin(role)){await router.replace('/');return;}
      setRole(role);
    }
    authorize().catch(()=>{if(active)setError('Could not verify access.');});
    return()=>{active=false;};
  },[router]);

  const request=useCallback(async(venue,form)=>{
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)throw Error('Sign in to continue.');
    const response=await fetch('/api/admin/website-training?venue='+encodeURIComponent(venue),{
      method:form?'POST':'GET',
      headers:{Authorization:'Bearer '+session.access_token,...(form?{'Content-Type':'application/json'}:{})},
      ...(form?{body:JSON.stringify({venue,...form})}:{}),
    });
    if(response.status===403){await router.replace('/');throw Error('Super admin access required.');}
    if(response.status===404)throw Error('Training is unavailable in this environment.');
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Training request failed.');
    return result;
  },[router]);

  useEffect(()=>{
    if(!role)return;
    let active=true;
    setError('');
    request(key).then(result=>{if(active)setPayload(result);}).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[key,request,role]);

  async function submit(event){
    event.preventDefault();
    setError('');setNotice('');setBusy(true);
    try{
      const result=await request(key,{kind,note,strategy});
      setPayload(result);
      setNote('');
      setNotice(kind==='lesson'?'Lesson approved and saved to shared training memory.':'Training feedback saved.');
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }

  function exportLessons(){
    const lessons=payload.feedback.filter(item=>item.kind==='lesson').map(({strategy,note})=>({strategy,note}));
    const url=URL.createObjectURL(new Blob([JSON.stringify(lessons,null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='wadup-approved-research-lessons.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  if(!role)return <p className="venue-page-status" role="status">{error||'Checking access…'}</p>;
  const venue=payload?.venue.key===key?payload.venue:null;
  const run=venue?.run;
  return <>
    <Head><title>Website Agent Training — WadUp</title><meta name="robots" content="noindex, nofollow"/></Head>
    <div className="admin-shell"><AdminSidebar adminRole={role}/><main className="admin-main">
      <h1 className="admin-page-title">Website Agent Training</h1>
      {error&&<p role="alert">{error}</p>}
      {notice&&<p role="status">{notice}</p>}
      {payload&&<label>Training venue <select value={key} disabled={busy} onChange={event=>{setNote('');setNotice('');setKey(event.target.value);}}>
        {payload.venues.map(item=><option key={item.key} value={item.key}>{item.name}</option>)}
      </select></label>}
      {venue?.website&&<p><a href={venue.website} target="_blank" rel="noreferrer">Official website for {venue.name}</a></p>}
      {run&&<>
        <p>{run.mode} · {run.checkedOn} · {run.pages} pages{run.toolCalls==null?'':(' · '+run.toolCalls+' browsing tool calls')}{run.elapsedMs==null?' · timing not measured':(' · '+(run.elapsedMs/1000).toFixed(1)+' s browsing time')}</p>
        <h2>Navigation path</h2>
        <ol>{run.path.map(page=><li key={page.url}><a href={page.url} target="_blank" rel="noreferrer">{page.label}</a> — {page.reason}</li>)}</ol>
        <h2>Findings and expected answers</h2>
        {run.checks.map(check=><details key={check.label} open={check.status!=='matched'}>
          <summary>{check.label} · {check.status==='matched'?'Matched':'Needs review'}</summary>
          <p><strong>Found</strong> {check.found}</p>
          <p><strong>Expected</strong> {check.expected}</p>
          <p><strong>Evidence</strong> <a href={check.url??run.path.at(-1).url} target="_blank" rel="noreferrer">{check.section}</a></p>
          {check.handoff&&<p><strong>Specialist handoff</strong> {check.handoff}</p>}
        </details>)}
        <p>{run.review} {run.repeatedMentions} repeat schedule mentions suppressed.</p>
        <h2>Proposed reusable lesson</h2>
        <p>{run.lesson}</p>
        {run.strategy&&<button type="button" disabled={busy} onClick={()=>{setKind('lesson');setStrategy(run.strategy);setNote(run.lesson);}}>Review this lesson</button>}
      </>}
      {venue&&!run&&<p>Awaiting a supervised training run.</p>}
      {venue&&<section>
        <h2>Training feedback</h2>
        <form onSubmit={submit}>
          <p><label>Feedback type <select value={kind} onChange={e=>setKind(e.target.value)}>
            <option value="missed">Identify missed information</option>
            <option value="correction">Correct a finding</option>
            <option value="lesson">Approve a reusable lesson</option>
          </select></label></p>
          {kind==='lesson'&&<p><label>Reusable strategy <select value={strategy} onChange={e=>setStrategy(e.target.value)}>
            {Object.entries(payload.strategies).map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select></label></p>}
          <p><label>Notes<br/><textarea rows={4} required minLength={8} maxLength={1600} value={note} onChange={e=>setNote(e.target.value)}/></label></p>
          <button type="submit" disabled={busy}>{kind==='lesson'?'Approve lesson':'Save feedback'}</button>
        </form>
        <h2>Corrections and shared lessons</h2>
        {payload.feedback.length===0&&<p>No feedback recorded yet.</p>}
        {payload.feedback.length>0&&<ul>{payload.feedback.map(item=><li key={item.id}><strong>{item.kind==='lesson'?'Approved lesson':item.kind==='missed'?'Missed information':'Correction'}</strong> · {item.created_at.slice(0,10)} · {item.note}</li>)}</ul>}
        {payload.feedback.some(item=>item.kind==='lesson')&&<button type="button" onClick={exportLessons}>Export approved lessons for supervised runs</button>}
      </section>}
    </main></div>
  </>;
}
