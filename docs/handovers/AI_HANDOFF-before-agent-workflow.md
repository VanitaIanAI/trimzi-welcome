# Cancellation-link expiry handover

Application checkpoint `4f031bb51bddd44315c58856b95c31735ddddb0e` on
`fix/cancellation-link-expiry`, based on main `914e04162c47d4d4c2bdb88a6cf49171c3827709`.
Work owns independent verification before deployment is considered.

New confirmation links use the start returned by the saved Calendar event.
Reschedule links use the new start from the completed operation. The signer
requires an explicit UTC or offset timestamp for a future appointment. If the
confirmed time is unusable, the existing email failure path handles the error
and the separate SMS path continues. The event identity, signing secret and
cancellation URL format are unchanged. New tokens expire at the start instant.
Existing links keep the expiry and boundary originally signed into them. No
emails were resent and no records were migrated. In-app cancellation, refund,
payment and Calendar coordination logic are outside this change.

Run `node tests/reschedule.cjs` on Node 22. All 52 affected scenarios passed
with fictional inputs and mocked Firebase, Calendar, email and SMS. The new
checks cover the confirmation and reschedule callers, UK clock changes, a
link older than 24 hours, both sides of the start boundary, invalid or missing
timestamps, invalid signatures and previously issued tokens.

Deploy the issuer and verifier together through the normal app release, keeping
the existing `CANCEL_TOKEN_SECRET`. Work can independently rerun the local
tests and verify the draft checkpoint before any separately approved deployment.

Verification used Node v22.24.0 on Linux. `node_modules/.bin/tsc --noEmit
--incremental false` and `npm run build` passed. The build used fictional
Firebase and Calendar configuration, a locally generated throwaway Firebase
build key, and Next's mocked Google Fonts responses. No production credentials
or operational records were used.

## New online booking handoff to Studio

Application checkpoint `c39297e8520dccb5c647b498cad6a3b400990ad9` on
`feature/studio-online-booking-handoff`, based on the verified deployed
`22e466295264001ec70ec6622d7c29fdfa5ffdd1` cancellation-expiry branch. Work owns
independent verification.

With separately approved `STUDIO_TRIMZI_ONLINE_CAPTURE=yes`, the existing
Calendar insert carries a private version marker and the original interval.
This adds no Studio call, and keeps accepting Calendar bookings when Studio
is down. The verified event itself is the durable source; the compatibility
fallback UUID is never sent to Studio. The Studio adapter later reads marked
events through its pinned Calendar reader. Do not set the flag for a deploy
that has not yet had its Studio reader and authority verified.

`node tests/reschedule.cjs` passed all 53 scenarios with mocked external
services, including opt-in and default-off registered/guest booking inserts.
The existing cancellation expiry and booking response remain unchanged.
No production provider, configuration or data was accessed.
