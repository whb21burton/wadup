import {performance} from 'node:perf_hooks';
import {rehearseRegionalRole} from '../lib/regional-agent-rules.js';
import {collectVenueResearch} from '../lib/fresh-website-research.js';

function websiteReceipt(outcome){
  const findings=outcome.holds.slice(0,12);
  const sourceChecked=outcome.coverage.some(source=>source.status==='checked');
  const needsSchedule=findings.some(item=>item.route==='schedule_and_deals');
  return {reason:'source_evidence',status:sourceChecked?'completed':'held',sourceChecked,needsSchedule,
    findings,events:outcome.events.length,series:outcome.series.length,duplicates:outcome.suppressedDuplicates,
    reviewed:{events:outcome.events.slice(0,8),series:outcome.series.slice(0,8),cancellations:outcome.cancellations.slice(0,8)}};
}

async function acquireRegionalReceipt(job,visitReviewedPage){
  if(job.role!=='website_research'||!job.input?.acquisition)return prepareRegionalReceipt(job);
  if(!visitReviewedPage)return {status:'held',reason:'reviewed_acquisition_transport_required'};
  const {visit:_ignored,...options}=job.input.acquisition;
  const trace=await collectVenueResearch({...options,visit:(url,context)=>visitReviewedPage(job,url,context)});
  const result=websiteReceipt(trace.findings);
  return {...result,path:trace.paths,browseMs:trace.elapsedMs};
}

export function prepareRegionalReceipt(job){
  const input=job.input;
  if(job.role==='schedule_and_deals'&&job.handoff?.needsSchedule){
    return {status:'held',reason:'website_schedule_conflict',findings:job.handoff.findings??[]};
  }
  const outcome=rehearseRegionalRole(job.role,input);
  const result={status:outcome.result==='held'?'held':'completed',reason:outcome.reason};
  switch(job.role){
    case 'website_research':
      return websiteReceipt(outcome);
    case 'venue_discovery':
    case 'maintenance':
      return {...result,sourceChecked:input.permissionVerified===true,keepHidden:outcome.keepHidden??false};
    case 'local_events':
      return {...result,sourceChecked:outcome.discoveries.length>0,hasEvents:outcome.discoveries.length>0,
        events:outcome.discoveries.length,duplicates:outcome.duplicates,held:outcome.held,discoveries:outcome.discoveries.slice(0,10)};
    case 'categorization':
      return {...result,category:outcome.category??null,subcategory:outcome.subcategory??null};
    case 'schedule_and_deals':
      return {...result,pendingHotDeal:outcome.pendingHotDeal??false};
    default:
      throw Error('Unknown regional role');
  }
}

export async function workRegionalOnce({client,limit,readPending,recordPending,clearPending,visitReviewedPage,report=async()=>{}}){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('Choose a supervised regional limit from 1 to 100');
  const elapsed=performance.now(),cpu=process.cpuUsage();
  const metrics={processed:0,expired:0,recovered:0,failed:0,held:0,externalRequests:0};
  const ready=await client('heartbeat',{metrics});
  if(!ready.enabled||ready.mode!=='supervised')return {stopped:true,metrics};

  async function submit(item,recovered){
    const answer=await client('finish',item);
    if(answer.stopped)return false;
    if(!answer.recorded&&!answer.expired)throw Error('Regional receipt was not acknowledged');
    if(answer.expired)metrics.expired++;
    else{
      metrics.processed++;
      if(recovered)metrics.recovered++;
      if(item.receipt.status==='failed')metrics.failed++;
      if(item.receipt.status==='held')metrics.held++;
    }
    await report({item,answer,recovered});
    await clearPending();
    return true;
  }

  const pending=await readPending();
  if(pending&&!await submit(pending,true))return {stopped:true,metrics};
  while(metrics.processed+metrics.expired<limit){
    const {job,stopped}=await client('claim');
    if(stopped)return {stopped:true,metrics};
    if(!job)break;
    let receipt;
    try{receipt=await acquireRegionalReceipt(job,visitReviewedPage);}
    catch{receipt={status:'failed',reason:'evidence_processing_failed'};}
    if(Buffer.byteLength(JSON.stringify(receipt))>28000)receipt={status:'held',reason:'receipt_requires_smaller_evidence_packet'};
    const item={lease:job.lease,receipt};
    await recordPending(item);
    if(!await submit(item,false))return {stopped:true,metrics};
  }

  const usage=process.cpuUsage(cpu);
  Object.assign(metrics,{elapsedMs:Math.round(performance.now()-elapsed),cpuMs:(usage.user+usage.system)/1000,rssBytes:process.memoryUsage().rss});
  await client('heartbeat',{metrics});
  return {stopped:false,metrics};
}
