# WADUP development rules

WADUP is an existing application. The owner's existing design decisions take precedence over personal design recommendations.

- Redesign the website only when explicitly requested.
- Never add visible UI elements to the main WADUP screen without the owner's explicit approval. Administrative information belongs in the Admin section.
- Make surgical, targeted changes to the existing code. Preserve all existing layouts, colors, fonts, spacing, map behavior, and functionality unrelated to the task.
- Reuse existing functions and components whenever possible. Avoid unnecessary dependencies and duplicate code.
- Identify the root cause of bugs before attempting fixes. Avoid layering speculative fixes on top of broken code.
- Test changes before reporting completion. Support any claim that a fix works with verification.
- Protect the Supabase database and existing venue data.
- Respect all API budgets. Obtain authorization before introducing paid API usage.
- Test on a preview deployment before releasing to production.
- Maintain `TASKS.md` with outstanding tasks and completed work. Record verification for completed development work.
- Continue through authorized tasks without repeatedly requesting permission.

## Owner feature lock — December 19, 2026

Read WADUP/docs/feature-lock.md before changing the app. Preserve every protected feature unless the owner explicitly directs a change to that specific behavior. A general request to fix, improve, redesign, optimize, add content or ship is insufficient. Never disable checks, refresh snapshots or edit the lock merely to make a build pass. Restore unintended changes. Keep unrelated work independent. This rule supersedes earlier conflicting display guidance.

## Approved map navigation at all widths

The owner requires the WADUP header and category row at the top of every map, including wide desktop windows. Keep What's Happenin and the date strip at the bottom. Never switch to a left sidebar. Keep Food Raters in Account.

## Approved mobile map baseline

The owner approved the restored mobile map on dev.wadup.app at commit 065e6c6. Preserve the glowing WADUP header, category positions and original white and yellow styling, attached dropdown arrows and dropdown styling, bottom safe-area date placement, colors, typography, and overall mobile layout. Changes to any of these require the owner's explicit approval. Keep Food Raters in Account and keep What's Happenin conditional on having content.

## WADUP homepage and map pins

- The default map and the WADUP logo show only verified happenings on the selected date. Use the shared activity icons for trivia, karaoke, live music, sports and other scheduled happenings. Preserve the venue glyph and approved activity indicator placement at established venues, and use event-specific emojis for standalone events. Scheduled activities use the venue's local date and time.
- Keep ordinary happy hours off the WADUP homepage. Only explicitly approved exceptional happy hours may appear there while active, with a clock engulfed in flames. Do not automatically classify or qualify an exceptional happy hour.
- Put a clock filter beside the entertainment star filter in Restaurants and Bars & Nightlife. The filter shows verified happy hours for the selected venue-local date, intersects with the selected subcategories and preserves the existing map styling and interactions.
- Ordinary venue pins belong in their matching categories, including protected DEV discovery review inventory. A staged venue must never appear on WADUP merely because review mode is active.
- Display map rank pills for positions 1–5 only. Every ranked pin shows its rank and full venue name at every zoom. Allow names to wrap and keep ranked names visible in crowded areas. Preserve the ranking calculation, medal colors, emojis and marker interactions.
- Reserve 🔥 on map markers for active, independently approved qualifying Hot Deals, including exceptional happy hours. Use food or other appropriate emojis for ordinary venue pins. Keep regression coverage for homepage eligibility, date switching, category navigation and protected review.

## Shared addresses and event-only locations

- Multiple legitimate establishments, stages or rooms can share an address, coordinates, operator or box office. A shared address alone never establishes a duplicate. Check the actual operator, branch, room, aliases, identifiers and official program. Keep uncertain matches private. Preserve separate IDs and owner corrections.
- A verified happening can use a confirmed event location without creating a permanent business. Use the existing official performance path and a distinct location identity. Never attach it to the nearest business merely to get a pin.
- An event-only location appears only for eligible, uncanceled happenings on the selected local date. Exclude it from ordinary business inventory, unrelated category results, ratings and rankings. Any permanent venue must qualify independently.
- Preserve each performance's local date and start, known end, doors, admission, prices, age and accessibility terms, actual location and exact ticket or RSVP destination. A shared sales page never merges different times. A different door time is not a second show. Preserve source attribution and hold unsupported details.

## WADUP deployment and owner review

- Start every correction from the latest verified dev.wadup.app commit. Compare the live deployment SHA to the current integration/profile-business head and check for newer owner work before editing and again before publishing. Resolve differences and retest on top of newer work. Never substitute recovery/original-experience or select a build by timestamp alone. Verify Vercel's dev domain branch assignment separately from its current alias.

- wadup.app is production. Changes to production require separate owner authorization.
- dev.wadup.app is the only development website for personal testing and owner review. Use protected Vercel previews internally for automated checks.
- Once development work is verified and ready for review, point dev.wadup.app to that exact DEV deployment before asking the owner to review it. Collect visual approval on dev.wadup.app. Do not send a separate Vercel preview URL for personal review.
- Verify the integration branch and commit, the WADUP-DEV connection, and deployment protection. Record the current dev.wadup.app deployment before the alias move so it can be restored. Verify the alias and application routes after the move.
- Preserve the existing Google Maps API and website restrictions. Use provider-free automated checks when the internal preview lacks Maps access.

## WADUP handoff reporting

End every WADUP task with one plain-text code block whose first line is WADUP HANDOFF. Use this format for completed, partial, and blocked tasks. Keep the entire handoff in that one block so it can be copied in one action. Use the following headings in this order:

WADUP HANDOFF
TASK:
STATUS: Complete / Partial / Blocked
COMPLETED:
TEST RESULTS:
FILES CHANGED:
GIT BRANCH AND COMMIT:
DEPLOYMENT STATUS:
SECURITY AND COST IMPACT:
REMAINING ISSUES:
APPROVALS NEEDED:
RECOMMENDED NEXT STEPS:

Select exactly one status. Include the technical details another ChatGPT conversation needs to understand the current state and provide the next instructions. Report any unverified results and use None or Not applicable where appropriate. Never include passwords, API keys, tokens, or other secrets.
