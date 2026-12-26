# Direct Calendar move reminder regression

Test commit `0a4d10897a0244e55304d88004790a6f734bb3d9`, based on
`914e04162c47d4d4c2bdb88a6cf49171c3827709`. The fictional direct Calendar move
is observed more than 24 hours before the new start. No email is attempted at
the old due time or immediately before the new due time. At the new due time,
exactly one provider call uses the updated UK time.

Run `node --test functions-reminders/tests/*.test.js`. Linux, Node v24.22.1:
76 passed, zero failures or skips. Work independently confirmed the production
worker is enabled on Studio's Calendar and runs every 30 minutes. No cloud
inspection, production code, configuration, deployment or activation was
part of this test-only change.
