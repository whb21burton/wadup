// This probe uses only BigQuery metadata and bounded table browsing.
import {spawnSync} from 'node:child_process';

function read(command, args) {
  const result = spawnSync('bq', ['--location=US', '--format=json', ...command, ...args], {
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 65536,
  });
  if (result.error || result.status !== 0) {
    throw new Error('The billing export table or its read-only permissions could not be verified.');
  }
  return JSON.parse(result.stdout);
}

try {
  const project = process.env.GOOGLE_USAGE_EXPORT_PROJECT;
  const account = process.env.GOOGLE_USAGE_BILLING_ACCOUNT;
  if (project !== 'project-24f94cff-cf36-4269-940' || !/^[A-Z0-9]{6}(?:-[A-Z0-9]{6}){2}$/.test(account ?? '')) {
    throw new Error('The expected WADUP export project and billing account are required.');
  }
  const table = project + ':wadup_billing.gcp_billing_export_v1_' + account.replaceAll('-', '_');
  const metadata = read(['show'], [table]);
  const age = Date.now() - Number(metadata.lastModifiedTime);
  const rowCount = Number(metadata.numRows);
  const bytes = Number(metadata.numTotalLogicalBytes ?? metadata.numBytes);
  if (metadata.type !== 'TABLE' || metadata.location !== 'US' ||
      !Number.isSafeInteger(rowCount) || rowCount < 1 ||
      !Number.isSafeInteger(bytes) || bytes < 1 || bytes >= 2 ** 30 ||
      !Number.isFinite(age) || age < 0 || age >= 24 * 60 * 60 * 1000) {
    throw new Error('The existing US export is empty, stale, or above the 1 GiB monitoring threshold.');
  }
  const sample = read(['head', '--max_rows=1', '--selected_fields=export_time,sku,usage,cost'], [table]);
  if (!Array.isArray(sample) || sample.length !== 1 || !sample[0]?.export_time) {
    throw new Error('The bounded read did not return one export row.');
  }
  // A public workflow exposes status only. A one-row probe does not establish monthly usage.
  console.log('The populated export passed the metadata threshold and one-row read.');
} catch (error) {
  console.error(error instanceof SyntaxError ? 'BigQuery returned unexpected data.' : error.message);
  process.exitCode = 1;
}
