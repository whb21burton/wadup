
import {useEffect,useMemo,useState} from 'react';
import {useRouter} from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import ProfileSummary from '../../components/AdminProfileSummary';
import AdminSidebar from '../../components/AdminSidebar';
import {getAdminRole,isSuperAdmin} from '../../lib/admin';
import {viewportInventoryEnabled} from '../../lib/viewport-inventory';
import {supabase} from '../../lib/supabase';

import {labels,states,matchAudit} from '../../lib/admin-profile';

function Audit({audit}){
  return <details>
    <summary>{audit.score}% · Review profile</summary>
    <dl>{Object.entries(audit.fields).map(([key,item])=><div key={key}>
      <dt><strong>{labels[key]}</strong> · {item.status}{item.checked?' · '+item.checked:''}</dt>
      {item.lines.map((line,index)=><dd key={index}>{line}</dd>)}
    </div>)}</dl>
    <style jsx>{`summary{cursor:pointer;font-weight:bold}dl{width:min(465px,67vw);overflow-wrap:anywhere;white-space:normal}dt{margin-top:10px}dd{margin:4px 0 4px 12px}`}</style>
  </details>;
}

const fields=[
  ['has_cover','Cover pictures'],['gallery_count','Gallery pictures'],['has_description','Descriptions'],
  ['has_address','Addresses'],['has_website','Websites'],['has_phone','Phone numbers'],['has_hours','Business hours'],
  ['menu_count','Menus'],['recurring_count','Recurring schedules'],['has_upcoming','Upcoming events'],
];
const researchOptions=[
  ['untracked','Untracked'],['preliminary','Preliminary'],['comprehensive','Comprehensive'],
  ['verified','Verified evidence'],['conflicting','Conflicting evidence'],['restricted','Restricted sources'],
  ['due','Recheck due'],
  ['completed','Research completed'],['validated','Validated findings'],
  ['published','Published findings'],['held','Conflicting or held'],
];
const categoryLabels={restaurant:'Restaurants',nightlife:'Bars & Nightlife',activities:'Activities','must-see':'Must-See',events:'Events'};
const categoriesFor=row=>row.categories?.length?Array.from(new Set([row.category,...row.categories].filter(Boolean))):[row.category].filter(Boolean);
const cityKey=row=>[row.city,row.state].filter(Boolean).join(', ')||'Unknown city';
const pageSize=40;

function matchesResearch(row,status,today){
  const check=row.research;
  if(!status)return true;
  if(status==='untracked')return !check;
  if(!check)return false;
  if(status==='due')return Boolean(check.recheck_on&&check.recheck_on<=today);
  if(status==='completed')return check.coverage_level==='comprehensive';
  if(status==='validated')return check.validated_count>0;
  if(status==='published')return check.published_count>0;
  if(status==='held')return check.held_count>0||check.disposition==='held'||check.evidence_flags?.includes('conflicting');
  return check.coverage_level===status || check.evidence_flags?.includes(status);
}

