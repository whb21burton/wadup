import {useState,useEffect} from 'react';
import Head from 'next/head';
import {catalogTicketUrl,ticketStatus,isPaidTicketLink} from '../lib/ticket-quality.js';
import {formatTime} from '../lib/data.js';

export function getServerSideProps({res,query}){
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='integration/profile-business')return {notFound:true};
 res.setHeader('Cache-Control','private, no-store');
 return {props:{initial:typeof query.q==='string'?query.q.slice(0,60):''}};
}

export default function TicketEvents({initial}){
 const [search,setSearch]=useState(initial);
 const [params,setParams]=useState({q:initial,page:0});
 const [result,setResult]=useState(null);
 useEffect(()=>{
  const controller=new AbortController();
  setResult(null);
  fetch('/api/dev-ticket-events?'+new URLSearchParams(params),{signal:controller.signal})
   .then(r=>{if(!r.ok)throw Error();return r.json();})
   .then(data=>{if(!controller.signal.aborted)setResult(data);})
   .catch(()=>{if(!controller.signal.aborted)setResult({failed:true});});
  return ()=>controller.abort();
 },[params]);
 const move=page=>{setParams({...params,page});document.querySelector('.catalog')?.scrollTo(0,0);};
 const nav=result&&!result.failed&&<nav>
  <button disabled={!params.page} onClick={()=>move(params.page-1)}>← Previous</button>
  <span>{result.total.toLocaleString()} results · Page {params.page+1}</span>
  <button disabled={result.next===null} onClick={()=>move(result.next)}>Next →</button>
 </nav>;
 return <main className="catalog">
 <Head><title>Ticketmaster events · WADUP DEV</title><meta name="robots" content="noindex,nofollow"/></Head>
 <a href="/">← WADUP map</a>
 <h1>Ticketmaster events</h1>
 <p>All locations · Venue local time</p>
 <form onSubmit={e=>{e.preventDefault();setParams({q:search.trim(),page:0});}}>
 <input aria-label="Event, city or venue" placeholder="Event, city or venue" maxLength={60} value={search} onChange={e=>setSearch(e.target.value)}/>
 <button>Search</button></form>
 {nav}
 {!result?<p>Loading events…</p>:result.failed?<p>Couldn’t load the catalog. Try a shorter search or refresh.</p>:!result.total?<p>No matching upcoming listings in the current catalog.</p>:result.rows.map(row=>{
  const href=ticketStatus(row)==='dead'?null:catalogTicketUrl(row.url);
  return <article key={row.tm_id}>
   <small>{row.date_str} · {formatTime(row.time_str)||'Time TBD'}</small>
   <h2>{row.name}</h2>
   <p>{[row.venue_name,row.city,row.state].filter(Boolean).join(' · ')}</p>
   {href?<a href={href} target="_blank" rel={isPaidTicketLink(href)?'noopener noreferrer sponsored':'noopener noreferrer'}>Get tickets ↗{isPaidTicketLink(href)?' · Paid link':''}</a>:'Ticket link unavailable'}
  </article>;
 })}
 {nav}
 <style jsx global>{`
 body:has(.catalog){overflow:auto!important;height:auto!important;background:#071825}
 .catalog{color:white;max-width:700px;margin:auto;padding:32px 18px 80px;font:15px system-ui;overflow:auto;height:100dvh;box-sizing:border-box}
 .catalog a,.catalog small{color:#64e8ec;font-weight:700}
 .catalog h1{margin:22px 0 8px;font-size:28px}
 .catalog h2{margin:6px 0;font-size:19px}
 .catalog p{margin:6px 0 14px;color:#c3d4e0}
 .catalog form,.catalog nav{display:flex;gap:8px;align-items:center;justify-content:space-between;margin:16px 0;font-size:12px}
 .catalog input,.catalog button{border:none;border-radius:12px;padding:12px;background:#fff;color:#102537;min-width:0}
 .catalog input{flex:1;font-size:16px}
 .catalog button{background:#ffed24;font-weight:700;cursor:pointer}
 .catalog button:disabled{opacity:.5}
 .catalog article{padding:18px 0;border-top:1px solid #355065}
 `}</style>
 </main>;
}
