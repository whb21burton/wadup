import {useEffect,useState} from 'react';
import {hotDealCommand,hotDealsEnabled} from '../../lib/hot-deals';

const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const discount=deal=>Math.floor(100*(deal.regular_cents-deal.offer_cents)/deal.regular_cents);
const weekdays=deal=>deal.weekdays.map(day=>days[day]).join(', ');
const time=value=>value?.slice(0,5);
function DealTerms({deal}) {
  return <>
    <p><strong>{money(deal.offer_cents)}</strong> <del>{money(deal.regular_cents)}</del> · {discount(deal)}% off</p>
    {deal.kind==='happy_hour'&&<p>Happy hour</p>}
    <p>{deal.terms}</p>
    {deal.starts_on&&<p>{deal.starts_on} through {deal.ends_on}{deal.weekdays.length>0&&' · '+weekdays(deal)} · {time(deal.start_time)}–{time(deal.end_time)} local time</p>}
  </>;
}

function OfferFields({deal,research=false}) {
  return <>
      <label>Offer type<select name="kind" defaultValue={deal?.kind ?? 'general'}>
        <option value="general">General offer</option>
        <option value="happy_hour">Happy hour</option>
      </select></label>
      <label>Offer name<input name="title" defaultValue={deal?.title} required minLength={2} maxLength={120}/></label>
      <label>Regular price ($)<input name="regular_cents" type="number" min="0.01" max="10000" step="0.01" required defaultValue={deal?.regular_cents!=null?deal.regular_cents/100:undefined}/></label>
      <label>Offer price ($)<input name="offer_cents" type="number" min="0" max="10000" step="0.01" required defaultValue={deal?.offer_cents!=null?deal.offer_cents/100:undefined}/></label>
      <label>Redemption terms<textarea name="terms" defaultValue={deal?.terms} required minLength={10} maxLength={1500}/></label>
      <label>Evidence of regular pricing (private)<textarea name="evidence" defaultValue={deal?.evidence} required minLength={10} maxLength={research?1400:2000}/></label>
      <label>First date<input name="starts_on" type="date" required defaultValue={deal?.starts_on}/></label>
      <label>Expiration date<input name="ends_on" type="date" required defaultValue={deal?.ends_on}/></label>
      <label>Starts (venue-local)<input name="start_time" type="time" defaultValue={time(deal?.start_time)} required/></label>
      <label>Ends (venue-local)<input name="end_time" type="time" defaultValue={time(deal?.end_time)} required/></label>
      <fieldset><legend>Repeat on (leave blank for a one-day offer)</legend>
        {days.map((day,i)=><label key={day}><input name="weekdays" type="checkbox" value={i} defaultChecked={deal?.weekdays.includes(i)}/>{day}</label>)}
      </fieldset>
  </>;
}

function readOffer(form) {
  const cents=value=>{
    const [whole,fraction='']=String(value).split('.');
    return Number(whole)*100+Number(fraction.padEnd(2,'0'));
  };
  const names=['kind','title','terms','evidence','starts_on','ends_on','start_time','end_time'];
  const fields=Object.fromEntries(names.map(name=>[name,form.get(name)]));
  return {...fields,regular_cents:cents(form.get('regular_cents')),offer_cents:cents(form.get('offer_cents')),weekdays:form.getAll('weekdays').map(Number)};
}

