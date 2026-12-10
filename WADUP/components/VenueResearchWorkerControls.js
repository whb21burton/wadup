import {useCallback,useEffect,useState} from 'react';

const dailyLimits=[12,50,100,250,500];
const date=value=>value?new Date(value).toLocaleString():'None';
const amount=(value,divisor)=>value==null?'—':(Number(value)/divisor).toFixed(1);

export default function VenueResearchWorkerControls({request}){
  const [data,setData]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false),[label,setLabel]=useState('Mini PC'),[issued,setIssued]=useState(null);
  const load=useCallback(()=>request('worker_status',{}).then(setData).catch(err=>setError(err.message)),[request]);
  useEffect(()=>{void load();},[load]);

  async function command(action,input={}){
    setBusy(true);setError('');setNotice('');
    try{
      const result=await request(action,input);
      if(action==='worker_issue')setIssued(result);
      else setNotice('Worker settings updated.');
      await load();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }

  const c=data?.control;
  const active=c?.mode!=='off'&&Date.parse(c?.until_at)>Date.now();
  return <section className="research-workers" aria-label="Mini-PC worker">
    <h2>Mini-PC worker</h2>
    {error&&<p role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {!data&&!error&&<p>Loading worker status…</p>}
    {data&&<>
      <p>{active?c.mode==='scheduled'?'Scheduled window open':'Supervised window open':'Off'} · {data.sources} approved sources · {data.pending_reviews} pending evidence reviews</p>
      {active&&<p>Window ends {date(c.until_at)}.</p>}
      <div className="research-worker-controls">
        <button type="button" disabled={busy||!active} onClick={()=>command('worker_stop')}>Emergency stop</button>
        <button type="button" disabled={busy||active} onClick={()=>command('worker_arm_supervised')}>Open two-hour supervised window</button>
        <button type="button" disabled={busy} onClick={load}>Refresh worker status</button>
        <label>Worker tasks per day <select disabled={busy} value={c.daily_limit} onChange={event=>command('worker_limit',{daily_limit:Number(event.target.value)})}>
          {dailyLimits.map(limit=><option key={limit} value={limit}>{limit}</option>)}
        </select></label>
      </div>
      <div className="research-worker-controls">
        <label>Device label <input maxLength={80} value={label} onChange={event=>setLabel(event.target.value)}/></label>
        <button disabled={busy||label.trim().length<2} type="button" onClick={()=>command('worker_issue',{label:label.trim()})}>Issue supervised credential</button>
      </div>
      {issued&&<section aria-label="New device credential">
        <p>This 24-hour credential is shown once. Enter it in the mini-PC setup prompt.</p>
        <p>Device ID <code>{issued.workerId}</code></p>
        <p>Token <code>{issued.token}</code></p>
        <button type="button" onClick={()=>setIssued(null)}>Hide credential</button>
      </section>}
      {data.devices.map(device=><details key={device.id}>
        <summary>{device.label} · {device.revoked_at?'Revoked':Date.parse(device.expires_at)<=Date.now()?'Expired':device.heartbeat?'Seen':'Waiting for heartbeat'}</summary>
        <p>Last heartbeat {date(device.heartbeat)} · {device.completed} completed · {device.errors} errors · {device.requests_today} requests today</p>
        <p>Last run CPU {amount(device.metrics?.cpuMilliseconds,1000)} s · elapsed {amount(device.metrics?.elapsedMilliseconds,1000)} s · peak sampled memory {amount(device.metrics?.rssPeakSampleBytes,1048576)} MiB · accepted transfer {amount(device.metrics?.acceptedBodyBytes,1024)} KiB</p>
        {!device.revoked_at&&<button type="button" disabled={busy} onClick={()=>command('worker_revoke',{id:device.id})}>Revoke device</button>}
      </details>)}
      {data.recent_reviews.length>0&&<h3>Pending evidence review</h3>}
      {data.recent_reviews.map(item=><details key={item.lease}>
        <summary>{item.name} · {item.kind} · {date(item.ended_at)}</summary>
        {item.evidence.map((evidence,index)=><div key={index}>
          <a href={evidence.url} target="_blank" rel="noreferrer">{evidence.url}</a>
          <p>{evidence.license} · {date(evidence.checkedAt)}</p>
          {evidence.facts.length>0&&<pre>{JSON.stringify(evidence.facts,null,2)}</pre>}
        </div>)}
        <div className="research-worker-controls">
          <button type="button" disabled={busy} onClick={()=>command('worker_review',{lease:item.lease,state:'reviewed'})}>Mark reviewed</button>
          <button type="button" disabled={busy} onClick={()=>command('worker_review',{lease:item.lease,state:'dismissed'})}>Dismiss evidence</button>
        </div>
      </details>)}
    </>}
    <style jsx>{`
      .research-workers{margin-block:16px 30px}
      .research-worker-controls{display:flex;flex-wrap:wrap;align-items:end;gap:12px;margin:12px 0}
      label{display:flex;flex-direction:column;gap:4px}
      details{padding:9px 0;border-bottom:1px solid #8884}
      summary{cursor:pointer;overflow-wrap:anywhere}
      pre,code{white-space:pre-wrap;overflow-wrap:anywhere}
    `}</style>
  </section>;
}
