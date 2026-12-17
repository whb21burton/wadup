import {renderEventPopup} from '../lib/event-popup.js';
import Head from 'next/head';
import {signalFixtures, sampleDestination} from '../lib/ticketmaster-cache.js';
import {formatTime} from '../lib/data.js';

export function getServerSideProps({query,res}) {
  const dev = process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://abershsbvasnmexgaeje.supabase.co';
  if (process.env.VERCEL_ENV !== 'preview') return {notFound:true};
  res.setHeader('Cache-Control','private, no-store');
  const id=query.show;
  if (id !== undefined && (typeof id!=='string'||!sampleDestination(id))) return {notFound:true};
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
  const next=new Date(today+'T12:00:00Z');
  next.setUTCDate(next.getUTCDate()+1);
  const tomorrow=next.toISOString().slice(0,10);
  const day=id ? id.slice(7,17) : query.day===tomorrow ? tomorrow : today;
  const shows=signalFixtures(day).filter(row=>!id || id===row.tm_id);
  if (!shows.length) return {notFound:true};
  const groups = new Map();
  for (const row of shows) {
    const group = groups.get(row.name) || [];
    group.push({...row,id:'tm_'+row.tm_id,dateStr:day,timeStr:row.time_str});
    groups.set(row.name,group);
  }
  const popups = [...groups.values()].map(showings =>
    renderEventPopup({...showings[0],showings},day,'🎵',null));
  return {props:{day,shows,detail:!!id,dev,popups,today,tomorrow}};
}

export default function TicketPreview({day,shows,detail,dev,popups,today,tomorrow}) {
  return <main style={{maxWidth:540,margin:'auto',padding:'60px 20px',fontFamily:'system-ui',color:'#f8fafc',minHeight:'100vh',background:'#091426'}}>
    <Head><title>The Signal · Ticket test</title><meta name="robots" content="noindex,nofollow"/></Head>
    <strong style={{color:'#5eead4'}}>WADUP  /  DEV  ·  TEST EVENTS</strong>
    <h1 style={{marginBottom:6}}>The Signal</h1>
    <p>Chattanooga, TN · {day} · Eastern time</p>
    <p>{detail?'You opened the ticket for this specific showtime.':'Open a showtime to check its destination.'} These shows are fictional. No tickets are for sale.</p>
    {detail ? <section><h2>{shows[0].name}</h2><h3>{formatTime(shows[0].time_str)} Eastern · {shows[0].price}</h3><code>{shows[0].tm_id}</code></section> : <>
      <a style={{color:'#5eead4'}} href={'/ticket-preview?day='+(day===today?tomorrow:today)}>{day===today?'Tomorrow':'Today'} →</a>
      {popups.map((html,i)=><section key={i} style={{background:'white',color:'#142135',borderRadius:16,padding:18,marginTop:14}} dangerouslySetInnerHTML={{__html:html}} />)}
    </>}
    <nav style={{display:'flex',gap:18,flexWrap:'wrap',paddingTop:12}}>
      {detail && <a style={{color:'white'}} href={"/ticket-preview?day="+day}>All test shows</a>}
      {dev && <><a style={{color:'white'}} href="/?tmPreview=signal">Events map →</a>
      <a style={{color:'white'}} href="/discover?tmPreview=signal">Discover →</a></>}
    </nav>
  </main>;
}
