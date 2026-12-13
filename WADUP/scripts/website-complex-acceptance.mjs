import { isDeepStrictEqual } from 'node:util';
import { createWebsiteResearchSession } from './website-research-codex.mjs';

export const complexCapabilities = Object.freeze([
  'percentage_discount', 'monthly_recurrence', 'alternating_week', 'dated_showtime',
  'offsite_exclusion', 'individual_ticket_link',
]);

const seriesFields = ['title','kind','recurrence','days','start','end','monthOrdinals','anchorDate','anchorRequired','activityType','offerPrices','discounts','price','restrictions'];
const eventFields = ['title','date','time','endInstant','ticketUrl','status','price','restrictions'];

function canonical(value,key) {
  if (typeof value === 'string') {
    const text = value.trim().replace(/\s+/g,' ');
    // Compare typographic conjunctions without loosening dates, terms or URLs.
    if (key === 'title') return text.replace(/(?<=\p{L})\s*&\s*(?=\p{L})/gu,' and ').toLowerCase();
    if (key === 'restrictions') return text.toLowerCase();
    return text;
  }
  if (Array.isArray(value)) return value.map(item=>canonical(item,key)).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,canonical(item,key)]));
  return value;
}

function comparableRow(row) {
  const normalized = canonical(row);
  if (normalized.group === 'series' && normalized.days?.length===1 && normalized.title) {
    const weekday = normalized.title.match(/^(sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)\s+/);
    if (weekday?.[1].slice(0,3)===normalized.days[0]) {
      normalized.title = normalized.title.slice(weekday[0].length);
    }
  }
  return normalized;
}

function rows(findings) {
  return ['series','events','closedDays','cancellations'].flatMap(group =>
    (findings[group] ?? []).map(value => {
      const fields = group === 'series' ? seriesFields : group === 'events' ? eventFields :
        group === 'closedDays' ? ['day'] : ['title','date','time'];
      return comparableRow({group,...Object.fromEntries(fields.flatMap(key =>
        value[key] == null || Array.isArray(value[key]) && !value[key].length ? [] : [[key,value[key]]]
      ))});
    }));
}

function compare(result, expected) {
  const findings = result?.findings ?? {};
  const extras = rows(findings);
  const missing = [];
  for (const row of expected.map(comparableRow)) {
    const index = extras.findIndex(candidate => isDeepStrictEqual(candidate,row));
    if (index < 0) missing.push(row);
    else extras.splice(index,1);
  }
  const duplicates = findings.suppressedDuplicates ?? 0;
  const holds = findings.holds?.length ?? 0;
  const rejected = result?.rejected ?? [];
  const citations = result?.citations?.length ?? 0;
  return {missing,extras,duplicates,holds,rejected,citations,
    pass: Boolean(result && !missing.length && !extras.length && !duplicates && !holds && !rejected.length && citations >= expected.length)};
}

function makeOptions(fixture) {
  return {job:{role:'website_research',id:fixture.id},scope:fixture.scope,checkedOn:fixture.checkedOn,
    transport:{async visitor(_job,url) {
      const page = fixture.pages.find(item=>item.url===url);
      if (!page) return {status:'held',reason:'offline_page_unavailable'};
      if (page.access !== 'permitted' || typeof page.html !== 'string' || Buffer.byteLength(page.html) > 90_000) {
        return {status:'held',reason:'offline_evidence_unavailable'};
      }
      return {status:'permitted',html:page.html,links:page.links ?? [],branchVerified:page.branchVerified===true};
    }}};
}

async function controlFor(fixture, options) {
  const session = createWebsiteResearchSession(options);
  const home = await session.call('open_homepage');
  const pages = [home];
  if (fixture.control.detail) {
    const link = home.links?.find(item=>item.url===fixture.control.detail);
    if (link) pages.push(await session.call('follow_link',{linkId:link.id}));
  }
  function blocks(url,snippets) {
    const available = pages.find(page=>page.url===url)?.blocks ?? [];
    let position = -1;
    return snippets.map(snippet=>{
      position = available.findIndex((block,index)=>index>position && block.text===snippet);
      return available[position];
    });
  }
  // Check offsite negatives too. Omission cannot pass if the contrasting
  // location never reached the model's evidence.
  for (const {url,snippets} of fixture.control.required) {
    if (blocks(url,snippets).some(block=>!block)) return {failure:'collection',path:session.path()};
  }
  const proposals = [];
  for (const {url,snippets,observation} of fixture.control.proposals) {
    const cited = blocks(url,snippets);
    if (cited.some(block=>!block)) return {failure:'collection',path:session.path()};
    proposals.push({url,blockIds:cited.map(block=>block.id),excerpt:cited.map(block=>block.text).join(' '),observation});
  }
  await session.call('submit_findings',{proposals});
  const result = session.result();
  const score = compare(result,fixture.expected);
  const reasons = result.rejected.map(item=>item.reason);
  const negativeReasons = fixture.control.negativeReasons ?? [];
  const pass = !score.missing.length && !score.extras.length && !score.duplicates && !score.holds &&
    score.citations >= fixture.expected.length && isDeepStrictEqual(reasons,negativeReasons);
  return {failure:pass?null:'validation',score,path:session.path()};
}

export async function runComplexScheduleAcceptance(fixtures, execute) {
  const cases = [];
  if (!Array.isArray(fixtures) || fixtures.length > 24 || new Set(fixtures.map(fixture=>fixture.id)).size !== fixtures.length) {
    throw Error('Expected up to 24 unique offline acceptance cases');
  }
  for (const fixture of fixtures) {
    if (!complexCapabilities.includes(fixture.capability) || !fixture.expected.length || !fixture.control.required.length) {
      throw Error('Each case needs independent positive references and required evidence');
    }
    const options = makeOptions(fixture);
    const control = await controlFor(fixture,options);
    if (control.failure || !execute) {
      cases.push({id:fixture.id,capability:fixture.capability,source:fixture.source,
        status:control.failure ?? 'model_not_run',control});
      continue;
    }
    // The model receives only the ordinary venue metadata and scoped visitor.
    // Never pass the reference rows or reviewed control proposals to execute.
    const outcome = await execute(options);
    const score = compare(outcome.result,fixture.expected);
    const needed = new Set(fixture.control.required.map(item=>item.url));
    const modelCollected = [...needed].every(url=>outcome.path?.some(page=>
      page.url===url && page.status==='permitted' && page.evidenceBlocks>0));
    const corrections = outcome.citationFailures ?? [];
    const status = outcome.reason ? 'model_execution' : !modelCollected ? 'collection' :
      !score.pass || corrections.length ? 'model_reasoning' : 'pass';
    cases.push({id:fixture.id,capability:fixture.capability,source:fixture.source,status,
      path:outcome.path,executionReason:outcome.reason,score,corrections,usage:outcome.usage,elapsedMs:outcome.elapsedMs});
  }
  const coverage = Object.fromEntries(complexCapabilities.map(capability=>{
    const relevant = cases.filter(item=>item.capability===capability);
    return [capability,{cases:relevant.length,passed:relevant.filter(item=>item.status==='pass').length,
      retainedCases:relevant.filter(item=>item.source==='retained').length}];
  }));
  return {pass:cases.length>0 && cases.every(item=>item.status==='pass') &&
    Object.values(coverage).every(item=>item.cases>0),
    retainedCoverageComplete:Object.values(coverage).every(item=>item.retainedCases>0),coverage,cases};
}
