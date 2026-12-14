import {performance} from 'node:perf_hooks';
import {rehearseRegionalRole} from '../lib/regional-agent-rules.js';
import {collectVenueResearch} from '../lib/fresh-website-research.js';
import {acquireCommunitySource} from './regional-reviewed-transport.mjs';

function websiteReceipt(outcome){
  const findings=outcome.holds.slice(0,12);
  const sourceChecked=outcome.coverage.some(source=>source.status==='checked');
  const needsSchedule=findings.some(item=>item.route==='schedule_and_deals');
  return {reason:'source_evidence',status:sourceChecked?'completed':'held',sourceChecked,needsSchedule,
    findings,events:outcome.events.length,series:outcome.series.length,duplicates:outcome.suppressedDuplicates,
    reviewed:{events:outcome.events.slice(0,8),series:outcome.series.slice(0,8),closedDays:outcome.closedDays,cancellations:outcome.cancellations.slice(0,8)}};
}

async function acquireRegionalReceipt(job,visitReviewedPage,transport,interpretWebsite){
  if(job.input?.sourceScope){
    if(!transport)return {status:'held',reason:'reviewed_acquisition_transport_required'};
    if(job.role!=='website_research')return acquireCommunitySource(job,transport);
    const scope=await transport.scopeFor(job);
    if(!scope)return {status:'held',reason:'source_policy_required'};
    const checkedOn=new Intl.DateTimeFormat('en-CA',{timeZone:scope.time_zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    if(interpretWebsite){
      const {result,path,usage,elapsedMs,method='attended_codex',reason,providerRejection,citationFailures}=await interpretWebsite({job,scope,transport,checkedOn});
      const trace={method,path,browseMs:elapsedMs,modelUsage:usage,...(providerRejection?{providerRejection}:{}),
        ...(citationFailures?.length?{citationFailures:citationFailures.slice(0,12)}:{})};
      if(!result)return {...trace,status:'held',reason:reason??'codex_findings_not_submitted'};
      const receipt=websiteReceipt(result.findings);
      // The evidence and model interpretation always stay in the existing private receipt.
      const scheduleFound=receipt.events>0||receipt.series>0||receipt.reviewed.cancellations.length>0;
      const evidenceStatus=method==='openai_responses'?'responses_evidence_requires_supervised_validation':'codex_evidence_requires_supervised_validation';
      const reviewStatus=job.input.requireSchedule===true&&!scheduleFound?'no_verified_schedule_extracted':evidenceStatus;
      return {...receipt,...trace,status:'held',reason:reviewStatus,
        citations:result.citations.map(({url,excerpt,blockIds,ticketBlockId})=>({url,excerpt,blockIds,...(ticketBlockId?{ticketBlockId}:{})})),rejected:result.rejected};
    }
    const pucketts=scope.id==='pucketts-chattanooga';
    const branchStart=pucketts?new URL('/chattanooga',scope.url).href:scope.url;
    let identity,profileSourceVerified;
    const trace=await collectVenueResearch({homepage:branchStart,location:scope.locality??(pucketts?'Chattanooga':'Dunlap'),
      allowedOrigins:[scope.origin],checkedOn,maxPages:3,lessons:Array.isArray(scope.lessons)?scope.lessons:[],
      venue:{id:scope.profile_venue_id??scope.id,timeZone:scope.time_zone,officialHosts:[new URL(scope.origin).hostname],
        aliases:pucketts?["Puckett's Restaurant","Puckett's Chattanooga"]:[scope.label],sharedSchedule:pucketts||scope.branch_shared===true},
      visit:async url=>{
        const page=await transport.visitor(job,url);
        if(scope.profile_venue_id&&page.branchVerified)profileSourceVerified={venueId:scope.profile_venue_id,sourceUrl:url};
        if(page.address)identity={name:scope.label,address:page.address,sourceUrl:url};
        return page;
      },
    });
    const unavailable=trace.paths.find(page=>page.status!=='permitted');
    const renderReview=unavailable?.reason==='empty_visible_page'&&{reason:unavailable.reason,url:unavailable.url,method:'review_public_rendered_page'};
    const result=websiteReceipt(trace.findings);
    const hasSchedule=result.events>0||result.series>0||result.reviewed.cancellations.length>0;
    const emptySchedule=job.input.requireSchedule===true&&!hasSchedule;
    return {...result,...(identity?{status:'completed',sourceChecked:true,identity}:{}),
      ...(profileSourceVerified?{status:'completed',sourceChecked:true,profileSourceVerified}:{}),
      ...(renderReview?{recovery:renderReview}:{}),
      ...(emptySchedule?{status:'held',reason:'no_schedule_extracted'}:{}),path:trace.paths,browseMs:trace.elapsedMs};
  }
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
      return {...result,category:outcome.category??null,subcategory:outcome.subcategory??null,
        ...(outcome.reason==='must_see_admin_review'?{sourceUrl:outcome.sourceUrl,reviewReason:outcome.reviewReason}:{}),
        ...(outcome.reason==='approved_taxonomy'?{secondary:outcome.secondary,emoji:outcome.emoji,sourceUrl:outcome.sourceUrl}: {})};
    case 'schedule_and_deals':
      return {...result,pendingHotDeal:outcome.pendingHotDeal??false};
    default:
      throw Error('Unknown regional role');
  }
}

export async function workRegionalOnce({client,limit,readPending,recordPending,clearPending,visitReviewedPage,transport,interpretWebsite,checkAdmission,restartCheckpoint=false,report=async()=>{}}){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('Choose a supervised regional limit from 1 to 100');
  if(interpretWebsite&&(!transport||limit!==1||restartCheckpoint))throw Error('An attended Codex run requires one reviewed lease and no restart checkpoint');
  const elapsed=performance.now(),cpu=process.cpuUsage();
  const metrics={processed:0,expired:0,recovered:0,failed:0,held:0,externalRequests:0};
  function finishMetrics(){
    const usage=process.cpuUsage(cpu);
    if(transport)Object.assign(metrics,{externalRequests:transport.metrics.requests,acceptedBodyBytes:transport.metrics.bytes});
    Object.assign(metrics,{elapsedMs:Math.round(performance.now()-elapsed),cpuMs:(usage.user+usage.system)/1000,rssBytes:process.memoryUsage().rss,peakRssBytes:process.resourceUsage().maxRSS*1024});
    return metrics;
  }
  const ready=await client('heartbeat',{metrics});
  if(!ready.enabled||ready.mode!=='supervised')return {stopped:true,metrics:finishMetrics()};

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
    const checkpoint=restartCheckpoint&&!recovered&&answer.recorded===true;
    if(!checkpoint)await clearPending();
    return {checkpoint};
  }

  const pending=await readPending();
  if(pending&&!await submit(pending,true))return {stopped:true,metrics:finishMetrics()};
  const blocked=checkAdmission?.();
  if(blocked)return {stopped:true,reason:blocked,metrics:finishMetrics()};
  if(transport&& (await client('source_plan')).stopped)return {stopped:true,metrics:finishMetrics()};
  while(metrics.processed+metrics.expired<limit){
    const {job,stopped}=await client('claim');
    if(stopped)return {stopped:true,metrics:finishMetrics()};
    if(!job)break;
    let receipt;
    try{receipt=await acquireRegionalReceipt(job,visitReviewedPage,transport,interpretWebsite);}
    catch{receipt={status:'failed',reason:'evidence_processing_failed'};}
    if(Buffer.byteLength(JSON.stringify(receipt))>28000)receipt={status:'held',reason:'receipt_requires_smaller_evidence_packet'};
    const item={lease:job.lease,receipt};
    await recordPending(item);
    const submitted=await submit(item,false);
    if(!submitted)return {stopped:true,metrics:finishMetrics()};
    if(submitted.checkpoint){
      finishMetrics();
      await client('heartbeat',{metrics});
      return {stopped:true,restartCheckpoint:true,metrics};
    }
  }

  finishMetrics();
  await client('heartbeat',{metrics});
  return {stopped:false,metrics};
}
