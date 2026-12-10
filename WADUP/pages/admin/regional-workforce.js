import {useCallback,useEffect,useState} from 'react';
import Head from 'next/head';
import Link from 'next/link';
import {useRouter} from 'next/router';
import AdminSidebar from '../../components/AdminSidebar';
import RegionalEvidencePanel from '../../components/RegionalEvidencePanel';
import RegionalVisibility from '../../components/RegionalVisibility';
import {getAdminRole,isSuperAdmin} from '../../lib/admin';
import {regionalRoles} from '../../lib/territory-proposal';
import {supabase} from '../../lib/supabase';

const roleName=Object.fromEntries(regionalRoles.map(role=>[role.key,role.name]));
const when=value=>value?new Date(value).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}):'—';

function TerritoryDiagram({territory}){
  const points=[{name:'Chattanooga',lat:35.0456,lng:-85.3097},{name:'Cleveland',lat:35.1595,lng:-84.8766}];
  return <figure>
    <svg viewBox="0 0 390 160" width="100%" style={{maxWidth:560}} role="img" aria-label="Provisional rectangular Chattanooga and Cleveland territory">
      <rect x="1" y="1" width="388" height="158" rx="4" fill="#f4f6ed" stroke="#77834a"/>
      {points.map(point=>{
        const x=19+352*(point.lng-territory.west)/(territory.east-territory.west);
        const y=16+128*(territory.north-point.lat)/(territory.north-territory.south);
        return <g key={point.name}><circle cx={x} cy={y} r="5" fill="#333"/><text x={x+10} y={y+4} fontSize="13">{point.name}</text></g>;
      })}
    </svg>
    <figcaption>{territory.south}° to {territory.north}° latitude and {territory.west}° to {territory.east}° longitude.</figcaption>
  </figure>;
}

