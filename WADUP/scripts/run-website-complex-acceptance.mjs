import { readFile, stat } from 'node:fs/promises';
import { runComplexScheduleAcceptance } from './website-complex-acceptance.mjs';

const [pack, mode, ledgerPath, projectId, ...extra] = process.argv.slice(2);
if (!pack || extra.length || (mode === '--luna' ? !ledgerPath || !projectId : mode !== undefined)
    || (await stat(pack)).size > 1_000_000) {
  throw Error('Use a bounded private acceptance pack, optionally with --luna LEDGER_PATH PROJECT_ID');
}
const fixtures = JSON.parse(await readFile(pack,'utf8'));
let ledger, execute;
try {
  if (mode === '--luna') {
    const preflight = await runComplexScheduleAcceptance(fixtures);
    if (preflight.cases.some(item=>item.status!=='model_not_run') ||
        Object.values(preflight.coverage).some(value=>value.retainedCases===0)) {
      throw Error('Complete the retained evidence and validation controls before authorizing Luna inference');
    }
    if (!Array.isArray(fixtures) || fixtures.some(item=>item.retention?.reuse !== 'private_inference' ||
        !Number.isFinite(Date.parse(item.retention?.expiresAt)) || Date.parse(item.retention.expiresAt)<=Date.now())) {
      throw Error('Private inference requires current permissions for every evidence case');
    }
    const { openInferenceLedger } = await import('./website-inference-ledger.mjs');
    const { createResponsesInterpreter, readProjectKey } = await import('./website-research-responses.mjs');
    ledger = openInferenceLedger({path:ledgerPath,projectId});
    execute = createResponsesInterpreter({apiKey:await readProjectKey(),projectId,ledger,checkActive:async()=>!ledger.check()});
  }
  const result = await runComplexScheduleAcceptance(fixtures,execute);
  // The console gets only scores and reason codes. The answers, captured text,
  // proposals and ticket URLs remain in the operator's private pack.
  console.log(JSON.stringify({pass:result.pass,coverage:result.coverage,cases:result.cases.map(item=>({
    id:item.id,status:item.status,rejected:(item.score ?? item.control?.score)?.rejected.map(entry=>entry.reason),
    missed:(item.score ?? item.control?.score)?.missing.length,
    extra:(item.score ?? item.control?.score)?.extras.length,corrections:item.corrections?.map(entry=>entry.reason),
    duplicates:(item.score ?? item.control?.score)?.duplicates,reason:item.executionReason,usage:item.usage,
  }))},null,2));
  process.exitCode = result.pass ? 0 : 1;
} finally {
  ledger?.close();
}