export function ManageHotDeals({session,venue,role}) {
  const [deals,setDeals]=useState([]);
  const [editing,setEditing]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let current=true;
    setDeals([]);setEditing(null);setError('');setMessage('');
    hotDealCommand(session,{action:'list',venue}).then(rows=>{if(current)setDeals(rows);})
      .catch(failure=>{if(current)setError(failure.message);});
    return ()=>{current=false;};
  },[session,venue]);
  async function command(payload) {
    setBusy(true);setError('');setMessage('');
    try {
      await hotDealCommand(session,{...payload,venue});
      setDeals(await hotDealCommand(session,{action:'list',venue}));
      setEditing(null);
      setMessage(payload.action==='submit'||payload.action==='revise'?'Submitted for independent review.':'Offer updated.');
    } catch(failure){setError(failure.message);}
    finally{setBusy(false);}
  }
  function save(event){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const offer=readOffer(form);
    command({action:editing?'revise':'submit',...(editing?{deal:editing.id,revision:editing.revision}:{}),offer});
  }
  return <section className="browse-card">
    <h3>Hot Deals</h3>
    {error&&<p role="alert">{error}</p>}
    {message&&<p role="status">{message}</p>}
    {deals.map(deal=><article key={deal.id}>
      <h4>{deal.title}</h4>
      <p>Status: {deal.status}</p>
      <DealTerms deal={deal}/>
      {deal.research_id&&<p>WADUP-researched offer</p>}
      {!deal.research_id&&deal.status!=='withdrawn'&&<button type="button" disabled={busy} onClick={()=>setEditing(deal)}>Edit and resubmit</button>}
      {deal.status==='approved'&&deal.weekdays.length>0&&<button type="button" disabled={busy}
        onClick={()=>command({action:'reconfirm',deal:deal.id,revision:deal.revision})}>Reconfirm</button>}
      {role==='owner'&&deal.status!=='withdrawn'&&<button type="button" disabled={busy}
        onClick={()=>command({action:'withdraw',deal:deal.id,revision:deal.revision})}>Withdraw</button>}
    </article>)}
    <form className="auth-form profile-edit-form" onSubmit={save} key={editing?.id??'new'}>
      <h4>{editing?'Revise offer':'Submit an offer'}</h4>
      <OfferFields deal={editing}/>
      <p>Offers of 50% off or more qualify for review. A super administrator can approve an exceptional offer below 50%.</p>
      <button type="submit" disabled={busy}>Submit for review</button>
      {editing&&<button type="button" onClick={()=>setEditing(null)}>Cancel editing</button>}
    </form>
  </section>;
}

