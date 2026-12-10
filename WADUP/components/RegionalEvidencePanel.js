import {useCallback,useEffect,useState} from 'react';

export default function RegionalEvidencePanel({request}){
  const [data,setData]=useState(null),[packet,setPacket]=useState(''),[error,setError]=useState(''),[status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const refresh=useCallback(async()=>setData(await request('evidence_status',{})),[request]);
  useEffect(()=>{
    let active=true;
    request('evidence_status',{}).then(value=>{if(active)setData(value);}).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[request]);

  async function submit(action,input){
    setBusy(true);setError('');setStatus('');
    try{
      const value=await request(action,input);
      setData(value);
      if(action==='evidence_enqueue'){
        setPacket('');setStatus(value.packet?'Supervised evidence packet queued.':'This evidence is already queued.');
      }else setStatus('Category request decision recorded.');
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }

  function enqueue(event){
    event.preventDefault();
    try{
      const parsed=JSON.parse(packet);
      if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error();
      void submit('evidence_enqueue',parsed);
    }catch{setError('Enter a valid JSON evidence packet.');}
  }

  return <section>
    <h2>Scoped worker queue</h2>
    {error&&<p role="alert">{error}</p>}
    {status&&<p role="status">{status}</p>}
    <button type="button" disabled={busy} onClick={()=>refresh().catch(e=>setError(e.message))}>Refresh worker queue</button>
    {data&&<>
      {data.budget&&<p>{data.budget.dailyClaims} worker claims/day · {data.budget.dailyPublicRequests} public website requests/day · {data.budget.dailyPublicRequestsPerDomain} per domain/day</p>}
      <p>{data.queue.pending??0} pending · {data.queue.running??0} running · {data.queue.completed??0} completed · {data.queue.held??0} held · {data.queue.failed??0} failed</p>
      <form onSubmit={enqueue}>
        <label>Reviewed evidence packet (JSON)<br/><textarea value={packet} onChange={e=>setPacket(e.target.value)} required rows={5} maxLength={100000}/></label><br/>
        <button type="submit" disabled={busy}>Queue evidence for the supervised worker</button>
      </form>
      <h3>Territory coverage</h3>
      <ul>{data.areas.map(area=><li key={area.id}>{area.name} · {area.kind} · {area.reviewed} reviewed {area.reviewed===1?'source':'sources'}{area.last_reviewed?' · '+new Date(area.last_reviewed).toLocaleDateString():''}</li>)}</ul>
      <h3>Recent handoffs and receipts</h3>
      {!data.recent.length&&<p>No worker receipts recorded.</p>}
      {data.recent.length>0&&<ul>{data.recent.map(item=><li key={item.id+':'+item.role}>{item.subject} · {item.area_id} · {item.role.replaceAll('_',' ')} · {item.state}{item.reason?' · '+item.reason.replaceAll('_',' '):''}</li>)}</ul>}
      <h3>Category requests</h3>
      <p>Decisions are recorded for taxonomy review. The worker does not edit categories or venue preferences.</p>
      {!data.categoryRequests.length&&<p>No category requests.</p>}
      <ul>{data.categoryRequests.map(item=><li key={item.packet_id}>
        {item.category||'Unspecified category'}{item.subcategory?' / '+item.subcategory:''} · {item.state}{' '}
        {item.state==='pending'&&<>
          <button type="button" disabled={busy} onClick={()=>submit('evidence_category_decide',{packet:item.packet_id,decision:'approved'})}>Approve request</button>{' '}
          <button type="button" disabled={busy} onClick={()=>submit('evidence_category_decide',{packet:item.packet_id,decision:'rejected'})}>Reject request</button>
        </>}
      </li>)}</ul>
    </>}
  </section>;
}
