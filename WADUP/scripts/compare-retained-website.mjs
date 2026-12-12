import { readFile, stat } from 'node:fs/promises';
import { model, comparisonModel, openInferenceLedger } from './website-inference-ledger.mjs';
import { createResponsesInterpreter, readProjectKey } from './website-research-responses.mjs';

const [path,ledgerPath,projectId,...extra]=process.argv.slice(2);
if(!path||!ledgerPath||!projectId||extra.length||(await stat(path)).size>1_000_000)throw Error('Use a bounded retained evidence file');
const baseline=JSON.parse(await readFile(path,'utf8'));
const url='https://www.ruddlesbreadandbook.com/';
// This comparison concerns the observed Ruddle failure. Accept only that
// reviewed source and the retained public excerpt, never a URL to retrieve.
const pack=(Array.isArray(baseline)?baseline:baseline.cases??[]).find(item=>item.venue?.id==='ruddle');
const document=pack?.documents?.find(item=>item.url===url&&item.access==='permitted'&&item.format==='html');
if(!document||typeof document.body!=='string'||document.body.length>16_000)throw Error('The permitted Ruddle comparison excerpt is missing');
const scope={id:'retained-ruddle',label:"Ruddle's Bread & Book",url,origin:new URL(url).origin,time_zone:'America/New_York'};
const transport={visitor:async(_job,requested)=>{
  if(requested!==url)throw Error('Comparison is read-only retained evidence');
  return {status:'permitted',links:[],html:document.body};
}};
const apiKey=await readProjectKey();
const ledger=openInferenceLedger({path:ledgerPath,projectId});
try{
  for(const chosenModel of [model,comparisonModel]){
    const execute=createResponsesInterpreter({apiKey,projectId,ledger,checkActive:async()=>true,retainedComparison:true,chosenModel});
    const run=await execute({job:{role:'website_research'},scope,transport,checkedOn:'2026-12-12'});
    const result=run.result?.findings;
    console.log(JSON.stringify({model:chosenModel,reason:run.reason,providerRejection:run.providerRejection,usage:run.usage,
      elapsedMs:run.elapsedMs,hours:result?.series.filter(row=>row.kind==='business_hours').map(({days,start,end})=>({days,start,end})),
      activities:result?.series.filter(row=>row.kind!=='business_hours').map(({title,kind,days,start,end})=>({title,kind,days,start,end})),
      closures:result?.closedDays.map(row=>row.day),events:result?.events.length,duplicates:result?.suppressedDuplicates,
      citations:run.result?.citations.length,rejected:run.result?.rejected,corrections:run.citationFailures}));
    if(!run.result)break;
  }
}finally{ledger.close();}