export default function RegionalWorkforce(){
  const router=useRouter();
  const [role,setRole]=useState(null),[payload,setPayload]=useState(null);
  const [lease,setLease]=useState(null),[receipt,setReceipt]=useState('');
  const [filter,setFilter]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  useEffect(()=>{
    let active=true;
    async function load(){
      const {data:{session}}=await supabase.auth.getSession();
      const admin=session?await getAdminRole(supabase,session.user.id):null;
      if(!active)return;
      if(!isSuperAdmin(admin)){await router.replace('/admin');return;}
      setRole(admin);
    }
    load().catch(()=>{if(active)setError('Could not verify access.');});
    return()=>{active=false;};
  },[router]);

  const request=useCallback(async(action,data)=>{
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)throw Error('Sign in to continue.');
    const response=await fetch('/api/admin/regional-workforce',{
      method:action?'POST':'GET',
      headers:{Authorization:'Bearer '+session.access_token,...(action?{'Content-Type':'application/json'}:{})},
      ...(action?{body:JSON.stringify({action,data})}:{}),
    });
    if(response.status===404)throw Error('The Command Center is unavailable in this environment.');
    const body=await response.json();
    if(!response.ok)throw Error(body.error||'Command failed.');
    return body;
  },[]);
  useEffect(()=>{
    if(!role)return;
    let active=true;
    request().then(result=>{if(active)setPayload(result);}).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[request,role]);
  async function run(action,data){
    setBusy(true);setError('');setMessage('');
    try{
      const result=await request(action,data);
      setPayload(result);
      if(action==='claim_supervised'){
        setLease(result.claimed);
        setMessage(result.claimed?'Supervised lease acquired.':'No eligible job available to lease.');
      }else if(action==='finish_supervised'){
        setLease(null);setReceipt('');setMessage('Supervised result recorded.');
      }else setMessage(action.startsWith('plan_')?result.createdJobs+' supervised jobs queued.':'Command saved.');
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }

  if(!role)return <p className="venue-page-status" role="status">{error||'Checking access…'}</p>;
  const territory=payload?.territory;
  return <>
    <Head><title>Agent Command Center — WadUp</title><meta name="robots" content="noindex, nofollow"/></Head>
    <div className="admin-shell"><AdminSidebar adminRole={role}/><main className="admin-main">
      <h1 className="admin-page-title">Agent Command Center</h1>
      {error&&<p role="alert">{error}</p>}
      {message&&<p role="status">{message}</p>}
      <p><Link href="/admin/website-training">Website Agent Training</Link> · <Link href="/admin/venue-research">Venue Research</Link> · <Link href="/admin/venue-completeness">Venue Completeness</Link> · <Link href="/admin/sync">Google API Usage and Budget</Link></p>
      {territory&&<>
        <p>Supervised planning only. Unattended execution is off. Regional paid API budget is $0.</p>
        <h2>{territory.name}</h2>
        <TerritoryDiagram territory={territory}/>
        <p>{payload.inventoryCoverage} visible DEV venues inside the territory · {payload.approvedLessons} approved research lessons.</p>
        <button type="button" disabled={busy} onClick={()=>run('territory_pause',{paused:!territory.paused})}>{territory.paused?'Resume territory planning':'Pause territory planning'}</button>{' '}
        <button type="button" disabled={busy||territory.paused} onClick={()=>run('plan_due',{})}>Queue overdue scheduled work</button>
        <h2>Agent assignments</h2>
        <ul>
          {payload.agentAssignments.map(agent=><li key={agent.role}>
            <strong>{roleName[agent.role]}</strong> · {agent.paused?'Paused':'Ready to plan'}{agent.interval_days===7?' · Weekly':agent.interval_days===1?' · Daily':''}
            <p>Last success {when(agent.last_success_at)} · Next due {when(agent.next_due_at)}</p>
            <button type="button" disabled={busy} onClick={()=>run('agent_pause',{role:agent.role,paused:!agent.paused})}>{agent.paused?'Resume planning':'Pause planning'}</button>{' '}
            <button type="button" disabled={busy||territory.paused||agent.paused} onClick={()=>run('plan_agent',{role:agent.role})}>Queue supervised run</button>
          </li>)}
        </ul>
        <h2>Supervised queue</h2>
        <p>{payload.jobCounts.pending??0} pending · {payload.jobCounts.running??0} leased · {payload.jobCounts.completed??0} completed · {payload.jobCounts.failed??0} failed</p>
        <button type="button" disabled={busy||territory.paused||!!lease} onClick={()=>run('claim_supervised',{})}>Lease next supervised job</button>
        {lease&&<section>
          <p>{roleName[lease.role]} · Lease expires {when(lease.lease_until)}</p>
          <label>Supervised outcome<br/><textarea rows={4} maxLength={1200} value={receipt} onChange={e=>setReceipt(e.target.value)}/></label><br/>
          <button type="button" disabled={busy||!receipt.trim()} onClick={()=>run('finish_supervised',{job:lease.id,lease:lease.lease,ok:true,result:{note:receipt.trim()}})}>Record completion</button>{' '}
          <button type="button" disabled={busy||!receipt.trim()} onClick={()=>run('finish_supervised',{job:lease.id,lease:lease.lease,ok:false,result:{note:receipt.trim()}})}>Record failure</button>
        </section>}
        {payload.jobs.length>0&&<ul>{payload.jobs.map(job=><li key={job.id}>{roleName[job.role]} · {job.scheduled_for} · {job.state}</li>)}</ul>}
        <RegionalEvidencePanel request={request}/>
        <h2>Chain Management</h2>
        <label>Search chains <input type="search" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
        <p>Chain decisions apply only to venues explicitly assigned to that chain, and a venue decision takes precedence.</p>
        <ul>{payload.chains.filter(chain=>chain.name.toLowerCase().includes(filter.trim().toLowerCase())).map(chain=><li key={chain.id}>
          <strong>{chain.name}</strong> · {chain.status} · {chain.worldwide_locations??'Unknown worldwide count'}
          <p><label>Decision for {chain.name}{' '}
            <select value={chain.decision??'default'} disabled={busy}
              onChange={event=>run('chain_decide',{chain:chain.id,decision:event.target.value})}>
              <option value="default">Apply default policy</option><option value="exclude">Exclude</option><option value="allow">Allow</option>
            </select>
          </label></p>
        </li>)}</ul>
        <RegionalVisibility request={request} chains={payload.chains}/>
      </>}
    </main></div>
  </>;
}
