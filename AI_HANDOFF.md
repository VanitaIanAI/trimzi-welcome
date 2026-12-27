# Current customer-app coordination handover

This checkpoint supersedes historical instructions in [the preserved handover](docs/handovers/AI_HANDOFF-before-agent-workflow.md). Documentation updates are not deployments. Read [the primary Studio handover](https://github.com/VanitaIanAI/trimzi-barber-studio/blob/feature/studio-manual-appointment-integration/AI_HANDOFF.md) before cross-repository work.

## Live — last verified 26 December 2026

- Customer source `8e439c0e4ce3f01963e510baf754d5b204c0dc12`, coordination branch `feature/studio-online-booking-handoff`, draft PR#3; deployed SSR revision `ssrtrimzi-00079-run`. Do not assume `main` matches this release.
- `STUDIO_TRIMZI_ONLINE_CAPTURE=yes` adds a marker to the SAME newly created Calendar event. Booking confirmation does not wait for Studio.
- Studio source `000fd764ec5dada1b9db6890b95f9be113a0496f`, revision `trimzi-barber-studio-00029-gix`, has its explicit authenticated import enabled. Merely displaying Calendar appointments does not save Studio customer/history records.
- A genuine new-booking/import/replay check remains pending in the last verified checkpoint. No historical import or unattended delivery. Deleted-before-discovery events cannot be found and moved/changed sources need review.
- Studio manual creation remains enabled. Treatwell remains unchanged and outside editing scope.
- Cancellation fix `22e466295264001ec70ec6622d7c29fdfa5ffdd1` is deployed and included in this app baseline: new booking/reschedule email links expire at confirmed appointment start. Preserve the existing secret, legacy link expiry, in-app cancellation, payment and refund rules.
- Reminder function `appointmentReminders` was verified ACTIVE/enabled on the same Calendar, every30 minutes, revision `appointmentreminders-00002-hef`; last inspected26Dec runs were healthy. Delivery is around the24-hour mark; an already sent email cannot be withdrawn.
- Direct Calendar move regression is committed as `0a4d108`, handover `f223eb9a1815287d7d9912db1bfc89cb096b2fd3`, draft PR#4;76 tests independently passed. This TEST-ONLY branch has an older app base: do not deploy it wholesale or lose the cancellation fix. Reminder runtime/configuration was unchanged and not redeployed.

## Current task and owner

Claude Code has implemented the four review corrections to the offline Studio manual edit/move backend. **Status: awaiting real Firestore emulator verification and ChatGPT's independent review; ChatGPT is the next owner.** Final commits: Studio [draft PR#6](https://github.com/VanitaIanAI/trimzi-barber-studio/pull/6) `bf30f4cfbfe4121ec4333fa4f6c76c2a9a64bff1`; authority [draft PR#5](https://github.com/VanitaIanAI/trimzi-barber-studio/pull/5) `7809a561934d69f4a2c9b2d8d11ba895d25f77ba`. No deployment, activation or live access.

Read the [original independent review](https://github.com/VanitaIanAI/trimzi-barber-studio/blob/feature/studio-manual-appointment-integration/docs/reviews/2026-12-27-manual-edit-independent-review.md) and the [correction record](https://github.com/VanitaIanAI/trimzi-barber-studio/blob/feature/studio-manual-appointment-integration/docs/reviews/2026-12-27-manual-edit-corrections.md). No customer-app code is assigned or changed. Keep customer production and Treatwell unchanged.

## Verification to reuse

Customer marker53 mocked scenarios and reminder76 tests passed. Actual deployed marker, packaged configuration and cancellation expiry were independently checked. Studio import9 server tests,1 emulator integration and fictional laptop/phone checks passed. A real new online import is still outstanding. Do not repeat unchanged suites or cloud inspections merely for reassurance.

## Shared agent workflow

1. The user owns priorities, passes briefs/results and approves live releases. Work owns scope, targeted independent verification and approved live operations. Claude Code or Codex owns one contained implementation and focused tests. Copilot handles separately assigned small tasks; Sagent reviews significant decisions when requested.
2. Read both current repository handovers; verify branch/head and record owner, task status, branch and starting commit. One task owner and one writer per code branch; no overlapping implementations or extra agents unless requested.
3. Use isolated code branches, preserve others' work and avoid wholesale merges/force pushes. Do not treat default branch or latest docs commit as production source.
4. Reuse verified results and test changed behaviour; avoid unrelated suites, repeated reviews and unnecessary output. Never commit credentials, customer records or local operational inventories.
5. Push code plus handover before delivery. Record exact commits/dependency pins, focused tests, limitations and next owner/action. Update the coordinating handover with feature branch/PR/status; private chat alone is insufficient. Fetch latest docs and preserve concurrent updates.
6. If interrupted, checkpoint completed work, pending operations and exact next action. Resume without repeating completed work.

## Next and boundaries

Keep customer production unchanged during Claude's first Studio task. Future online edit/cancel must deliberately preserve booking lifecycle, notifications, cancellation/refund and reminder behaviour; a Calendar-only change does not implement those rules. No live access, deployment, migration, historical replay or Treatwell changes are authorised by this coding assignment.
