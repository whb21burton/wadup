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
2. Use the supervised dispatch and checkpoint procedure below once a new Eastern ledger bucket has headroom.

## Knoxville proposal

Keep Knoxville as a planning-only next territory. A provisional half-open footprint is longitude [-84.35, -83.15), latitude [35.45, 36.45), sharing Chattanooga's eastern edge where latitude ranges meet. The draft covers Knoxville and nearby Oak Ridge and Maryville. Confirm advisory boundaries, timezone, rural representation and overlap before registering anything. Candidate sources for later review are [Knoxville Open Data](https://www.knoxvilletn.gov/279/Open-Data), [KGIS](https://www.kgis.org/) and the [city calendar](https://www.knoxvilletn.gov/1279/Calendar). No source import, Knoxville agent creation, bulk discovery or scheduling was initiated.

## Supervised seven-day pilot

Use seven consecutive Eastern dates after approval. Start each session manually and keep evidence private. Use the current 12 combined claims per Eastern day. The configured choices are 12, 50, 100, 250 and 500. Changing the claim tier has no effect on public HTTP ceilings, provider quotas, or inference spending. Existing live settings are 24 shared public website reservations per day and three per domain per day, across both worker paths. Keep the existing per-domain request spacing. A public reservation counts even if the source refuses access. Reaching a ceiling stops new work in that budget.

| Resource | Pilot control and measurement |
| --- | --- |
| Internal leases | 12 per Eastern day across legacy and regional workflows. Log new leases, recovered leases, receipt replays and exhausted-claim blocks. |
| Public website HTTP | At most 24 reservations/day and three/domain/day. Record reservations, successful reads, accepted bytes, status, and policy/robots or cap denials. |
| Metered external APIs | Zero authorized worker requests and $0 authorized incremental spending. Reconcile provider usage with the existing monitoring dashboard. Keep any blocked provider attempt distinct from a billed request. |
| AI inference | No inference endpoint configured for the pilot. Record zero actual calls, tokens and cost when confirmed. A future inference budget needs independent model, token and spend limits. |
| Mini PC | One manual worker process and one active regional lease. Record elapsed time, CPU time, peak RSS and concurrent leases. Consider separate process-level CPU/RSS enforcement before any unattended approval. |

The Manager schedules eligible daily local events and weekly maintenance. The regional allocator takes the oldest work overdue by at least 24 hours first. Among newer work it favors schedule and categorization handoffs, then local events, website research, maintenance and venue discovery. Rural sources take priority within the same role and age group. When a role fails, preserve the receipt and use the existing bounded retry and lease recovery. Record leftovers at the end of each day to evaluate whether the priorities give all six roles meaningful capacity.

During days 1–2, complete one live hosted dispatch and the restart and stop checks. During days 3–6, rotate through Chattanooga, Cleveland and Dunlap and exercise all six roles with the Manager. Use at least one unfamiliar embedded calendar and one image-only flyer with independently recorded expected dates, times and links. On day 7, reconcile unique findings and costs. The full-week ceilings are 84 leases and 168 public reservations, with zero authorized metered API or inference requests.

Record one row per day and territory area with the following fields.

- Unique candidate venues, verified and held venues, unique official websites verified, and recurring schedules or dated showtimes found and updated. Separate findings from any publication.
- Unique local events, categorized events, delegated schedules, completed handoffs out of eligible handoffs, and source coverage by city and rural area.
- Exact-field matches, expected items missed, unsupported items and duplicates against the reviewed bounded schedule. Count inaccessible or restricted sources and unverified publication dates separately.
- Claims, replays, public reservations, allowed reads, bytes, provider calls, invoice or monitoring evidence, CPU time, peak RSS, duration, held findings, failures and retries by reason.

## Final activation gates

- Live scoped dispatch after Eastern rollover, all six role handoffs, Manager cadence, hard claim and HTTP limits, unknown or revoked credential denial, emergency stop and restart recovery checked.
- Signed-in desktop and physical iPhone reviews of the Command Center, Training Center, Chain Management, coverage, queue and category approvals complete.
- Unfamiliar embedded and flyer evidence evaluated against expected results. Conflicts held, owner corrections intact and no unverified publication or automatic Hot Deal approval.
- Seven-day measurements and workload fairness reviewed. Metered and inference exposure reconciled at zero, realistic resource envelope measured, DEV credentials short-lived and rollback available.
- William explicitly approves unattended Chattanooga operation and its operating limits. Keep discovery outside Chattanooga disabled pending separate approval.

