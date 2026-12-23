# Test coverage and gaps / Test əhatəsi və boşluqlar

Owner rule (2026-12-06): nothing may stay untested. This file lists what IS tested and what is NOT yet.
A row leaves "Not yet tested" only when an automated test for it has run in a Codespace and in CI.

## Tested (automated)
| Area | Test | Kind |
|---|---|---|
| Backend security baseline, FIN ≠ auth | `backend/.../ApiBaselineTest` | integration |
| Data-mode guard, feature flags | `ConfigGuardsTest` | unit |
| OpenAPI 3.1 validity, refs, no FIN in URLs, public endpoints | `OpenApiContractTest` (swagger-parser) | contract |
| Patient records: access rules, consent revoke/expiry, admin denied, audit, provenance, history, append-only audit, sensitive schemas | `PatientRecordsTest` (embedded PostgreSQL 18) | integration |
| Synthetic-fixture guard | `scripts/check-synthetic.test.mjs` | unit |
| Prototype dialysis / PHQ-2 / GAD-2 signal rules | `src/rules.test.ts` | unit |
| Prototype store: FIN format, subscriptions, visibility, load/save | `src/store.test.ts` | unit |
| Link-code parsing (bug fixed: `/D/g` → `/\D/g`) | `src/linkCode.test.ts` | unit |
| Client-side encryption ↔ prototype server: backup round trip, server never sees plaintext/FIN, PIN lockout, overwrite protection, one-time ECDH link | `src/cloud.test.ts` | integration |
| Deleting the encrypted server copy (#80): PIN check and lockout, no silent re-creation by linked devices, upload/delete race, explicit resume, two-step UI, failure message | `src/cloud.test.ts`, `server/index.test.mjs`, `e2e/backup-delete.spec.ts` | unit, E2E |
| PIN recovery by e-mailed code (#80): data back under a new PIN, old PIN stops, after deletion, no account probing in answers, code limits also in parallel, encrypted escrow, off without provider | `src/recovery/recovery.test.ts`, `server/kv.redis.test.mjs` (real Redis, CI only), `e2e/pin-recovery.spec.ts` | unit, E2E. Real e-mail delivery (Resend) is not tested |
| Deletion-request form (#80): encrypted address, notice without personal data, limits, parallel requests, off without config, operator script | `server/deletion.test.mjs`, `e2e/deletion-request.spec.ts` | unit, E2E. Real e-mail delivery (Resend) and Upstash are not tested |
| Prototype server routing, AI-unavailable 503, input validation, verbatim-quote check, test isolation from real keys | `server/index.test.mjs` | integration |
| Rx reminders keep only verbatim label quotes; unmapped/unlabelled drugs never "verified"; evidence synthesis drops uncited claims | `server/ai-safety.test.mjs` (Gemini + APIs mocked) | unit |
| Landing/hero: no console errors, scroll-scrubbed video, reduced motion, keyboard, text size/contrast persistence, no horizontal overflow | `e2e/landing.spec.ts` (desktop + mobile) | E2E |
| Prototype login: bad FIN, PIN mismatch, login → encrypted backup → logout | `e2e/login.spec.ts` | E2E |
| Family: add member, dialysis entry, danger signal + 103; every menu screen renders; plans; doctor search not-found; psychologist desk; mobile bottom menu | `e2e/screens.spec.ts` | E2E |
| Visual system tokens (§04): colours, 8px controls, blue shadows, no violet/pink/WhatsApp green, no #000 text, mobile bottom menu | `src/design.test.ts` | unit |
| Accessibility: no serious/critical WCAG 2.1 A/AA issues (incl. contrast) on landing, high-contrast mode, family home, add member, menu screens, doctor desk | `e2e/a11y.spec.ts` (axe-core, desktop + mobile) | E2E |
| AZ/EN: dictionary parity, placeholders, safety wording; language switch, `<html lang>`, persistence, no AZ letters left in the EN shell | `src/i18n/strings.test.ts`, `e2e/i18n.spec.ts` | unit + E2E |
| Family & subscription (#5): invitations one-time/expiry/decline/revoke, plan member limit incl. pending, owner-only actions, **membership and subscription never grant record access** (B127), consent only by patient / only to family members / scope-limited, grantee relinquish, leave/remove revokes consents both ways, no invented prices, trial→sandbox renew→cancel→resume, append-only sandbox billing, admin-only plan page, unknown entitlement keys rejected (API + DB constraint), flag off → 404, audit | `FamilySubscriptionTest`, `ApiBaselineTest` (embedded PostgreSQL 18) | integration |
| Dialysis & daily readings (#6): server sets provenance, all session fields + units, weight change never reported as fluid removal, server + DB validation, caregiver entry only with `dialysis-entry` consent, denials audited, optimistic-lock edits with history, patients cannot rewrite clinic/device rows, mock import stored as DEVICE, no device-control endpoints, readings several per day by date/code, `vitals` scope, flag off → 404 before body validation | `DialysisTest`, `FamilySubscriptionTest` | integration |
| Dialysis UI (#7): trend series, gaps (missing data), review status, last-vs-previous/average comparison, server-mirrored validation, chat-text reader, core-API client mapping (weight change never becomes fluid removal) | `src/dialysis/*.test.ts` | unit |
| Dialysis UI (#7): chart with gap + reviewed/unreviewed points + table fallback, keyboard metric switch, comparison numbers, optional measured fluid, weight-change note, chat preview → confirm / edit, doctor view, phone layout, axe on the page | `e2e/dialysis.spec.ts`, `e2e/a11y.spec.ts` (desktop + mobile) | E2E |
| Logged-in header fits the viewport (language + log-out buttons on screen, no horizontal overflow) | `e2e/screens.spec.ts` (desktop + mobile) | E2E |

## Not yet tested — must be closed (owner rule)
| Gap | Plan | Target |
|---|---|---|
| Codespace run of `scripts/test-all.sh` | needs the `codespace` scope on the gh token (owner action) | as soon as granted |
| Psychologist session UI (voice, camera, AI turns, summary, family report) | E2E with `page.route('/api/psych/**')` mocks | #12 (day 6) |
| Research / evidence UI with results, clinician decisions | E2E with mocked `/api/evidence/*` | #14 |
| Rx check UI, lab report upload, evidence-file reader | E2E with mocked API + fixture PDF/image | #13 / #11 |
| Specialist directory booking, reviews, appointments cancel | E2E | #17 |
| Web-version linking UI (QR), PWA install, service worker offline shell | E2E (two browser contexts), offline mode | #4 |
| EN translation of the remaining screens (psychologist, evidence review, AI advice, computer link, staff screens) — login, family home, family panel, member page, guides, specialists and booking, subscription and the nurse desk are bilingual; the others are marked `lang="az"` with a note | add the texts to `src/i18n/inner.ts`, remove `<AzOnly>` in `App.tsx`, change `marked` to `translated` in `e2e/en-screens.spec.ts` | #40 |
| Family dashboard, invitation accept, plan/billing and admin plan screens (UI for #5) — the prototype UI still uses its local family list | wire UI to `/api/v1/family`, `/api/v1/plans`, `/api/v1/subscription`, `/api/v1/admin/plans` + E2E with mocked API | #5 follow-up |
| Dialysis UI against the live core API (the UI uses the browser store; `src/dialysis/api.ts` is unit-tested with mocked fetch) | needs #2 login + a deployed backend; then E2E against the API | #2 / release |
| `server/psych.mjs`, `server/explore.mjs`, `server/gemini.mjs` model fallback, `server/kv.mjs` Redis path | unit tests with mocked fetch/Gemini | #14 |

## Risks found while testing (prototype behaviour, not fixed by tests)
- Prototype login is FIN + PIN in the browser; FIN is stored in localStorage. Conflicts with ADR-0002 / B035; replaced by server auth in **#2**.
- Prototype doctor search opens any locally stored patient by FIN with no relationship check; the server rule is implemented and tested (backend), UI moves to it in **#9**.
- Prototype dialysis/BP/pulse limits (`DEMO_LIMITS`) are hard-coded and **not clinician-approved**; AGENTS.md requires clinician-configured thresholds (**#8**). The UI states that the doctor sets limits.
- Windows only: Playwright takes minutes to stop the prototype API server after the run; tests themselves take seconds. Linux CI/Codespaces are unaffected.
