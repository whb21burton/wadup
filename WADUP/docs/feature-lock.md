# WADUP owner feature lock

Approved December 19, 2026. Baseline commit `48691bb6e575752ba9c6dfd1e6224afa89084ba9` is also preserved on `checkpoint/approved-map-2026-12-19`. Leave the checkpoint untouched. The owner explicitly requires these behaviors to remain unchanged until he specifically authorizes a change.

## Protected behavior

- December 19 owner direction applies at every width. Use one WADUP header and top category row, with What's Happenin and dates at the bottom. Never replace these with a left sidebar. Keep the right Account menu and Food Raters.

- Use actual geographic anchors. Allow overlap at city scale. Foreground the selected or hovered pin and retain its badge. Only separate different event venues sharing a point or nearby matching address at neighborhood zoom 15 or higher. Proximity or overlapping label boxes alone never move a pin. Return to the anchor below 15.
- Keep the existing ranking inputs, eligibility, calculations, category and viewport boundaries, tie handling and top-five map labels. Preserve the crown, silver and bronze medals, colors, full wrapping titles and white remaining labels. Keep cuisine, star, clock and specials filters subject to the same ranking and visible-density rules.
- Keep the existing density curve and zoom behavior. Count visible filtered results. Preserve emoji artwork, sparse-map enlargement, crowded-map size and interaction targets.
- Keep sub-emojis in full color before start. Keep them at the approved top-right position on the name when visible or the emoji otherwise. Preserve timed right-to-left motion, venue-local timing and handoff to the next activity.
- Preserve the restaurant and nightlife star for verified entertainment including music, games and trivia. Preserve the happy hour clock, subcategory intersections, combined filters, date changes, deduplication and ordinary happy hour exclusions on Home.
- Keep the glowing blue What's Happenin control above the date strip in every category with eligible results. Preserve chronological order, count, selected category, selected day and map-first navigation.
- Preserve compact scrollable venue profiles. Venue first, production names beneath, times and their own verified ticket destinations aligned together. Preserve admission details, disclosures and unavailable states. Never assign a ticket to a different performance.
- Keep one venue pin and one ranking for multiple shows at a venue. Use the next eligible local start for its show title, then the existing live fallback. Retain the full selected-day schedule. Keep separate venues independent.
- Preserve the header, fonts, glow, spacing, backgrounds, category buttons, dropdowns, interactions, date selector, mobile safe areas and desktop styling outside the shared map controls. Maintain all existing category and homepage rules in AGENTS.md.

## Enforcement and review

Run `npm run test:locked` in WADUP with Node 24 and installed dependencies. Next production builds run the same gate before compilation, including Vercel previews. Missing or edited protected files and test failures stop the build. The manifest covers entire files to catch accidental edits, including changes outside a protected function. Prefer separate modules for unrelated work. Venue data, coverage, city expansion and backend work remain open when protected behavior stays intact.

The GitHub check independently verifies the manifest and compares four sizes of synthetic offline screenshots against the approved commit with its phone dock extended to all widths using one browser and identical fonts. It covers representative control styles, rank pills and the actual popup renderer. It does not certify live tiles, external fonts or a physical iPhone. Run `node scripts/visual-lock.mjs /path/to/approved/WADUP` with both checkouts using the same installed dependencies and Chrome available. Never use today's live events as a screenshot baseline.

If a protected file must change, review the precise diff. Obtain the owner's explicit direction for any protected change. Record scope, date, approval and verification in TASKS.md. Update only affected tests and entries after checking the scoped change. Hash UTF-8 content with CRLF converted to LF using SHA-256. Review the manifest diff and update its digest in next.config.js and the workflow together. Advance the screenshot reference only after explicit visual approval and keep earlier checkpoints. Never weaken the gate to bypass an unrelated failure. Verify on DEV. Production requires separate authorization.

This is an accidental-change safeguard. A maintainer with write access can edit the gate itself. Do not treat a passing build or a changed checksum as owner consent.
