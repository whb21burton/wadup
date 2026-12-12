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

## Proposed higher-capacity supervised pilot

Approval is required before any capacity change. The proposed daily ceilings are 100 combined worker claims and 200 shared public HTTP reservations. Keep the three-reservation daily domain cap, existing request spacing, robots and source restrictions, no redirect following, short-lived scoped credentials, and the 512 KiB response bound. Use one manually started regional worker and keep the legacy worker idle. Keep all provider and inference quotas unchanged, public fact publication off, and the stop control available. The claim constraint already supports 100. The private public-HTTP constraint currently rejects any value above 24. After approval, apply a DEV-only constraint change while OFF, keep the default at 24, change the two settings explicitly, and verify both caps without creating a paid service. Restore 12 and 24 when the pilot ends or is stopped. Keep the ledger intact.

- At three reservations per domain, reaching 200 requires at least 67 approved domains. The 11-claim rehearsal used 13 public requests, which projects to about 118 requests per 100 claims with the same mix. Registry coverage and eligible work can limit the pilot sooner than either ceiling. Do not use alternate hosts to evade a provider's restriction. Build the queue from independently reviewed official sources, existing private quality gaps and public event calendars before increasing the workload.
- **Infrastructure estimate.** Use the existing mini PC and WADUP-DEV. No new recurring infrastructure fee is expected if measured usage stays inside existing plan quotas and internet service allowance. The worker sends public source bodies to the mini PC, and sends bounded receipts to DEV. At the rehearsal mean, 1,400 reservations would fetch about 95 MB per week. At the response limit, the upper bound is about 734 MB. 700 receipt bodies at the measured mean of 577 bytes would total about 0.40 MB. At the worker's 28,000-byte cutoff, the raw receipt bound is 19.6 MB, before attempts, indexes, logs or other overhead. The DEV database measured 25.7 MB on December 11. A same-mix 700-claim projection is about 21 minutes of worker wall time and 40 seconds of CPU. Estimate electricity by multiplying measured average watts by active hours and the site's electricity rate. Keep subscription, electricity and internet allowance costs separate from on-demand usage. Verify actual organization-level quota headroom and spending controls before running. [Supabase plan limits](https://supabase.com/pricing) · [Supabase egress billing](https://supabase.com/kb/faqs/platform/egress-cost)
- **Inference estimate.** Zero calls and $0 for the proposed deterministic worker and operator review. If inference is considered later, price it separately using measured input/output tokens. For illustration only, 700 calls at 4,000 input and 1,000 output tokens each would cost $5.25 at GPT‑5.4 mini standard text rates, before any tool charges. No model, inference budget or paid service is part of this pilot. [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)

### Seven-day workload and acceptance

After approval, aim for up to 25 claims on day 1, 50 on day 2 and 75 on day 3. Allow up to 100 daily on days 4–6 based on reviewed yield and source availability, then use up to 50 on day 7 for confirmations and reconciliation. This plans up to 500 claims within the hard 700-claim weekly ceiling. Begin with missing operating hours and recurrence at existing venues, fresh local events, and unresolved schedule conflicts. Include rural Dunlap coverage and Cleveland maintenance daily in the queue review, but keep the maintenance cadence weekly. Reserve capacity for handoffs and retries. When a source is unavailable or reaches quota, move to a different eligible official source or leave it held.

Use dated reference answers for at least 10 eligible sources each day when available. Include closures, duplicate aliases, changed and canceled events, distinct ticketed showtimes, a branch with missing hours, an embedded calendar, and a permitted rendered page. Score exact title/date/time/zone, false and missed items, duplicate output and source provenance. Report claim, reservation, allowed-read and byte counts separately. Count unique verified findings per elapsed hour, new claim and request. Record the percentage of eligible handoffs completed. Suggested expansion gates are zero fabricated or duplicate records in the review sample, at least 95% exact precision and 90% recall on bounded reference pages, verified stop enforcement, and no paid requests. Do not count a source hold as a successful extraction.

### Offline research and handoff preparation

- On an empty otherwise successful public response, record the source and propose a permitted browser review. Use only visible, openly available content, with source provenance and current terms. Treat redirects as a separate route review. Preserve authentication, robots, rate limits and restriction outcomes. A browser can load scripts and third-party assets outside the current reservation path, so keep browser extraction operator-reviewed during this pilot. The existing rendered-note intake accepts only explicitly reviewed evidence. Cookie Jar's [public menu](https://thecookiejarcafe.com/menu-3) and [Tennessee Department of Agriculture listing](https://www.picktnproducts.org/picktn-producers/picktn-listing.17621.html) can confirm identity and published menu facts. They do not establish a complete weekly schedule.
- Brewery Wednesday closure is now a separate, sourced operating-hours finding. Conflicting open and closed observations are held, while unaffected weekdays remain eligible for review. Seasonal Thursday hours and the Blue Moose offer remain held because effective dates or branch-specific terms could not be reconciled.
- Directory research generates one private intake batch for exact listing URLs with pre-reviewed official sources and categories. The first routes are Sequatchie Valley Brewing and Cookie Jar Cafe. Other listings stay private leads until the official source and identity are reviewed. An operator can review the batch together. Hosted automatic fan-out remains unverified.
- The queued Byway event originally requested an unavailable Local subcategory. Packet 18 now uses the existing Events category with no subcategory. The venue-location conflict remains held. Puckett's packet 21 remains queued until December 12 midnight Eastern. The next-day fixture returns all four upcoming shows, excludes December 11 and keeps unknown ticket links unset. A live rerun and the pending Byway Categorization step still require legitimate new claims.

## Final approval review for the 100/200 pilot

Status on December 11, 2026: **hold activation**. Live DEV remains OFF at 12 claims, 24 public HTTP reservations and three per domain. The ledger has 12 claims and 16 reservations. There is no active worker device.

| Service | Verified account evidence | Still required before activation |
| --- | --- | --- |
| Supabase | WADUP Development is on Free. WADUP-DEV measured 25,704,115 database bytes, roughly 25.7 MB. Compared with the published 500 MB cap this leaves about 474 MB of gross database space, subject to the dashboard's accounting. The Free plan includes 5 GB of uncached egress across the organization. | Verify actual organization-level egress and any other hosted resource usage in the authenticated usage dashboard. Do not extrapolate egress from database size. [Supabase quotas](https://supabase.com/pricing) |
| Vercel | Team billing returned about $7.25 billed and $8.91 effective for the queried December export period, including about $7.14 attributed to the existing Pro subscription. Billing export data confirms actual activity. | The export does not reveal remaining included credits or a stop-spend threshold. Check the authenticated usage and spend settings. Keep the pilot worker off Vercel. [Vercel plans](https://vercel.com/pricing) |
| Google Maps/Places | No current month usage report is present in DEV, so the reported SKU headroom is unknown. The worker has no Google API credential or invocation path. | Refresh or check the authorized Maps Platform and Cloud Billing views for actual quota/usage, without reactivating discovery. A budget alert is distinct from a quota cap. [Google cost controls](https://developers.google.com/maps/billing-and-pricing/manage-costs) |
| Codex / OpenAI | The signed-in Codex usage tool reported 9% of its current weekly window used, ordinary usage available, zero purchased credit balance and no unlimited allowance. | No API organization or promotional balance was verified. Keep inference OFF in the WADUP worker. Review account eligibility and controls separately before any optional integration. |
| Official websites / mini PC | Seven configured worker origins. Existing settings cap each origin at three daily reservations, keep one worker, and bound response data. No new service is needed. | Verify source rights and sufficient exact approved paths. No external service's request cap can be inferred from WADUP's internal allowance. |

The worker calls WADUP-DEV directly through the existing scoped RPC and makes public HTTP requests without forwarding credentials. It refuses redirects, checks robots and exact paths, and runs no page JavaScript. Its direct Google, Vercel and inference call paths remain absent. Raising the two research limits does not change other product traffic, cloud plans, billing alerts, provider quotas or access. Supabase usage can still grow with research volume. Keep actual headroom checks as an approval gate.

The inactive [capacity SQL draft](../sql/drafts/chattanooga-supervised-pilot.sql) widens only the website maximum to 200, retains the 24 default and three-per-domain check, and enforces a shared 500-claim limit over seven Eastern calendar days across both worker ledgers. It does not arm a pilot or set higher limits. Verified its SQL and cap boundary predicates in a rolled-back DEV transaction without inserting claims. Before approving, recheck guard behavior and serial execution with a disposable concurrency fixture. On approved start, set the seven-day start, claims and reservation limits together with the worker OFF. Start each supervised run manually. At stop or close, use Emergency Stop, revoke the device, and clear the pilot marker while restoring 12/24. Retain both ledgers.

### Existing profile priority

The [read-only backlog query](../sql/chattanooga-pilot-backlog.sql) found 411 visible profiles. It flagged 369 missing websites, 219 missing addresses, 408 missing descriptions and 411 missing structured hours. The schedule table showed 393 without an active recurring activity, 398 without an active happy-hour item and 408 without an upcoming dated item. These are data gaps to review, not claims that those venues host activities or offers. Existing verified owner facts and exact identity checks take priority. Review the 30 profiles with registered manual evidence paths first, then use the [regional source directory](chattanooga-pilot-sources.md) to supply additional eligible work. Increase dispatch volume only as verified source coverage and useful yield support it.

The WADUP-DEV intake migration adds private child packets only for exact Dunlap guide identities with a separately reviewed website scope and taxonomy. The database chooses the approved category, ignores unapproved entries and avoids duplicating historical target/scope handoffs. A child preserves parent provenance and proceeds through existing Categorization → Website Research. A rolled-back test checked repeat handling and unapproved input. This does not import venues or publish data. A real independent fan-out is still pending a legitimate live claim.

### Current workers and supported AI options

| Regional role | Current logic |
| --- | --- |
| Venue Discovery | Rule-based scoped directory/link extraction and exact reviewed-route matching. |
| Categorization | Rule-based taxonomy validation and owner override protection. It does not infer open-ended venue categories. |
| Website Research | Rule-based link scoring, scope enforcement, format-specific extraction and normalization. |
| Schedule and Deals | Rule-based conflict handling, eligibility checks and held review. It does not decide conflicting business terms on its own. |
| Maintenance | Rule-based weekly cadence and verified notice checks. |
| Local Events Discovery | Rule-based calendar and organizer-page extraction, geographic filtering and deduplication. |

The Manager is also rules-based. No regional worker currently calls a model for reasoning. Codex or a human can separately interpret confusing evidence and submit a review. Approved lesson strategies are private metadata, not automatic model training. The hosted source response now sends only approved strategy identifiers to Website Research, and the worker uses them to adjust allowed link priorities. DEV contained two approved strategies, preferring an exact branch and checking its FAQ. Source and path permissions still apply. The local integration test showed the FAQ lesson influences navigation without widening allowed origins.

- **Existing Codex plan.** Use an interactive ChatGPT-signed-in desktop or CLI session to review a small batch of approved evidence, suggest navigation, and propose structured schedule corrections. Codex usage draws from the plan allowance. The documented CLI also has a non-interactive mode and the SDK starts and resumes tasks, but those capabilities do not establish entitlement to use personal credentials as a continuously running WADUP inference service. The pilot uses manual sessions only and does not share tokens, enable credits, or run hidden unattended inference. [Codex with a ChatGPT plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) · [Codex non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode)
- **Opt-in partner sharing.** Supported integrations can separately request access to eligible plan allowance. Identity sign-in alone grants no inference access. WADUP eligibility was not verified. Pursue this only through the documented integration and separate approval. [Plan sharing controls](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites)
- **Possible API credit benefit.** OpenAI documents monthly API grants for eligible Pro subscriptions that are activated and linked to an API organization. The API remains separately metered. The documented grant does not cover API-key-authenticated Codex. Verify the offer, linked grant, expiry and enforceable zero-charge behavior before using it. A future approved test can use a dedicated zero-paid-balance organization without a payment method or auto-recharge, and stop on credit exhaustion. No grant was claimed or used. [API credits benefit](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions)

### Approval checklist

- [ ] Capture actual Supabase egress/usage, Vercel usage and spend controls, and current Google per-SKU quota and billing data from authorized dashboards.
- [ ] Review eligible source coverage and the 411-profile queue. Size the first batch to approved work and retain existing cooldowns, one regional worker, and no paid provider calls.
- [ ] After the next legitimate bucket, run Puckett's packet 21 against the four remaining showtimes and finish Byway packet 18 as Events. Verify the Byway location before public use. Complete signed-in admin checks.
- [ ] Approve the 100/200 limits and seven-day start separately. Verify rollback, both cap boundaries and single-worker behavior before starting. Hold AI integration for a separate decision.

## December 12–18 supervised pilot acceptance

The owner approved up to 100 combined claims and 200 public website reservations per Eastern day, three reservations per domain, 500 aggregate claims over seven Eastern dates, and one designated supervised worker. This conditional approval does not arm the worker. The claim and public HTTP budgets stay separate from any metered provider or inference budget. No Google, Ticketmaster, or inference request is permitted by this pilot.

Before arming, complete packets 21 and 18 under the original 12/24/3 limits. Include every qualifying claim already made on December 12 in the same daily and weekly counters. Confirm the designated device has the only eligible live supervised session, source origins and paths are exact, there are no stale leases, and the worker runs only while an operator is present. Use short sessions that end before the Eastern boundary after December 18. Stop and restore 12/24 while retaining the audit ledger at the end.

Read-only refresh on December 11 showed Supabase 0.050/5 GB uncached egress, 0/5 GB cached egress and 0.042/0.5 GB database size. Vercel included credit used was $1.81/$20, leaving $18.19, with $0 in post-credit spend. The Google billing account showed 49 Dynamic Maps, eight Places Details Photos, one Geocoding and $0.00. Billing may lag. [Supabase usage](https://supabase.com/dashboard/org/euxetnrxnhfblejakkfv/usage) · [Vercel usage](https://vercel.com/whb21burtons-projects/~/usage) · [Google SKU pricing](https://developers.google.com/maps/billing-and-pricing/pricing)

Record provider usage before and after each attended session. For the pilot, pause at 4 GB in either Supabase egress bucket, 0.4 GB Supabase database use, $15 in Vercel included credit consumed, any new post-credit charge, missing reliable quota data, or any pilot metered provider or inference request. Keep reporting-delay reserves until the next billing refresh. These are operator stop thresholds and do not change any provider budget.

The capacity draft passed a temporary-table DEV rollback rehearsal for 499 used claims permitting the next claim, 500 rejecting the next claim, date boundaries, a second device rejected for claims and reservations, and OFF preventing both operations. The late bucket and a genuinely overlapping last-slot claim/reservation test through independent database sessions remain open. The global control and both ledgers remained unchanged. Record unique useful fields per claim, accuracy against reviewed samples, publications, schedule types, CPU, peak memory, wall time, bytes and website reservations by domain.

For operator shutdown, set the mode OFF and end the session first. In the same transaction, restore daily claims to 12 and public reservations to 24, keep three per domain, and clear the pilot start and assigned device. Verify both ledgers, receipts and handoffs remain present and the public fact flag stays off. No history reset belongs in the rollback.


## December 11 last-slot verification and next-day dispatch

Two independent PostgreSQL 17.12 backend sessions ran the live DEV heartbeat and regional claim branches against an isolated loopback database with synthetic rows and the unchanged capacity draft. During both races, `pg_blocking_pids` confirmed that the second backend waited for the first:

| Ceiling | Ledger before | Ledger after | Second request |
| --- | ---: | ---: | --- |
| Daily | 99 | 100 | No job |
| Seven Eastern days | 499 | 500 | Rejected by the combined claim-cap trigger |

The same-version harness isolates the claimed branch and does not exercise production or hosted pilot claims. Both combined ledgers were counted. The portable local PostgreSQL binaries were checksum- and signature-verified and the test database was stopped afterward. The fixture and runner are in the local WADUP workspace under `WADUP Regional AI Agent/pilot-race-fixture.sql` and `pilot-race.mjs`.

December 11 at 2:32 PM Eastern, live DEV showed 12 claims, 16 public website reservations, worker OFF and its original limits of 12/24/3. No pilot was armed. The next bucket begins December 12 at 12:00 AM Eastern (05:00 UTC). At the start of the next attended session:

1. Confirm the new Eastern bucket and the per-domain balance. Check out and use the packaged supervised worker with its designated credential. Verify the control is OFF, publication is disabled and no stale leases are active.
2. Run packet 21 under 12/24/3. For the December reference window, require four distinct Chattanooga performances: Justin & Tab (Dec 12), The Briars (Dec 18), Jessamyn Rains (Dec 19) and Josh Driver (Dec 26). Each runs 7:30–9 PM Eastern. Exclude the expired Dec 11 show from upcoming results. Keep dining reservations separate from ticket links. The calendar also lists future January shows, which are outside the bounded December comparison. Record recall, false findings, duplicates, elapsed time, CPU, peak memory and actual reservations. [Official calendar](https://www.puckettsrestaurant.com/chattanooga/music)
3. Complete packet 18 under the same limits. Accept the existing Events category without creating a subcategory. The organizer and local coverage corroborate the event, but the exact map position is unresolved. Keep all location findings private pending organizer confirmation.
4. Refresh authenticated quota readings and check one approved device, source permissions, emergency stop, reservation enforcement and rollback at the actual activation checkpoint. Only after both hosted packets and the remaining checks pass, apply the dormant DEV constraint change and arm the authorized December 12–18 limits with the worker OFF. Count December 12 preflight claims against the 500 total. Switch on only for short attended sessions. Zero additional metered API and inference allowance.


### Next-day checkpoint

The two approved contact batches reached all 42 audited writes across 15 DEV profiles. They did not consume a worker claim or website reservation. The last pre-rollover inspection showed no valid supervised device and no active regional lease. Create one short-lived scoped credential only at the attended dispatch, then match the one live session to the pilot worker before arming. Revoke it at the end. The current 62 approved origins allow at most 186 reservations before normal source constraints. Retain the ceiling of 200 as a guard.

For a temporary Windows keep-awake test, use the documented Win32 PowerCreateRequest and PowerSetRequest SystemRequired request on AC for the active assignment, followed by PowerClearRequest and handle closure. An operator-owned helper should stop when the task finishes, when the worker exits or is canceled, or at a fixed timeout. The normal display and lock behavior can stay enabled. Compare observed reconnect behavior and Windows standby events with and without the request before relying on it. [Windows power requests](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-powersetrequest) · [Modern Standby diagnostics](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/modern-standby-sleepstudy)

### December 11 closing checkpoint

DEV has 75 approved origins. An approved origin is still subject to its exact path, cooldown, public-source policy and three reservations per Eastern day. The December 11 ledger finished the preflight reading at 12 claims and 16 public reservations. The worker and public fact publication are OFF. Puckett's website research step and Byway categorization step both remain pending with zero attempts. Byway's other role receipts should not be replayed.

The next bucket begins at 12:00 AM Eastern December 12 (05:00 UTC). Run the two acceptance steps under 12/24/3 with one attended designated device. Record before/after counters and receipt identifiers, preserving current handoffs. Revoke the temporary credential and leave the worker OFF between attended sessions. Refresh authenticated Supabase, Vercel and Google readings after acceptance before arming 100/200/3 and 500 seven-day claims; include the two acceptance claims in the pilot cap. Keep metered requests and inference at zero.

### December 12 hosted result

The fresh Eastern bucket began at zero. Puckett's packet 21 held on its first hosted attempt. Its three requests were robots, the Chattanooga branch, and an individual show page. The calendar was blocked by the per-domain cap and the worker returned zero showtimes. Byway's remaining Categorization step completed as Events under the same limits, with exact location held privately and its earlier handoffs preserved. Puckett's measured 4.517 seconds wall, 0.172 seconds CPU, 87.3 MiB peak RSS, and 708,721 accepted bytes. Byway measured 0.414 seconds wall, 0.126 seconds CPU, 79.8 MiB peak RSS, zero requests and zero source bytes.

The transport now prefers the already reviewed full calendar once the branch is verified, even when the page only exposes individual links. It continues to require the same origin, exact path, robots approval and server permit. The fixed fixture recovers the four December 12 reference shows without a false or duplicate output or inferred ticket link. Retest after midnight Eastern December 13 under the original limits. December 12's show will then be elapsed. Review it separately against retained official evidence and score still-upcoming dates against the fresh calendar. If the original four-show requirement cannot be demonstrated with authorized evidence, keep the pilot dormant pending agreement on the acceptance comparison.

The authenticated readings at this checkpoint were 0.06/5 GB uncached and 0/5 GB cached Supabase egress, 0.042/0.5 GB database use, and $2.08 of $20 Vercel included credits with $0 on demand. Vercel's separate team notification budget does not enforce the pilot's zero additional metered allowance. Google reported 50 Dynamic Maps, eight Places Details Photos, and one Geocoding, with $0 charged through December 11. Refresh all three after a passing retest and retain the reporting-delay reserve.

A live OFF heartbeat stopped without a claim or public request. The DEV rollback-only pilot-constraint rehearsal rejected a second device, day-eight requests and work after OFF. The check did not install the pilot constraints. The two claim records and three website reservations remain in the December 12 ledger. The acceptance device was revoked.
