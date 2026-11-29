# WADUP recovery

The production deployment at `f068691` is the source of truth for the experience. The earlier development work and handover are available in the Git tag `wadup-archive-2026-11-25`. The original development branch remains at `317d725`.

## Baseline

- [x] Archive the development history and five project documents.
- [x] Start `recovery/original-experience` from `f068691`.
- [x] Compare the intro at 1440×900 and 390×844. Text, geometry and computed styles matched production. Explore, Account and the seven-day calendar worked in the same checks with Maps traffic held back.
- [x] Configure the restricted branch key and verify real Maps in desktop and mobile Edge. Each viewport loaded Google tiles with one Maps JavaScript load, showed ten ranked restaurant pins, and accepted pan, zoom, and Account interactions.
- [x] Capture production and recovery desktop/mobile introductions and Maps baselines. The introductions matched pixel for pixel. The protected recovery site uses the stable `whb21burton-wadup-git-recovery-ori-68fe98-whb21burtons-projects.vercel.app` alias.

## Selective recovery after the baseline passes

- [x] Port the eight official adapters and event/ticket handling. Commit `7588835` passed the desktop/mobile real Maps smoke test and 21 event tests. Isolated public-feed ingestion persisted 466 performances from seven complete feeds. Replays, canonical coordinates, canceled/rescheduled behavior, 252-row pagination, and same-day links passed.
- [ ] Reverify the live Tabernacle feed. Its request remained incomplete. Hosted event persistence awaits a safe database target and explicit authorization for migrations. The recovery preview keeps hosted event writing disabled.
- [x] Port event emoji, one-piece marker hover, selected-marker priority, neighborhood-only staggering, and map overlay reuse. Keep the original category, splash, and desktop sidebar markup. On `d22fe03`, real Maps ran in desktop/mobile Edge and showed ten ranked restaurants in each. Isolated showtime responses verified Alliance's two desktop links, Songbirds desktop hover and mobile tap, the selected date, and stacking at neighborhood zoom. Both production and final recovery intro captures matched pixel for pixel.
- [x] Port the tested email and phone access protections and existing test workflow. Isolated SQL verified public denial, service-role access, and replay. The disposable Supabase Auth browser run `45828527737` passed on commit `6926ede`. The hosted grant migration is unapplied.
- [x] Recover the existing billing reader and the controlled 15-minute bulk discovery worker. Local tests verified report freshness, conservative reserves, slot limits, retries and candidate ID storage. Ordinary map rendering uses the restricted browser key directly.
- [ ] Keep hosted discovery paused until the billing source and spending headroom are verified. The signed feed receiver and reservation SQL require an approved hosted database migration before use.

On November 26, HTTP checks confirmed that protected Preview has bulk discovery, the hosted official feed, and billing ingestion disabled. Production still serves `f068691`. The combined app built successfully, 27 event and budget tests passed, and no hosted migrations were applied.

The original category data and desktop sidebar source match `f068691`. The inherited category-chip and desktop-sidebar hash checks report mismatches even against that production source. The expected hashes and the original source were left in place pending owner review.

## Profiles, ratings and social discovery development

- [x] Audit the account sidebar, signup trigger, profile pages, reviews, ranking calculations, existing storage, and hosted database policies. Existing account flows use Supabase Auth. Public profile rows currently allow authenticated reads of email and phone. Direct rating updates are allowed. Saved places and raw check-ins have owner RLS, but profile counters and their aggregate views also need privacy controls. Existing community aggregation applies the retired 100x and 10x weights and saves only one review per member and venue.
- [x] Identify the isolation boundary. The connected account lists one WADUP Supabase project and the protected branch currently shares that production database. Use the disposable Supabase CI stack for new schema and accounts. Keep unconfigured hosted development features from writing to production. A hosted isolated database is needed for paid-provider-free hosted feature testing.
- [x] Phase 1 account and privacy foundation. Disposable Supabase browser run [46216873926](https://github.com/whb21burton/wadup/actions/runs/46216873926) passed at desktop and mobile widths. It verified actual confirmation email, signup, login and logout, profile editing and sanitized avatar uploads, rating submission, and guest and cross-account contact and saved-event restrictions. Protected Vercel preview built aa1840a. The hosted feature gate stays off while Preview points to production Supabase. Personal Top 10, expert and follow features are tracked below.
- [ ] Phase 2. Implemented private home settings, optional U.S. Census address matching, venue-specific 1x/3x weighting, and consented, single-location second-home checks. Disposable PostgreSQL passed the 25-mile boundary, 39/40-day threshold, 80-day window, duplicate local day, change reset and authorization tests. Provider contract tested with fixture data. Browser tests for private settings and hosted activation are pending.
- [ ] Phase 3. Implemented isolated transaction with independent restaurant, bar and assigned specialty scores, three distinct venues per kind per day, same-day edits, repeat averaging and unique rater counts. Disposable PostgreSQL passed limits, permission, repeat-user averaging, and 1x/3x and independent score checks. Browser regression, photo attachments and administrative specialty assignment remain.
- [ ] Phase 4. Implemented photo attachments to individual food ratings and per-food progress. Disposable PostgreSQL verified the 100/50 requirement, no weight stacking, 5x across locations, similar-photo rejection, and contribution invalidation. Browser attachment and moderation integration still need review. Photo match checks flag duplicates and close visual matches and cannot establish authorship or catch every manipulated copy.
- [ ] Phase 5. Viewport-scoped food leaderboards and per-rater Top 10 on existing pins.
- [ ] Phase 6. Follow, mutual friends, followed reviews, block, and report.
- [ ] Phase 7. Consent-limited venue presence, automatic expiry, and manual event attendance. Verify provider support before exposing purchase confirmation.
- [x] Review Ticketmaster purchase verification. WADUP uses Discovery and affiliate links. Ticketmaster documents affiliate conversion reporting via Impact and separate restricted access for commerce and orders. The current WADUP integration receives no trustworthy per-user purchase confirmation. Keep manual Going separate from a verified purchase and never infer either status from a link click.
- [ ] Run two-account authorization tests, desktop/mobile release regression checks, and record the protected development deployment. Production and its migrations are outside this work.
