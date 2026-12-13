import {readFile,writeFile,rename,unlink,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {diagnosticRetentionPolicy} from './website-private-diagnostics.mjs';
import {pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {performance} from 'node:perf_hooks';
import {runManual} from './venue-research.mjs';
import {createReviewedTransport} from './regional-reviewed-transport.mjs';
import {workRegionalOnce} from './regional-evidence-worker.mjs';

const project='abershsbvasnmexgaeje';
const host='https://'+project+'.supabase.co';
const sourceActions={source_scope:'scope',source_plan:'plan',source_permit:'permit',source_result:'result'};
const sourceEndpoint=host+'/rest/v1/rpc/wadup_regional_source_worker';
const workerEndpoints={venue:host+'/rest/v1/rpc/wadup_research_worker',regional:host+'/rest/v1/rpc/wadup_regional_worker'};
const idPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const minimum={requests:0,acceptedBodyBytes:0,cpuMilliseconds:0,milliseconds:0,rssPeakSampleBytes:0};
const parse=async path=>JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''));
const optional=async path=>parse(path).catch(error=>{if(error.code==='ENOENT')return null;throw error;});

export function createWorkerClient({id,token,publishableKey,pipeline='venue',fetcher=fetch}){
  if(!Object.hasOwn(workerEndpoints,pipeline))throw Error('Choose a supported DEV worker pipeline');
  if(!idPattern.test(id||'')||!/^[A-Za-z0-9_-]{43}$/.test(token||'')||typeof publishableKey!=='string'||
     !/^(sb_publishable_|eyJ)/.test(publishableKey))throw Error('Missing narrowly scoped DEV worker configuration');
  if(!publishableKey.startsWith('sb_publishable_')){
    let role;
    try{role=JSON.parse(Buffer.from(publishableKey.split('.')[1],'base64url')).role;}catch{}
    if(role!=='anon')throw Error('Use only the public DEV project key');
  }
  return async(action,data={})=>{
    const sourceAction=pipeline==='regional'&&Object.hasOwn(sourceActions,action)?sourceActions[action]:null;
    const response=await fetcher(sourceAction?sourceEndpoint:workerEndpoints[pipeline],{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{'content-type':'application/json',apikey:publishableKey,'x-wadup-worker-token':token},
      body:JSON.stringify({p_device:id,p_action:sourceAction??action,p_data:data}),
    });
    if(!response.ok)throw Error('DEV worker '+action+' failed with HTTP '+response.status);
    return response.json();
  };
}

function addMetrics(a,b){
  for(const key of ['requests','acceptedBodyBytes','cpuMilliseconds','milliseconds'])a[key]+=(b[key]||0);
  a.rssPeakSampleBytes=Math.max(a.rssPeakSampleBytes,b.rssPeakSampleBytes||0);
}

export async function workOnce({mode,limit,client,readPending,recordPending,clearPending,report=async()=>{},fetcher=fetch}){
  if(!['supervised','scheduled'].includes(mode)||!Number.isInteger(limit)||limit<1||limit>500)throw Error('Choose a worker mode and a limit from 1 to 500');
  const metrics={...minimum,finished:0,failed:0,held:0};
  const cache={robots:new Map(),bodies:new Map()};
  const ledger={requests:[]};
  const started=performance.now();
  const auth=await client('heartbeat',{metrics});
  if(!auth.enabled||auth.mode!==mode)return {stopped:true,metrics};
  let batches=0;
  async function submit(receipt,recovered=false){
    const result=await client('finish',{results:receipt.results});
    if(result.stopped)return false;
    if(!result.expired&&!Number.isInteger(result.updated))throw Error('Unexpected receipt acknowledgement');
    addMetrics(metrics,receipt.metrics);
    metrics.finished+=result.updated??0;
    metrics.failed+=receipt.results.filter(x=>x.status==='failed').length;
    metrics.held+=receipt.results.filter(x=>x.status==='held').length;
    await report({receipt,result,recovered});
    await clearPending();
    return true;
  }
  const pending=await readPending();
  if(pending&&!await submit(pending,true))return {stopped:true,metrics};
  while(metrics.finished<limit){
    const lease=await client('claim',{size:Math.min(10,limit-metrics.finished)});
    if(lease.stopped)return {stopped:true,metrics};
    if(!lease.jobs?.length)break;
    let stopped=false;
    const receipt=await runManual(lease,{sources:lease.jobs.flatMap(job=>job.rules||[])},ledger,{
      fetcher,cache,
      permit:async({url,job,kind})=>{
        if(stopped)return null;
        const body={url,lease:job.lease,robots:kind==='robots'};
        let result=await client('permit',body);
        if(result.reason==='spacing'){await wait(850);result=await client('permit',body);}
        if(result.stopped)stopped=true;
        return result.allowed?{id:result.id}:{reason:result.reason||'worker stopped'};
      },
      afterRequest:async({id,outcome,bytes})=>{
        const result=await client('request_result',{id,outcome,bytes});
        if(result.stopped)stopped=true;
      },
    });
    await recordPending(receipt);
    if(stopped||!await submit(receipt))return {stopped:true,metrics};
    await client('heartbeat',{metrics});
    // Avoid indefinite empty/replayed claim loops when remote state changes.
    if(++batches>Math.ceil(limit/10)+5)throw Error('Worker has too many incomplete batches');
  }
  metrics.elapsedMilliseconds=Math.round(performance.now()-started);
  await client('heartbeat',{metrics});
  return {stopped:false,metrics};
}

