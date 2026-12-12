import { randomUUID } from 'node:crypto';
import { openSync, closeSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

export const model='gpt-6-luna';
export const comparisonModel='gpt-6.2-sol';
export const comparisonInputLimit=16_384;
export const maximumOutputTokens=4096;
// Integer nanodollars. Reserve above the documented maximum 1.05M input
// tokens at long-context cache-write rates plus all capped output tokens.
const ceiling=2_000_000_000;
// Sol is restricted to the measured short-context comparison. $0.15 covers
// 16,384 input tokens at the $5/M maximum cache-write rate plus 4,096 output
// tokens at $10/M, with margin. The live worker remains pinned to Luna.
const reservations=Object.freeze({[model]:300_000_000,[comparisonModel]:150_000_000});
const expires=Date.parse('2027-01-09T00:00:00Z');

export function estimateInferenceUsage(usage,chosenModel=model){
  if(!Object.hasOwn(reservations,chosenModel))throw Error('Unknown inference model');
  const input=usage?.input_tokens, output=usage?.output_tokens;
  const cached=usage?.input_tokens_details?.cached_tokens??0;
  const written=usage?.input_tokens_details?.cache_write_tokens??0;
  const reasoning=usage?.output_tokens_details?.reasoning_tokens??0;
  if(![input,output,cached,written,reasoning].every(n=>Number.isSafeInteger(n)&&n>=0)||
     cached+written>input||reasoning>output||input>1_050_000||output>maximumOutputTokens)throw Error('Invalid provider usage');
  if(chosenModel===comparisonModel){
    if(input>comparisonInputLimit)throw Error('Sol exceeded its counted input bound');
    return {input,output,cached,written,reasoning,estimatedNanoUsd:(input-cached-written)*2000+cached*100+written*2500+output*10000};
  }
  const long=input>272_000;
  return {input,output,cached,written,reasoning,
    estimatedNanoUsd:(input-cached-written)*(long?200:100)+cached*(long?20:10)+written*(long?250:125)+output*(long?750:500)};
}

export function openInferenceLedger({path,projectId,initialize=false,now=Date.now}){
  if(!/^proj_[A-Za-z0-9_-]{8,}$/.test(projectId??''))throw Error('A dedicated OpenAI project ID is required');
  if(initialize)closeSync(openSync(path,'wx',0o600));
  if(!existsSync(path))throw Error('Inference ledger is missing. Stop and reconcile before continuing.');
  const db=new DatabaseSync(path);
  try{
    db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
    if(initialize){
      db.exec(`begin immediate;
        create table policy (project text not null) strict;
        create table calls (id text primary key, held integer not null, reserved_at integer not null,
          settled integer, usage_json text) strict;`);
      db.prepare('insert into policy values (?)').run(projectId);
      db.exec('commit;');
    }
    if(db.prepare('select project from policy').get()?.project!==projectId)throw Error('Inference ledger is bound to another project');
  }catch(error){db.close();throw error;}

  const totals=db.prepare(`select coalesce(sum(settled),0) spent, count(*) filter(where settled is null) unsettled
    from calls`);
  function check(chosenModel=model){
    if(!Object.hasOwn(reservations,chosenModel))throw Error('Unknown inference model');
    const reservation=reservations[chosenModel];
    // Include time for an in-flight request before the grant cutoff.
    if(now()+120_000>=expires)return 'grant_window_closed';
    const {spent,unsettled}=totals.get();
    if(unsettled)return 'unreconciled_inference_request';
    if(spent+reservation>ceiling)return 'inference_budget_exhausted';
    return null;
  }
  return {
    check,
    reserve(chosenModel=model){
      db.exec('begin immediate;');
      try{
        const blocked=check(chosenModel);
        if(blocked){db.exec('rollBack;');return {blocked};}
        const id=randomUUID();
        db.prepare('insert into calls (id,held,reserved_at) values (?,?,?)').run(id,reservations[chosenModel],now());
        db.exec('commit;');
        return {id};
      }catch(error){db.exec('rollback;');throw error;}
    },
    settle(id,usage,chosenModel=model){
      const measured=estimateInferenceUsage(usage,chosenModel);
      const result=db.prepare('update calls set settled=?,usage_json=? where id=? and settled is null and held=? and held>=?')
        .run(measured.estimatedNanoUsd,JSON.stringify({...measured,model:chosenModel}),id,reservations[chosenModel],measured.estimatedNanoUsd);
      if(result.changes!==1)throw Error('Inference reservation could not be reconciled');
      return measured;
    },
    accountForRejectedRequest(id){
      if(!/^[0-9a-f-]{36}$/i.test(id??''))throw Error('Supply the reservation ID for the observed HTTP 400');
      const result=db.prepare('update calls set settled=held, usage_json=? where id=? and settled is null')
        .run(JSON.stringify({accounting:'full_reserve_consumed',observedHttpStatus:400}),id);
      if(result.changes!==1)throw Error('No matching unresolved reservation');
    },
    close(){db.close();},
  };
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [flag,path,projectId,...extra]=process.argv.slice(2);
  if(flag==='--account-http-400'&&path&&projectId&&extra.length===1){
    const ledger=openInferenceLedger({path,projectId});
    try{ledger.accountForRejectedRequest(extra[0]);}finally{ledger.close();}
  }else{
    if(flag!=='--initialize'||!path||!projectId||extra.length)throw Error('Use the local credential enrollment launcher');
    openInferenceLedger({path,projectId,initialize:true}).close();
  }
}
