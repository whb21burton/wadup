# Chattanooga unattended readiness

The mini-PC worker can run a supervised regional evidence session with the existing scoped DEV credentials and a dedicated receipt spool.

```powershell
node scripts/venue-research-worker.mjs --regional-supervised PRIVATE_STATE_DIR 12
```

Use the current-user protected worker state directory and the existing short-lived supervised device provisioning. Keep secrets out of packets and logs. In the Command Center, a super admin supplies reviewed JSON with `area`, `subject`, `sourceUrl`, `role` and `inputs` keyed by role. Each supplied input uses the corresponding role handler's schema in `lib/regional-agent-rules.js`. Provider acquisition remains a separate step. The regional worker processes retained private evidence with no external requests. It supports restart from a persisted receipt, idempotent acknowledgement, and one current regional lease at a time. A route can hold if the next role lacks vetted evidence, and website schedule conflicts carry their evidence directly to Schedule and Deals.

The territory coverage list tracks reviewed sources by locality. A zero is unsearched in this pipeline. A reviewed source does not certify town-wide coverage. Roster planning supports overdue daily and weekly work on request, but the worker does not generate or fetch a new source when a cadence comes due. The two allocators share an Eastern-day claim cap, and authorization uses the existing worker stop and token lifecycle. Regional mode requires supervised authorization and does not make paid or free provider requests.

An admin can explicitly link a venue ID to a chain or set an individual override. Reversals preserve a previously established listing hide and all unrelated venue fields. Chain policies do not infer associations from names. Venue, map search, and recognized official-showtime paths have explicit visibility enforcement. Inspect any remaining service-role or historical cache endpoint before broad exclusions. Category decisions record approval or rejection and do not mutate the taxonomy or owner preferences.

## Rehearsal and decision

- Local transport simulation processed 11 receipts using verified Chattanooga Holiday Market, Blue Moose, Aubrey's Cleveland and Dunlap Coke Ovens evidence. One staged receipt recovered, two schedule reviews remained held, and no external requests were issued. Sampled RSS was about 43.3 MiB. Runtime and CPU were below the meaningful resolution of this tiny run.
- Rolled-back hosted database exercises used the same role receipts and checked all six roles, handoffs, three-area coverage, authorization, idempotency, category disposition, venue exclusion and restoration, and emergency stop. They left no test packets. The shared attempt ledger already contained 100 venue claims against a daily limit of 12. The real hosted CLI dispatch was not run. Transaction-only test headroom was rolled back. Worker mode stayed off outside transactions.
- Unattended readiness remains open. It needs live scoped dispatch below the configured cap, process and physical restart acceptance, signed-in desktop and mobile checks, fresh-source scheduling and bounded source acquisition, wider Cleveland and rural coverage, a complete visibility audit, and independent multi-format recall and cost measurements. Keep next-territory activation and paid provider access disabled.
