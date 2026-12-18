import {useMemo,useState} from 'react';
import {geography,historyRows,summarizeProfiles} from '../lib/profile-summary';

const columns=[
  ['total','Profiles'],['mean','Average'],['verified','Current evidence'],['awaiting','Awaiting checks'],
  ['conflicts','Conflicts'],['bound','Approved sources'],['address','No address'],
  ['phone','No phone'],['website','No website'],['hours','No hours']
];
function SummaryTable({rows,title,period=false}){
  return <div className="report-scroll" role="region" aria-label={title} tabIndex={0}>
    <table><caption>{title}</caption>
      <thead><tr><th>{period?'Starting':'Area'}</th>{columns.map(([key,label])=><th key={key}>{label}</th>)}
        {period&&<><th>Verified discoveries</th><th>Awaiting intake</th><th>Observed</th></>}
      </tr></thead>
      <tbody>{rows.map(r=><tr key={r.period||r.place}>
        <th scope="row">{r.period||r.place}</th>
        {columns.map(([k])=><td key={k}>{r[k]}{k==='mean'?'%':''}</td>)}
        {period&&<><td>{r.roster?.verified??'—'}</td><td>{r.roster?.awaiting_intake??'—'}</td><td>{r.day}</td></>}
      </tr>)}</tbody>
    </table>
    <style jsx>{`
      div{max-width:100%;max-height:24rem;overflow:auto}
      caption{text-align:left;padding:.55rem 0;font-weight:bold}
      table{width:100%;border-collapse:collapse;font-size:.86rem}
      th,td{text-align:right;padding:.55rem;border-bottom:1px solid #8884;white-space:nowrap}
      th:first-child{text-align:left}
    `}</style>
  </div>;
}

export default function ProfileSummary({rows,history}){
  const [level,setLevel]=useState('city'),[period,setPeriod]=useState('day');
  const stats=useMemo(()=>summarizeProfiles(rows),[rows]);
  const areas=useMemo(()=>geography(rows,level),[rows,level]);
  const days=useMemo(()=>historyRows(history?.days||[],period),[history,period]);
  const roster=history?.roster;
  return <section aria-label="Profile progress">
    <div className="counts">{columns.slice(2).map(([k,label])=><span key={k}>{label} <b>{stats[k]}</b></span>)}</div>
    <p>{stats.total?stats.mean+'% average · '+(100*stats.verified/stats.total).toFixed(1)+'% with current evidence. ':''}
      Current means at least one exact, independently verified address, phone or website with no flagged conflict.
      Other profiles await checks. A source connection does not authorize every page. Partial weekly hours count as recorded.</p>
    {roster&&<p><strong>Discovery {roster.verified} / 500</strong> · {roster.awaiting_intake} awaiting intake review as of {roster.as_of} · {history.staged} privately staged. These totals cover the region.</p>}
    {(!history||!history.saved)&&<p role="status">History unavailable or not saved. Current inventory is still shown.</p>}
    <details><summary>Geographic coverage</summary>
      <label>Group filtered results by <select value={level} onChange={e=>setLevel(e.target.value)}><option value="city">City</option><option value="county">County</option></select></label>
      <SummaryTable rows={areas} title="Profile coverage and missing fields" />
    </details>
    <details><summary>Regional history</summary>
      <label>Period <select value={period} onChange={e=>setPeriod(e.target.value)}>
        <option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option>
      </select></label>
      <p>Last observed totals per Eastern period across the full region, sampled when Admin opens this report. Weeks start Monday. Unsampled days are omitted.</p>
      {days.length>0?<SummaryTable rows={days} title="Recorded observations" period/>:<p>No observations yet.</p>}
    </details>
    <style jsx>{`
      section{min-width:0;max-width:100%;margin:1rem 0;contain:inline-size}
      details{padding:.55rem 0;border-top:1px solid #8884}
      summary{cursor:pointer;font-weight:600}label{display:block;margin:.6rem 0}
      .counts{display:flex;flex-wrap:wrap;gap:.4rem 1rem}
      p{font-size:.88rem;line-height:1.45}
    `}</style>
  </section>;
}