export default function VenueCompleteness(){
  const router=useRouter();
  const [role,setRole]=useState(null);
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const [city,setCity]=useState('');
  const [category,setCategory]=useState('');
  const [missing,setMissing]=useState('');
  const [research,setResearch]=useState('');
  const [q,setQ]=useState('');
  const [county,setCounty]=useState('');
  const [band,setBand]=useState('');
  const [status,setStatus]=useState('');
  const [page,setPage]=useState(0);

  useEffect(()=>{
    const control=new AbortController();
    async function load(){
      if(!viewportInventoryEnabled){await router.replace('/');return;}
      const {data:{session}}=await supabase.auth.getSession();
      if(!session){await router.replace('/');return;}
      const admin=await getAdminRole(supabase,session.user.id);
      if(!isSuperAdmin(admin)){await router.replace('/');return;}
      if(control.signal.aborted)return;
      setRole(admin);
      const response=await fetch('/api/admin/venue-completeness',{
        method:'POST',headers:{Authorization:'Bearer '+session.access_token,'X-WADUP-Snapshot':'1'},signal:control.signal,
      });
      if(response.status===403){await router.replace('/');return;}
      if(!response.ok)throw Error('Venue completeness is temporarily unavailable.');
      const result=await response.json();
      if(!control.signal.aborted)setData(result);
    }
    load().catch(failure=>{if(!control.signal.aborted)setError(failure.message);});
    return ()=>control.abort();
  },[router]);

  const [filtered,cities,categories,counties]=useMemo(()=>{
    const rows=data?.rows ?? [];
    const today=data?.generatedAt.slice(0,10);
    const list=rows.filter(row=>(!city||cityKey(row)===city)&&(!category||categoriesFor(row).includes(category))&&
      matchAudit(row.audit,{q,county,band,status,field:labels[missing]?missing:''},row.name)&&
      (!missing||labels[missing]||!row[missing])&&matchesResearch(row,research,today));
    list.sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
    return [list,[...new Set(rows.map(cityKey))].sort(),[...new Set(rows.flatMap(categoriesFor))].sort(),[...new Set(rows.map(r=>r.audit.county))].sort()];
  },[data,city,category,missing,research,county,band,status,q]);

  const progress=useMemo(()=>{
    const rows=filtered;
    return {
      venueCount:rows.length,
      researched:rows.filter(row=>row.research?.checked_on||row.research?.lead_count>0).length,
      withValidated:rows.filter(row=>matchesResearch(row,'validated')).length,
      withPublished:rows.filter(row=>matchesResearch(row,'published')).length,
      withMissing:rows.filter(row=>row.audit.missing.length).length,
      completed:rows.filter(row=>matchesResearch(row,'completed')).length,
      validated:rows.reduce((total,row)=>total+(row.research?.validated_count??0),0),
      published:rows.reduce((total,row)=>total+(row.research?.published_count??0),0),
      held:rows.filter(row=>matchesResearch(row,'held')).length,
    };
  },[filtered]);

  function choose(setter){
    return event=>{setter(event.target.value);setPage(0);};
  }

  if(!role && !error)return <div className="venue-page-status admin-loading" role="status">Checking access…</div>;
  return <>
    <Head><title>Venue Completeness — WadUp</title><meta name="robots" content="noindex, nofollow"/></Head>
    <div className="admin-shell">
      <AdminSidebar adminRole={role}/>
      <main className="admin-main">
        <h1 className="admin-page-title">Venue Completeness</h1>
        {error&&<p role="alert">{error}</p>}
        {!data&&!error&&<p role="status">Loading venue inventory…</p>}
        {data&&<>
          <div className="completeness-filters">
            <label>Business<input type="search" value={q} onChange={choose(setQ)} placeholder="Search businesses"/></label>
            <label>County<select value={county} onChange={choose(setCounty)}><option value="">All counties</option>{counties.map(c=><option key={c}>{c}</option>)}</select></label>
            <label>Completeness<select value={band} onChange={choose(setBand)}><option value="">Any score</option>{['0–24%','25–49%','50–74%','75–100%'].map((s,i)=><option key={s} value={i}>{s}</option>)}</select></label>
            <label>Field status<select value={status} onChange={choose(setStatus)}><option value="">Any status</option>{states.map(s=><option key={s}>{s}</option>)}</select></label>
            <label>City<select value={city} onChange={choose(setCity)}><option value="">All cities</option>{cities.map(value=><option key={value}>{value}</option>)}</select></label>
            <label>Category<select value={category} onChange={choose(setCategory)}><option value="">All categories</option>{categories.map(value=><option key={value} value={value}>{categoryLabels[value]||value}</option>)}</select></label>
            <label>Missing information<select value={missing} onChange={choose(setMissing)}><option value="">Any</option>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}{fields.filter(([k])=>['menu_count','has_cover','gallery_count','has_description','recurring_count'].includes(k)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
            <label>Research status<select value={research} onChange={choose(setResearch)}><option value="">All statuses</option>{researchOptions.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          </div>
          <p role="status">{filtered.length.toLocaleString()} of {data.rows.length.toLocaleString()} venues · {filtered.length?Math.round(filtered.reduce((n,r)=>n+r.audit.score,0)/filtered.length)+'%':'—'} average completeness</p>
          <ProfileSummary rows={filtered} history={data.history} />
          <div className="completeness-summary" aria-label="Progress for matching venues">
            <span><strong>{progress.withMissing}</strong> of {progress.venueCount} venues have missing or partial applicable fields</span>
            <span><strong>{progress.researched}</strong> venues researched</span>
            <span><strong>{progress.completed}</strong> venues with comprehensive research</span>
            <span><strong>{progress.withValidated}</strong> venues with validated findings ({progress.validated} findings)</span>
            <span><strong>{progress.withPublished}</strong> venues with published findings ({progress.published} findings)</span>
            <span><strong>{progress.held}</strong> venues with held or conflicting findings</span>
          </div>
          <div className="completeness-summary" aria-label="Field coverage for matching venues">
            {Object.entries(labels).map(([key,label])=>{
              const missing=filtered.filter(row=>row.audit.missing.includes(key)).length;
              const present=filtered.filter(row=>row.audit.fields[key].lines.length).length;
              return <span key={key}>{label} <strong>{present}</strong> recorded · {missing} gaps</span>;
            })}
            {fields.filter(([k])=>['has_cover','gallery_count','menu_count','has_description'].includes(k)).map(([key,label])=>{
              const present=filtered.filter(row=>Boolean(row[key])).length;
              return <span key={key}>{label} <strong>{present}/{filtered.length}</strong> present · {filtered.length-present} missing</span>;
            })}
          </div>
          <div className="completeness-table">
            <table><thead><tr><th scope="col">Venue</th><th scope="col">Completeness</th><th scope="col">Next action</th><th scope="col">City</th><th scope="col">Category</th>{fields.map(([key,label])=><th scope="col" key={key}>{label}</th>)}<th scope="col">Research &amp; verification</th></tr></thead>
              <tbody>{filtered.slice(page*pageSize,(page+1)*pageSize).map(row=><tr key={row.id}>
                <th scope="row"><Link href={'/venue/'+row.id}>{row.name}</Link></th>
                <td><Audit audit={row.audit}/><div>Last verified {row.audit.last||'undated'}</div>
                {row.audit.missing.length>0&&<div>Gaps · {row.audit.missing.map(k=>labels[k]).join(', ')}</div>}</td>
                <td>{row.audit.action}<div>{row.audit.eligibility}</div></td>
                <td>{cityKey(row)}<div>{row.audit.county}</div></td>
                <td>{categoriesFor(row).map(value=>categoryLabels[value]||value).join(', ')}<div>{row.audit.subcategory}</div></td>
                {fields.map(([key])=><td key={key}>{typeof row[key]==='number' && row[key]>0?row[key]:row[key]?'Present':'Missing'}</td>)}
                <td>{row.research?<>
                  {row.research.coverage_level==='comprehensive'?'Research completed':row.research.coverage_level==='preliminary'?'Preliminary research':'Evidence recorded'}
                  {row.research.validated_count>0&&<div>{row.research.validated_count} validated</div>}
                  {row.research.published_count>0&&<div>{row.research.published_count} published</div>}
                  {matchesResearch(row,'held')&&<div>{row.research.held_count||''} held or conflicting</div>}
                  {row.research.evidence_flags?.includes('restricted')&&<div>Restricted sources</div>}
                  {row.research.recheck_on&&<div>Recheck {row.research.recheck_on}</div>}
                </>:'Untracked'}</td>
              </tr>)}</tbody></table>
          </div>
          {!filtered.length&&<p>No venues match these filters.</p>}
          {filtered.length>pageSize&&<div className="completeness-pagination">
            <button type="button" disabled={!page} onClick={()=>setPage(value=>value-1)}>Previous</button>
            <span>Page {page+1} of {Math.ceil(filtered.length/pageSize)}</span>
            <button type="button" disabled={(page+1)*pageSize>=filtered.length} onClick={()=>setPage(value=>value+1)}>Next</button>
          </div>}
          <p className="admin-page-sub">Score measures recorded applicable information. Partial and stale fields receive half credit. Conflicts receive none. Optional services, unknown applicability and explicit unavailability do not reduce the score. Verification dates apply to individual fields. Times are local to each venue. Pictures are counted from cover references and the official business gallery. Recurring schedules are active stored series. Upcoming includes stored dated events, linked official listings for the next 30 days and performer series over seven days.</p>
        </>}
      </main>
    </div>
    <style jsx>{`
      .completeness-filters,.completeness-summary,.completeness-pagination {display:flex;flex-wrap:wrap;gap:12px;margin:16px 0;}
      .completeness-filters label {display:flex;flex-direction:column;gap:4px;min-width:min(100%,155px);}
      .completeness-filters input,.completeness-filters select,.completeness-pagination button {padding:7px;background:#fff;color:#161616;border-radius:6px;}
      .completeness-summary span {border:1px solid currentColor;border-radius:5px;padding:4px 8px;}
      .completeness-table {overflow-x:auto;max-width:100%;}
      table {border-collapse:collapse;width:100%;}
      th,td {padding:9px 8px;text-align:left;border-bottom:1px solid #8884;vertical-align:top;}
      th {min-width:85px;}
      th:first-child {min-width:145px;}
      td:nth-child(2),td:nth-child(3){min-width:200px;}
      td div {margin-top:5px;font-size:0.9em;}
      .completeness-pagination {align-items:center;}
    `}</style>
  </>;
}
