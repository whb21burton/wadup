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

## Approved mobile map baseline

The owner approved the restored mobile map on dev.wadup.app at commit 065e6c6. Preserve the glowing WADUP header, category positions and original white and yellow styling, attached dropdown arrows and dropdown styling, bottom safe-area date placement, colors, typography, and overall mobile layout. Changes to any of these require the owner's explicit approval. Keep Food Raters in Account and keep Happening Today conditional on having content.

## WADUP deployment and owner review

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