## December 10 candidate and source checks

- [Church Street Deli](https://www.churchstreet-deli.com/contact) and [MainStreet Cleveland](https://msctn.org/?page_id=1940) agree on the independent Cleveland restaurant and its address at 191 Church St NE. The venue homepage hero and contact page disagree on the closing hour. Hold the hours. Use the [Cleveland GIS address source](https://gis-arc.clevelandtn.gov/index.html) or the business to verify the exact entrance and source reuse before inserting a marker.
- [PDGA](https://www.pdga.com/course-directory/course/fletcher-park) verifies the permanent, publicly accessible Fletcher Park disc golf course with 18 holes and an entrance address of 121 Stonewood Drive. [Visit Cleveland](https://visitclevelandtn.com/things-to-see-and-do/business-directory/11836/cleveland-disc-golf/) independently confirms the course. The park's walking trails and the course may need distinct pins. Existing Disc Golf is the clearest eligibility basis for the course. Hold a standalone park listing and verify the exact course entrance from a permitted coordinate source before any import.
- The [Headliner embed](https://headliner.guide/chattanooga/feeds) rendered six showtimes. Three of the [Chattanooga Ballet's four Nutcracker performances](https://www.chaballet.org/tickets) matched the embed, including separate December 12 matinee and evening shows. The December 13 matinee was outside the six-row preview. Bounded recall for this production was 3/4 with zero duplicate or incorrect Nutcracker rows observed. Use the organizer and each showtime's official booking link for completeness. Other rows in the embed were outside this comparison.
- The [City of Dunlap flyer](https://dunlaptn.gov/wp-content/uploads/2026/11/arthur-christmas.png) identified Arthur Christmas, Harris Park, December 5, 2026 and the sequence after the parade. The [municipal page](https://dunlaptn.gov/) provides 4:30 p.m. for the parade only. Leave screening start time, pricing and ticket link unset. The event has passed. Retain this as an evaluation case without copying the flyer into WADUP.
- These were supervised browser observations. The packaged worker still needs separate live evaluation for autonomous rendering, image-text acquisition and calendar completeness.

## First hosted dispatch and Windows restart checkpoint

Before opening a window, confirm the new Eastern bucket has headroom, DEV remains on the 12-claim tier, automatic public fact publication is off, and there is no other worker running. Use Venue Research → Mini-PC worker for the existing two-hour supervised window and 24-hour device credential. Keep the credential in the protected current-user context. The same device ID, token and state directory are needed across the restart. A replacement device cannot replay the prior device's receipt.

- Resume the scoped Chattanooga roles for this run. Let the Manager plan its due daily Dunlap Chamber calendar and weekly Church Street Deli maintenance sources. Use the Command Center's evidence queue to add a private Puckett's job with the payload below. Verify the role and proof sources before opening the supervised session.
- The first live launch from the repository's WADUP directory uses `node scripts/venue-research-worker.mjs --regional-supervised "<private state directory>" 1 --restart-checkpoint`.
- Request the physical restart only when the process has exited, its JSON result shows `restartCheckpoint: true`, and DEV has recorded the lease exactly once while `regional-unsent-receipt.json` still exists locally. Save other work, choose Windows Start → Power → Restart, and sign in to the same Windows account. Resume promptly within the existing supervised window. Restore the same credential through the local protected setup, never through chat or source URLs.
- Replay with `node scripts/venue-research-worker.mjs --regional-supervised "<private state directory>" 1`. Confirm `metrics.recovered=1`, the acknowledgement says `replayed: true` in the private observations file, and the pending spool clears. Comparing before and after, expect zero new claims, zero new site requests and no duplicate handoff for the replay. A restarted process gets its own CPU, elapsed and peak RSS measurements.
- Run the remaining roles with the available daily claims. Use Emergency stop in Venue Research and verify a subsequent supervised launch stops at heartbeat without a new claim or website reservation. Restore roles to paused, verify worker OFF and revoke the test credential.

Private website job

```json
{
  "area": "chattanooga",
  "subject": "Puckett’s Chattanooga live music",
  "sourceUrl": "https://www.puckettsrestaurant.com/chattanooga",
  "role": "website_research",
  "inputs": {
    "website_research": { "sourceScope": "pucketts-chattanooga" }
  }
}
```

Preflight confirmed three configured fresh-source scopes. Venue Discovery does not yet have a packaged live scope. Categorization needs a supported evidence input and Manager-created calendar jobs currently place those handoffs on hold if their inputs are absent. Church Street Deli's live maintenance path checks an already-known opening, so that result is a freshness check rather than a new business discovery. Keep these limitations explicit in the role-by-role scorecard. The [Dunlap Chamber directory](https://www.sequatchie.com/directory/) offers rural leads to reconcile against DEV and official business sources. Directory membership alone cannot confirm eligibility, operating status, chain status or permission to republish.

For the Website Research Agent, use [Puckett’s Chattanooga branch](https://www.puckettsrestaurant.com/chattanooga) as the starting point and its [full music calendar](https://www.puckettsrestaurant.com/chattanooga/music) as the held-out reference. The December 11–27 reference includes Jason Lyles Duo, Justin & Tab, The Briars, Jessamyn Rains, and Josh Driver. Compare the five individual dates and the shown 7:30–9 p.m. Eastern time windows. A branch summary and full calendar may repeat the same performer and showtime. Capture a proposed reusable lesson to prefer the date and time in the event block over a heading suffix and collapse duplicate showtimes across the summary and calendar. Flag contradictions and distinguish a dining reservation link from a ticket link. Score the deployed worker output before attributing results to a lesson.

For the seven-day pilot, prioritize incomplete existing venues and actionable schedules, then current community events and rural venue leads. Record each distinct, independently verified new or materially revised fact, recurring series, dated showtime, or eligible venue once. Record checks without new information, incomplete holds, failures and replays separately. Calculate useful items per elapsed hour, per new lease and per actual website request. Report unavailable denominators as unavailable and reconcile request attempts with reservations and accepted reads. Compare tier options only after reviewing actual yield, limiting resource and handoff demand. An increase in job claims changes neither provider nor inference budgets.

### December 11 hosted Puckett's acceptance

- The new Eastern-day bucket had zero claims. The scoped mini-PC worker used one claim and all three permitted website requests for the domain: robots, the branch page and one January event detail. It accepted 510,463 bytes. The worker measured 5.489 seconds elapsed, 266 milliseconds of CPU and 91,799,552 bytes peak RSS (87.5 MiB).
- The private receipt was held with zero extracted events. All five official showtimes were missed (December 11 Jason Lyles Duo, December 12 Justin & Tab, December 18 The Briars, December 19 Jessamyn Rains and December 26 Josh Driver, each 7:30 to 9 p.m. Eastern). Recall was 0/5. Precision cannot be measured without findings. No incorrect or duplicate event rows were emitted. The official branch also lists weekday happy hour 3–6 p.m. and item-specific discounts that the run missed. [Official calendar](https://www.puckettsrestaurant.com/chattanooga/music) · [Official branch](https://www.puckettsrestaurant.com/chattanooga)
- DEV acknowledged one receipt. The worker exited with the local checkpoint on disk. The trace showed a single event outranking the full-calendar link. The local navigation regression now prioritizes explicit calendar indexes after branch verification and preserves hold reasons. All 115 Node tests passed. Re-test transport and extraction in a new legitimate domain bucket before claiming improved live recall.
- The [Dunlap Chamber directory](https://www.sequatchie.com/directory/) led to two plausible private pilot candidates, [Sequatchie Valley Brewing](https://www.svbrewco.com/) at 15662 Rankin Avenue and [Cookie Jar Cafe](https://thecookiejarcafe.com/) at 1887 Kelly Cross Road. Neither had a matching DEV venue name. These are operator-verified identities and addresses. Coordinate and alias checks and independent worker collection remain open. Nothing was imported.
- Keep the seven-day pilot supervised. Judge each independent role by distinct verified findings, hours, new claims and website requests. Record failures and holds separately. The first Puckett's run yielded zero extracted showtimes per claim and per request.

### December 11 post-restart acceptance
- Windows boot was confirmed at 6:04:28 a.m. Eastern. The same scoped device replayed the recorded receipt, returned recovered=1 and cleared the checkpoint. Across restart, replay and Emergency Stop, DEV stayed at one claim, three website requests, one receipt and zero handoffs. The stop probe rejected both a claim and a source permit. The worker returned to OFF, the role was paused and the test credential was revoked.
- The Puckett’s extraction adapter is scoped to its official Chattanooga calendar. Fixture checks recovered all five reference showtimes within three requests, suppressed duplicate entries, kept incomplete times for review and excluded dining reservations from ticket links. A fresh live budget window is required to verify the HTML format, body size and actual recall.
- WADUP-DEV registered a paused, unscheduled Dunlap Chamber directory source. The fixture uses one robots check and one directory read to extract unique local listing links as private leads. Review each lead’s official source, current status, location, taxonomy and reuse permissions before handoff. No venue was imported or published and no discovery job was started.

### December 11 supervised workforce continuation

- Recorded 11 additional claims and 13 additional public website requests in three mini-PC runs. Seven steps completed and four were held. Total worker elapsed time was 19.561 seconds, CPU time was 626 ms and maximum peak RSS was 84,779,008 bytes (80.9 MiB). Accepted content totaled 882,505 bytes. DEV had one receipt per packet/role in the run and zero duplicates. The December 11 ledger closed at 12 of 12 claims and 16 of 24 public website requests.
- Packet 14 checked the Dunlap Chamber site's robots policy. The directory returned no usable response body. Packet 16 independently found 14 listing links in the alternate [Dunlap visitor guide](https://www.dunlapmercantile.com/restaurants) and matched the operator-selected brewery lead. Persisted Discovery → Categorization → Website Research → Schedule and Deals. The parent listing served as a private lead, and the brewery's own site supplied the hours.
- [Sequatchie Valley Brewing](https://www.svbrewco.com/) confirmed the Dunlap address and five of five unambiguous weekly opening windows. Wednesday closure was visible but omitted by the opening-window parser. Thursday had two seasonal closing times without transition dates. Website Research delegated that item to Schedule and Deals, which held it.
- [Cookie Jar Cafe](https://thecookiejarcafe.com/) confirmed the operator-reviewed 1887 Kelly Cross Road address. The scoped worker could not obtain a usable response body for packet 17. No verified recurring entertainment, happy hour or complete hours were extracted.
- [Blue Moose Chattanooga](https://bluemooseburgersandwings.com/location/chattanooga/) listed weekly Tuesday Singo at 7 p.m. Eastern. Its promotion and FAQ disagree on the happy-hour start and discounts. Operator-reviewed factual notes entered the pipeline and the live Schedule and Deals step held the conflict. No automated Blue Moose website request or offer approval.
- Local Events captured the [Cruise-In Toy Drive & Finale](https://sequatchievalleyscenicbyway.com/event/cruise-in-toy-drive-finale/) on December 12, noon to 4 p.m. Central. Its source-listed address is 15643 Rankin Ave. The local newspaper cites the bank parking lot, so verify the exact location before publication. The event reached Schedule and Deals and remains pending review. Its Categorization step was staged when the daily cap was reached. The live receipt encoded the ampersand as a numeric entity, now covered by a local regression. It was the only eligible Dunlap item in the selected Byway date scope. Do not generalize that recall to the full city calendar.
- Maintenance verified [Church Street Deli](https://www.churchstreet-deli.com/about) opened February 18, 2026 and advanced the weekly source cadence. The external checks found no other false event or schedule fields in the spot-checked sample. Nothing was publicly imported or published.
- Worker OFF, roles paused and temporary credential revoked. Puckett's packet 21 is available for manual dispatch at midnight December 12 Eastern. Score the four still-upcoming December reference shows and separately check that the December 11 show is correctly omitted. No signed-in browser session was accessible. The confirmed DEV administrator's private status RPC returned its queue.
