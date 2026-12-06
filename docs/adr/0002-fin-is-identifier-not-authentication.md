# ADR-0002 — FIN is an identifier, never authentication

**Status:** Accepted for the sprint · 2026-12-06 · Issues #1, #2 (A024–A027, B025, B029, B035)

## Decision
- Login requires verified identity (myGov ID adapter later; sandbox OTP in the sprint). Knowing a FIN grants nothing.
- FIN is stored encrypted (AES-GCM, key outside the DB) plus a keyed HMAC for lookup; plain FIN never in URLs,
  logs, analytics, localStorage, issues or PRs. API takes FIN only in request bodies of authorised lookups.
- Doctor FIN lookup (#9) requires role + treatment relationship or valid consent, is rate-limited and audited.
- The current prototype's "FIN + 4-digit PIN" login (P001) is demo-only and will be replaced by server auth in #2.

## Consequences
Backend baseline denies every request that is not authenticated, even when a FIN is supplied (test
`ApiBaselineTest.finInQueryStringDoesNotBypassAuth`).
