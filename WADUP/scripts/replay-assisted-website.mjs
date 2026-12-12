import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {researchWebsite} from '../lib/website-research.js';
import {reviewAssistedWebsiteProposals} from '../lib/assisted-website-research.js';

const args = process.argv.slice(2);
if (args.length !== 3) throw Error('Usage: node scripts/replay-assisted-website.mjs EVIDENCE PROPOSALS REFERENCES');
const [evidence, proposals, references] = await Promise.all(args.map(async path => JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''))));
const key = values => JSON.stringify(values);
const slots = result => [
  ...result.events.map(row => key(['event',row.title,row.date,row.time,row.endInstant])),
  ...result.series.map(row => key(['series',row.title,row.kind,row.days,row.start,row.end])),
  ...result.closedDays.map(row => key(['closed',row.day])),
];
function score(result, expected) {
  const observed=slots(result);
  const expectedSlots=new Set(expected.map(key));
  if (expectedSlots.size!==expected.length) throw Error('Duplicate reference');
  const unique=new Set(observed);
  const matched=[...unique].filter(slot=>expectedSlots.has(slot)).length;
  return {expected:expectedSlots.size,matched,missed:expectedSlots.size-matched,
    unsupported:[...unique].filter(slot=>!expectedSlots.has(slot)).length,
    duplicates:observed.length-unique.size,suppressedDuplicates:result.suppressedDuplicates,
    recall:expectedSlots.size?matched/expectedSlots.size:null,precision:unique.size?matched/unique.size:null};
}
function measured(run) {
  const cpu=process.cpuUsage(),start=performance.now();
  const value=run(),used=process.cpuUsage(cpu);
  return {value,wallMs:performance.now()-start,cpuMs:(used.system+used.user)/1000};
}
for (const item of evidence) {
  const baseline=measured(()=>researchWebsite(item));
  const assisted=measured(()=>reviewAssistedWebsiteProposals({...item,proposals:proposals[item.venue.id]}));
  console.log(JSON.stringify({case:item.venue.id,sourceMode:item.sourceMode,
    baseline:{...score(baseline.value,references[item.venue.id]),wallMs:baseline.wallMs,cpuMs:baseline.cpuMs},
    assisted:{...score(assisted.value.findings,references[item.venue.id]),wallMs:assisted.wallMs,cpuMs:assisted.cpuMs,
      rejected:assisted.value.rejected.length,citations:assisted.value.citations.length,holds:assisted.value.findings.holds.length}}));
}
console.log(JSON.stringify({peakRssBytes:process.resourceUsage().maxRSS*1024,networkRequests:0}));
