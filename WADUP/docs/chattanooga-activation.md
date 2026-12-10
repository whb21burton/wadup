# Chattanooga activation checklist

## Current state and ledger

Manage supervised work only through the existing Command Center and mini-PC worker. The packaged worker accepts explicitly registered source scopes and a server reservation for each robots or public document request. It never forwards device credentials to source sites, refuses redirects, checks robots, and bounds response size and duration. The Manager can enqueue due daily Dunlap calendar and weekly Cleveland maintenance jobs on a supervised invocation. It plans at most two due sources per invocation and advances each cadence once without backfilling old intervals. The enabled territory, role, device and supervised window are rechecked server-side. The source scopes are private and there is no unattended trigger.

The ledger is bucketed by midnight in `America/New_York`. Records are kept. The next bucket shown during this check started at 05:00 UTC on the next Eastern date, and summer rollover is 04:00 UTC. A new lease consumes a claim even if the attempt is held, fails, or performs no external requests. Recovering an active lease or replaying a recorded receipt uses no new claim. A newly leased retry consumes another claim. The same Eastern-day allocator sums legacy and regional leases.

The current bucket contains 100 earlier scoped-device claims, completed 4, failed 6, held 90. They ran from approximately 1:29:54 to 1:30:24 p.m. Eastern. The existing limit is now 12. The data confirms the historical run size and today's limit; it does not retain the configuration history needed to attribute the earlier higher allowance. The public HTTP ledger separately recorded 32 reservations, 28 successful reads, and 2,013,616 accepted body bytes from the earlier supervised run. Neither internal claims nor public HTTP reservations are Google Maps or other metered API usage. This change made no paid provider requests and did not clear or increase any limit.

## Candidate dispositions

| Candidate | Decision |
| --- | --- |
| [Avondale Park](https://chattanooga.gov/things-to-do/parks/parks-directory) | Skip the standalone listing. The city directory confirms a neighborhood park, without a distinct activity case in the evidence reviewed. |
| [Harris Park](https://dunlaptn.gov/) | Skip the standalone listing. Verify and list qualifying events separately, using the event's own address and venue evidence. |
| [Fletcher Park](https://visitclevelandtn.com/things-to-see-and-do/scenic-adventures/greenways/) | Eligible for Hiking Trail consideration on the evidence of a five-mile public walking trail. Confirm current trailhead access, exact coordinates, source reuse and aliases before any import. |
| [Church Street Deli](https://www.churchstreet-deli.com/about) | Eligible local Restaurant candidate at 191 Church Street NE, Cleveland. The official history establishes its opening on February 18, 2026. Complete coordinate and identity checks before import. |

No candidates were imported. No chain status was inferred from a park or event listing.

## Proposed Chattanooga operating plan

- After explicit activation approval, propose daily local-event collection at 9 a.m. Eastern and weekly maintenance Mondays at 9:30 a.m. Eastern. During the supervised pilot, launch the existing worker manually. Schedule no Windows task yet.
- Keep the existing ceiling of 12 combined claims/day. The two initial recurring sources require 31 daily and at most 5 weekly root jobs in a 31-day month. Category and schedule handoffs and retries count separately. Start with one worker process and one regional lease at a time.
- A fully used month would allow at most 372 internal claims and 744 public HTTP reservations under the current limits. The two initial sources plan about 103 public reads per 31-day month at three per daily event run and two per weekly maintenance run. The default transport uses no paid API keys and projects $0 in incremental metered API spend. The actual workload rate, cloud quotas and operating cost must be verified before activation.
- Use the existing Windows PC, Node and protected state directory. Prior simulation sampled about 43 MiB RSS. Leave at least 512 MiB available during the initial supervised window and measure actual worker CPU, peak memory and elapsed time. Do not extrapolate simulated processing to live fetching.
- Enforced stops include worker OFF, expired or revoked device credentials, the supervised-window deadline, paused roles or territory, daily and domain limits, stale or missing lease, disallowed sources, robots refusal, oversized body and request timeout. Block or defer unavailable evidence. Do not publish complex or conflicting findings automatically.

## Tests at the participation boundary

1. After a new Eastern-day bucket has headroom, open dev.wadup.app on the mini PC. Sign in with the existing DEV super-admin account through the usual flow, then open Admin → Agent Command Center. Navigate to Training Center and return to Chain Management. On iPhone, sign into the same DEV account and review those same pages. No privilege change is needed.
2. Use the existing approved supervised device workflow and short expiration window. Resume only Chattanooga and the two pilot assignments for the duration of the test. From the WADUP folder, run `node scripts/venue-research-worker.mjs --regional-supervised PRIVATE_STATE_DIR 12` in the existing protected current-user worker directory.
3. With the rehearsal operator, interrupt a job after its receipt is staged. Save your work and choose Windows Start → Power → Restart. After signing back into Windows, rerun the same command with the same protected state directory and a still-valid supervised credential.
4. Verify the receipt is replayed once, its handoff is not duplicated, and the staged receipt clears only after acknowledgement. Record actual CPU and memory. Use Emergency Stop, verify the next claim or source reservation is denied, then return worker and territory to OFF/paused. Existing verified visuals, rankings and production remain unchanged.

## Knoxville proposal

Keep Knoxville as a planning-only next territory. A provisional half-open footprint is longitude [-84.35, -83.15), latitude [35.45, 36.45), sharing Chattanooga's eastern edge where latitude ranges meet. The draft covers Knoxville and nearby Oak Ridge and Maryville. Confirm advisory boundaries, timezone, rural representation and overlap before registering anything. Candidate sources for later review are [Knoxville Open Data](https://www.knoxvilletn.gov/279/Open-Data), [KGIS](https://www.kgis.org/) and the [city calendar](https://www.knoxvilletn.gov/1279/Calendar). No source import, Knoxville agent creation, bulk discovery or scheduling was initiated.
