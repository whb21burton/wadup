import {parseArgs} from 'node:util';
import {DISCOVERY_SEARCHES_PER_SLOT, DISCOVERY_SLOT_MINUTES} from '../lib/google-discovery-plan.js';
import {summarizeGoogleUsage} from '../lib/google-sku-budget.js';

const scheduledLimit = 24 * 60 / DISCOVERY_SLOT_MINUTES * DISCOVERY_SEARCHES_PER_SLOT;

const {values} = parseArgs({
  options: {
    days: {type: 'string', default: '31'},
    posted: {type: 'string', default: '0'},
    pending: {type: 'string', default: '0'},
    'worker-used': {type: 'string', default: '0'},
    'daily-cap': {type: 'string', default: String(scheduledLimit)},
    'outage-days': {type: 'string', default: '0'},
    'stale-feed': {type: 'boolean'},
  },
});

function count(name, min, max) {
  const value = Number(values[name]);
  if (!/^\d+$/.test(values[name]) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error('--' + name + ' must be an integer from ' + min + ' to ' + max);
  }
  return value;
}

const days = count('days', 1, 31);
const posted = count('posted', 0, Number.MAX_SAFE_INTEGER);
const pending = count('pending', 0, Number.MAX_SAFE_INTEGER);
const workerUsed = count('worker-used', 0, Number.MAX_SAFE_INTEGER);
const dailyCap = count('daily-cap', 0, scheduledLimit);
const activeDays = days - count('outage-days', 0, days);
const sku = '99F9-A108-83A6';
const now = new Date();
const reports = values['stale-feed'] ? {} : {[sku]: {units: posted, coveredThrough: now.toISOString()}};
const budget = summarizeGoogleUsage(reports, {[sku]: pending}, now).find(item => item.id === sku);
const operationalCap = budget.freeCap - budget.reserve;
const capacity = Math.min(
  activeDays * dailyCap,
  budget.remaining ?? 0,
  Math.max(0, operationalCap - workerUsed),
);
const planningSearchesPerDay = activeDays ? capacity / activeDays : 0;

console.log(JSON.stringify({
  mode: 'Offline scenario with synthetic inputs. No real admission decision.',
  daysRemaining: days,
  activeDays,
  scheduledSearchesPer24Hours: scheduledLimit,
  dailyPlanningCap: dailyCap,
  monthlyFreeCap: budget.freeCap,
  reserve: budget.reserve,
  monthlyOperationalCap: operationalCap,
  samplePostedCalls: values['stale-feed'] ? null : posted,
  sampleOutstandingCalls: pending,
  sampleWorkerCallsAlreadyUsed: workerUsed,
  feedStatus: values['stale-feed'] ? 'missing or stale: blocked' : 'assumed fresh for simulation',
  simulatedSearchesRemainingThisMonth: capacity,
  averageSearchesPerActiveDay: Number(planningSearchesPerDay.toFixed(2)),
  candidateIdScenarios: [0.25, 1, 3].map(yieldPerSearch => ({
    assumedNewCandidateIdsPerSearch: yieldPerSearch,
    estimatedCandidateIdsPerActiveDay: Number((planningSearchesPerDay * yieldPerSearch).toFixed(2)),
    estimatedCandidateIdsThisMonth: Math.floor(capacity * yieldPerSearch),
  })),
  publishedVenues: 0,
}, null, 2));
