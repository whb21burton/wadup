import { readFile, stat, writeFile } from 'node:fs/promises';
import { model } from './website-inference-ledger.mjs';
import { runComplexScheduleAcceptance } from './website-complex-acceptance.mjs';
import { diagnosticRetentionPolicy } from './website-private-diagnostics.mjs';

const [pack, mode, ledgerPath, projectId, caseId, ...extra] = process.argv.slice(2);
if (!pack || extra.length || (mode === '--luna' ? !ledgerPath || !projectId : mode !== undefined)
    || (await stat(pack)).size > 1_000_000) {
  throw Error('Use a bounded private acceptance pack, optionally with --luna LEDGER_PATH PROJECT_ID [CASE_ID]');
}
const all = JSON.parse(await readFile(pack,'utf8'));
if (!Array.isArray(all)) throw Error('Expected a private acceptance case list');
const fixtures = caseId ? all.filter(item=>item.id===caseId) : all;
if (!fixtures.length) throw Error('No requested acceptance cases');
let ledger, execute;
const diagnostics = [];
try {
  if (mode === '--luna') {
    const preflight = await runComplexScheduleAcceptance(fixtures);
    if (preflight.cases.some(item=>item.status!=='model_not_run')) {
      throw Error('Complete the evidence and validation controls for the requested cases before authorizing Luna inference');
    }
    if (fixtures.some(item=>item.retention?.reuse !== 'private_inference' || !item.retention?.review?.trim() ||
        !Number.isFinite(Date.parse(item.retention.expiresAt)) || Date.parse(item.retention.expiresAt)<=Date.now())) {
      throw Error('Private inference requires current permissions for every evidence case');
    }
    const { openInferenceLedger } = await import('./website-inference-ledger.mjs');
    const { createResponsesInterpreter, readProjectKey } = await import('./website-research-responses.mjs');
    ledger = openInferenceLedger({path:ledgerPath,projectId});
    const secret = await readProjectKey();
    const byId = new Map(fixtures.map(fixture=>[fixture.id,fixture]));
    execute = async options => {
      const fixture = byId.get(options.job.id);
      const diagnosticRetention = diagnosticRetentionPolicy(JSON.stringify({
        review:fixture.retention.review,expiresAt:fixture.retention.expiresAt,urls:fixture.pages.map(page=>page.url),
      }));
      return createResponsesInterpreter({apiKey:secret,projectId,ledger,checkActive:async()=>true,
        recordDiagnostics:async entry=>{ diagnostics.push(entry); },diagnosticRetention})(options);
    };
  }
  const result = await runComplexScheduleAcceptance(fixtures,execute);
  // The console gets scores and reason codes only.
  const report = {model:execute?model:null,pass:result.pass,retainedCoverageComplete:result.retainedCoverageComplete,
    coverage:result.coverage,cases:result.cases.map(item=>({
      id:item.id,source:item.source,status:item.status,rejected:(item.score ?? item.control?.score)?.rejected.map(entry=>entry.reason),
      missed:(item.score ?? item.control?.score)?.missing.length,
      extra:(item.score ?? item.control?.score)?.extras.length,corrections:item.corrections?.map(entry=>entry.reason),
      duplicates:(item.score ?? item.control?.score)?.duplicates,reason:item.executionReason,usage:item.usage,elapsedMs:item.elapsedMs,
    }))};
  if (process.env.WADUP_OFFLINE_ACCEPTANCE_REPORT) {
    await writeFile(process.env.WADUP_OFFLINE_ACCEPTANCE_REPORT,JSON.stringify({report,result,diagnostics},null,2)+'\n',
      {flag:'wx',mode:0o600});
  }
  console.log(JSON.stringify(report,null,2));
  process.exitCode = result.pass || caseId && result.cases.every(item=>item.status==='pass') ? 0 : 1;
} finally {
  ledger?.close();
}