async function main(){
  const [flag,workDir,maximum,checkpoint,...extra]=process.argv.slice(2);
  const mode={'--supervised':'supervised','--scheduled':'scheduled','--regional-supervised':'supervised','--regional-codex-attended':'supervised','--regional-responses-attended':'supervised'}[flag];
  const codexAttended=flag==='--regional-codex-attended';
  const responsesAttended=flag==='--regional-responses-attended';
  const attended=codexAttended||responsesAttended;
  const pipeline=attended||flag==='--regional-supervised'?'regional':'venue';
  const restartCheckpoint=checkpoint==='--restart-checkpoint'&&pipeline==='regional';
  const invalidOptions=responsesAttended?maximum!=='1'||!checkpoint||extra.length!==1
    :extra.length||(checkpoint&&!restartCheckpoint)||codexAttended&&maximum!==undefined&&maximum!=='1';
  if(!mode||!workDir||invalidOptions){
    throw Error('Use Start-WadupResearch.ps1 for available worker modes and enrollment');
  }
  const folder=resolve(workDir);
  const prefix=pipeline==='regional'?'regional-':'';
  const pending=resolve(folder,prefix+'unsent-receipt.json');
  const latest=resolve(folder,prefix+'last-worker-run.json');
  const archive=resolve(folder,prefix+'supervised-observations.jsonl');
  const secret={id:process.env.WADUP_RESEARCH_WORKER_ID,token:process.env.WADUP_RESEARCH_WORKER_TOKEN,
    publishableKey:process.env.WADUP_RESEARCH_PUBLIC_KEY};
  async function atomic(path,value){
    const temporary=path+'.tmp';
    await writeFile(temporary,JSON.stringify(value,null,2)+'\n');
    await rename(temporary,path);
  }
  const execute=pipeline==='regional'?workRegionalOnce:workOnce;
  const client=createWorkerClient({...secret,pipeline});
  const expandedWebsiteHtml=responsesAttended&&process.env.WADUP_APPROVED_EXPANDED_WEBSITE_HTML==='1';
  const transport=pipeline==='regional'?createReviewedTransport({client,expandedWebsiteHtml}):null;
  let interpretWebsite,ledger;
  try{
    if(codexAttended)interpretWebsite=(await import('./website-research-codex.mjs')).interpretWebsiteWithCodex;
    if(responsesAttended){
      const projectId=extra[0];
      const {openInferenceLedger}=await import('./website-inference-ledger.mjs');
      ledger=openInferenceLedger({path:checkpoint,projectId});
      const {createResponsesInterpreter,readProjectKey}=await import('./website-research-responses.mjs');
      const diagnosticPath=resolve(folder,'private-website-diagnostics.jsonl');
      const diagnosticFolderEntries=await readdir(folder,{withFileTypes:true});
      for(const entry of diagnosticFolderEntries){
        const expiry=entry.isFile()&&entry.name.match(/^private-website-evidence-(\d{13})-[\da-f-]{36}\.json$/i);
        if(expiry&&Number(expiry[1])<=Date.now())await unlink(resolve(folder,entry.name));
      }
      interpretWebsite=createResponsesInterpreter({apiKey:await readProjectKey(),projectId,ledger,
        diagnosticRetention:diagnosticRetentionPolicy(process.env.WADUP_WEBSITE_DIAGNOSTIC_RETENTION),
        recordDiagnostics:async ({privateEvidence,...summary})=>{
          if(privateEvidence?.attempts.length){
            const expiry=Date.parse(privateEvidence.expiresAt);
            const target=resolve(folder,'private-website-evidence-'+expiry+'-'+randomUUID()+'.json');
            await writeFile(target,JSON.stringify({packet:summary.packet,scope:summary.scope,...privateEvidence})+'\n',{flag:'wx',mode:0o600});
          }
          const retention=privateEvidence&&{omitted:privateEvidence.omitted,withheld:privateEvidence.withheld,stored:privateEvidence.attempts.length};
          await writeFile(diagnosticPath,JSON.stringify({...summary,retention})+'\n',{flag:'a',mode:0o600});
        },
        checkActive:async job=>{
        const authorization=await client('source_scope',{lease:job.lease});
        return authorization.allowed===true;
      }});
    }
    const result=await execute({
      mode,restartCheckpoint,limit:attended?1:maximum===undefined?(mode==='supervised'?100:500):Number(maximum),
      client,transport,interpretWebsite,checkAdmission:ledger?.check,
      readPending:()=>optional(pending),recordPending:receipt=>atomic(pending,receipt),
      clearPending:()=>unlink(pending).catch(error=>{if(error.code!=='ENOENT')throw error;}),
      // Durable evidence is stored server-side. The supervised audit also keeps a local copy.
      report:mode==='supervised'?entry=>writeFile(archive,JSON.stringify(entry)+'\n',{flag:'a'}):undefined,
    });
    await atomic(latest,result);
    console.log(JSON.stringify(result,null,2));
  }finally{ledger?.close();}
}

mainIfDirect();
function mainIfDirect(){
  if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
    main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