export function HotDealModeration({session}) {
  const [deals,setDeals]=useState([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    hotDealCommand(session,{action:'queue'}).then(rows=>{if(active)setDeals(rows);})
      .catch(failure=>{if(active)setError(failure.message);});
    return ()=>{active=false;};
  },[session]);
  async function decide(event,deal){
    event.preventDefault();setBusy(true);setError('');
    const note=new FormData(event.currentTarget).get('note');
    try{
      await hotDealCommand(session,{action:event.nativeEvent.submitter.value,venue:deal.venue_id,deal:deal.id,revision:deal.revision,note});
      setDeals(await hotDealCommand(session,{action:'queue'}));
    }catch(failure){setError(failure.message);}
    finally{setBusy(false);}
  }
  async function approveResearch(event,lead) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form=new FormData(event.currentTarget);
    try {
      await hotDealCommand(session,{action:'approve_research',lead:lead.id,note:form.get('note'),
        offer:{...readOffer(form),evidence_url:form.get('evidence_url'),verified:form.has('verified')}});
      setDeals(await hotDealCommand(session,{action:'queue'}));
    } catch(failure){setError(failure.message);}
    finally{setBusy(false);}
  }
  return <section className="venue-section">
    <h2>Hot Deals moderation</h2>
    {error&&<p role="alert">{error}</p>}
    {deals.filter(deal=>deal.source_url).map(lead=><article key={lead.id}>
      <h3>{lead.venue_name} · {lead.title}</h3>
      <p>WADUP research · awaiting independent approval</p>
      <p>{lead.details}</p>
      <p>{weekdays(lead)}{lead.start_time&&' · '+time(lead.start_time)}{lead.end_time&&'–'+time(lead.end_time)}</p>
      {lead.regular_cents!=null&&<p>Regular price {money(lead.regular_cents)}</p>}
      {lead.offer_cents!=null&&<p>Offer price {money(lead.offer_cents)}</p>}
      <p>Verified {lead.verified_on} · recheck by {lead.recheck_on}</p>
      <p><a href={lead.source_url} target="_blank" rel="noreferrer">Published offer</a></p>
      <details>
        <summary>Verify and approve offer</summary>
        <form className="auth-form profile-edit-form" onSubmit={event=>approveResearch(event,lead)}>
          <OfferFields deal={lead} research/>
          <label>Official evidence URL<input type="url" name="evidence_url" maxLength={500} defaultValue={lead.source_url} required/></label>
          <label>Decision reason<textarea name="note" minLength={10} maxLength={1000} required/></label>
          <label><input type="checkbox" name="verified" required/>I independently verified both prices, the terms, venue-local schedule, and expiration with an official source.</label>
          <button type="submit" disabled={busy}>Approve researched offer</button>
        </form>
      </details>
    </article>)}
    {deals.filter(deal=>!deal.source_url).map(deal=><article key={deal.id}>
      <h3>{deal.venue_name} · {deal.title}</h3>
      <DealTerms deal={deal}/>
      <p>{deal.research_id?'WADUP-researched offer':'Business-submitted offer'}</p>
      <p>Price evidence: {deal.evidence}</p>
      <p>{deal.status} · {deal.report_count} reports</p>
      {deal.reports?.map((report,i)=><p key={i}>{report}</p>)}
      <form onSubmit={event=>decide(event,deal)}>
        <label>Decision reason{2*deal.offer_cents>deal.regular_cents?' (explain the exception)':''}
          <textarea name="note" required minLength={10} maxLength={1000}/>
        </label>
        {deal.status==='pending'?<>
          <button type="submit" value="approve" disabled={busy}>Approve</button>
          <button type="submit" value="reject" disabled={busy}>Reject</button>
        </>:<button type="submit" value="remove" disabled={busy}>Remove offer</button>}
      </form>
    </article>)}
  </section>;
}

export function PublicHotDeals({venue,session}) {
  const [snapshot,setSnapshot]=useState(null);
  const [reporting,setReporting]=useState(null);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    if(!hotDealsEnabled||!venue)return;
    let active=true;
    async function refresh(){
      try {
        const res=await fetch('/api/business/hot-deals?venue='+encodeURIComponent(venue));
        const result=res.ok?(await res.json()).deals:[];
        if(active)setSnapshot({venue,result});
      } catch {if(active)setSnapshot({venue,result:[]});}
    }
    refresh();
    const timer=setInterval(refresh,30000);
    return ()=>{active=false;clearInterval(timer);};
  },[venue]);
  const deals=snapshot?.venue===venue?snapshot.result:[];
  if(!deals.length)return null;
  async function submit(event,deal){
    event.preventDefault();
    const note=new FormData(event.currentTarget).get('note');
    try{
      await hotDealCommand(session,{action:'report',venue,deal:deal.id,note});
      setMessage('Report submitted.');setReporting(null);
    }catch(failure){setMessage(failure.message);}
  }
  return <section className="venue-section">
    <h2>Hot Deals</h2>
    {deals.map(deal=><article key={deal.id}>
      <h3>{deal.title}</h3><p>{deal.origin==='research'?'WADUP-researched offer':'Business-submitted offer'}</p><DealTerms deal={deal}/>
      <p>Ends at {time(deal.end_time)} venue-local time today. Offer expires {deal.ends_on}.</p>
      {session&&<button type="button" onClick={()=>setReporting(deal.id)}>Report inaccurate offer</button>}
      {reporting===deal.id&&session&&<form onSubmit={event=>submit(event,deal)}>
        <label>What is inaccurate?<textarea name="note" required minLength={10} maxLength={1000}/></label>
        <button type="submit">Send report</button>
      </form>}
    </article>)}
    {message&&<p role="status">{message}</p>}
  </section>;
}
