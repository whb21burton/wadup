import {PerformerModeration} from '../../components/PerformerProfiles';
import {performersEnabled} from '../../lib/performers';
import {HotDealModeration} from '../../components/business/HotDeals';
import {hotDealCommand,hotDealsEnabled} from '../../lib/hot-deals';
import {useEffect,useState} from 'react';
import Head from 'next/head';
import Link from 'next/link';
import AdminSidebar from '../../components/AdminSidebar';
import {businessDevelopmentEnabled,businessRequest,claimMethods,claimRelationships,claimStatuses} from '../../lib/business-development';
import {getAdminRole,isSuperAdmin} from '../../lib/admin';
import {supabase} from '../../lib/supabase';

export function getServerSideProps() {
  return businessDevelopmentEnabled ? {props:{}} : {notFound:true};
}

function VenueResearchProgress({session}) {
  const [checks,setChecks]=useState(null);
  const [error,setError]=useState('');
  async function load(){
    setError('');
    try {setChecks(await hotDealCommand(session,{action:'research_progress'}));}
    catch(failure){setError(failure.message);}
  }
  return <section className="venue-section">
    <h2>Venue research progress</h2>
    <button type="button" onClick={load}>{checks?'Refresh research progress':'Load research progress'}</button>
    {error&&<p role="alert">{error}</p>}
    {checks&&<p>{checks.length} venues checked</p>}
    {checks?.map(check=><details key={check.venue_id}>
      <summary>{check.venue_name} · recheck {check.recheck_on}</summary>
      <p>{check.coverage_level==='comprehensive'?'Comprehensive research':'Preliminary research'}{check.evidence_flags?.map(flag=>' · '+({conflicting:'Conflicting information',restricted:'Restricted sources',verified:'Verified information'}[flag]||flag)).join('')}</p>
      <p>Checked {check.checked_on} · {check.calendar_count} calendar entries · {check.hot_deal_count} Hot Deal leads</p>
      {Object.keys(check.coverage??{}).length>0&&<ul>{Object.entries(check.coverage).map(([channel,outcome])=><li key={channel}>{channel.replaceAll('_',' ')} · {outcome.replaceAll('_',' ')}</li>)}</ul>}
      {check.private_leads?.map(lead=><p key={lead.lead_key}><strong>{lead.title}</strong> · {lead.evidence}</p>)}
      <p>{check.findings}</p>
      <ul>{check.sources.map(source=><li key={source.url}>
        <a href={source.url} target="_blank" rel="noreferrer">{source.url}</a> · {source.outcome}
      </li>)}</ul>
    </details>)}
  </section>;
}

const decisions={pending:['approve','reject'],verified:['suspend','revoke'],suspended:['revoke']};

export default function BusinessClaims() {
  const [account,setAccount]=useState(undefined);
  const [status,setStatus]=useState('pending');
  const [claims,setClaims]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);

  useEffect(()=>{
    let active=true;
    let version=0;
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      const current=++version;
      if (!session) {setAccount(null);return;}
      setAccount(undefined);
      // Resolve roles after the Auth callback releases its session lock.
      setTimeout(async ()=>{
        const role=await getAdminRole(supabase,session.user.id);
        if (active && current===version) setAccount(isSuperAdmin(role)?{session,role}:null);
      },0);
    });
    return ()=>{active=false;subscription.unsubscribe();};
  },[]);

  useEffect(()=>{
    if (!account) return;
    let active=true;
    setClaims(null);
    setError('');
    businessRequest(account.session,{action:'queue',status}).then(result=>{if(active)setClaims(result);})
      .catch(failure=>{if(active)setError(failure.message);});
    return ()=>{active=false;};
  },[account,status]);

  async function act(event,claim) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form=new FormData(event.currentTarget,event.nativeEvent.submitter);
    try {
      await businessRequest(account.session,{action:form.get('action'),target:claim.id,note:form.get('note')});
      setClaims(await businessRequest(account.session,{action:'queue',status}));
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }

  async function loadMore() {
    setBusy(true);
    setError('');
    try {
      const last=claims.at(-1);
      const next=await businessRequest(account.session,{action:'queue',status,before:last.created_at,before_id:last.id});
      setClaims([...claims,...next]);
    } catch (failure) {setError(failure.message);}
    finally {setBusy(false);}
  }

  return <>
    <Head><title>Business Claims — WADUP Admin</title><meta name="robots" content="noindex,nofollow"/></Head>
    {account===undefined ? <p role="status">Checking admin access…</p> : !account
      ? <main className="browse-page"><h1>Business Claims</h1><p>Super-admin access required.</p><Link href="/">Back to WADUP</Link></main>
      : <div className="admin-shell">
        <AdminSidebar adminRole={account.role}/>
        <main className="admin-main">
          <h1 className="admin-page-title">Business Claims</h1>
          {performersEnabled&&<PerformerModeration session={account.session}/>}
          {hotDealsEnabled&&<><HotDealModeration session={account.session}/><VenueResearchProgress session={account.session}/></>}
          <label>Claim status <select value={status} disabled={busy} onChange={event=>setStatus(event.target.value)}>
            {Object.entries(claimStatuses).map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select></label>
          {error && <p role="alert">{error}</p>}
          {!claims && !error && <p role="status">Loading claims…</p>}
          {claims?.length===0 && <p>No claims with this status.</p>}
          {claims?.map(claim=><article className="venue-section" key={claim.id}>
            <h2><Link href={`/venue/${claim.venue_id}`}>{claim.venue_name}</Link></h2>
            <p><Link href={`/business/listing?venue=${claim.venue_id}`}>Review listing changes and reports</Link></p>
            <dl>
              <dt>Applicant</dt><dd>{claim.applicant_name} · {claimRelationships[claim.relationship]}</dd>
              <dt>Business contact</dt><dd>{claim.contact_email}{claim.contact_phone && ` · ${claim.contact_phone}`}</dd>
              <dt>Verification</dt><dd>{claimMethods[claim.verification_method]} · {claim.email_account_confirmed?'Email matches a confirmed WADUP login':'Business email still needs independent confirmation'}</dd>
              <dt>Evidence</dt><dd style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{claim.evidence}</dd>
              {claim.review_note && <><dt>Last decision note</dt><dd>{claim.review_note}</dd></>}
            </dl>
            {decisions[claim.status] && <form className="auth-form profile-edit-form" onSubmit={event=>act(event,claim)}>
              <label>Decision and reason<textarea name="note" required minLength={5} maxLength={1000}/></label>
              <div>{decisions[claim.status].map(action=><button key={action} name="action" value={action}
                className="auth-submit" disabled={busy}>{action[0].toUpperCase()+action.slice(1)} claim</button>)}</div>
            </form>}
          </article>)}
          {claims?.length>0 && claims.length%50===0 &&
            <button className="auth-link" disabled={busy} onClick={loadMore}>Load more claims</button>}
        </main>
      </div>}
  </>;
}
