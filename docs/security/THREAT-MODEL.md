# Threat model / Təhlükə modeli — v0.1 (2026-12-06, issue #1)

Scope: synthetic-data MVP — React prototype, Spring Boot core, PostgreSQL (from #3), sandbox adapters.
Method: STRIDE per asset. Status: **draft by the implementing agent; needs independent security review.**

## Assets
FIN and identity data · health records (dialysis, labs, medications) · mental-health notes (separate) ·
genetic/family-tree data · consents · audit log · tokens and keys.

## Actors and trust boundaries
Patient, caregiver/family, doctor, psychologist, pharmacy, lab, researcher, admin, auditor, partner dialysis-centre staff (`centre_staff`, #68), anonymous internet.
Boundaries: browser ↔ API · API ↔ DB · API ↔ external adapters (myGov ID, TRƏS, lab, pharmacy, AI provider).

## Threats and controls

| ID | STRIDE | Threat | Control | Where / status |
|---|---|---|---|---|
| S-1 | Spoofing | Login with someone's FIN | FIN never authenticates; OTP/verified identity | ADR-0002; test in `ApiBaselineTest`; OTP in #2 |
| S-2 | Spoofing | OTP brute force / SMS pumping | Rate limit per phone+IP, attempt counter, uniform responses | #2 |
| T-1 | Tampering | Changing another patient's record (IDOR) | Object-level authorization on every record | #2/#3, negative tests |
| T-2 | Tampering | Editing another specialist's note | Author-only edit, versioned notes | #3/#12 |
| R-1 | Repudiation | Denying a data access | Append-only audit (who, when, what, legal basis) | #2 |
| I-1 | Info disclosure | FIN in logs/URLs/localStorage | Body-only, masked logs, HMAC lookup, encryption at rest | ADR-0002, #2; prototype localStorage to be removed |
| I-2 | Info disclosure | Error bodies leak data | problem+json, no stack traces | `application.yml` (implemented) |
| I-3 | Info disclosure | Admin browses records | Admin has no record access; masked UI | #2 |
| I-4 | Info disclosure | Mental-health / genetic data seen by wrong role | Separate module and scope, explicit consent scope | #12/#11 |
| I-5 | Info disclosure | Real data committed to Git | Synthetic guard in CI, `.gitignore` for `.env`, `server/data` | `scripts/check-synthetic.mjs` (implemented) |
| I-6 | Info disclosure | Data sent to AI provider | Minimised, consented context; demo mode without provider | #14 |
| T-3 | Tampering | Injected script (XSS), clickjacking | CSP without inline scripts, `frame-ancestors 'none'`, nosniff; React escaping; http(s)-only user links | `vercel.json`, `e2e/security-headers.spec.ts` (B240) |
| T-4 | Tampering | Cross-site request (CSRF) | No cookies; prototype API accepts only `application/json` and never approves a preflight; core API uses Bearer tokens with an origin allowlist | `server/index.mjs`, `CorsTest` (B240) |
| T-5 | Tampering | SQL injection | Values are bound parameters; a pattern test rejects quoted concatenation on one line (other forms rely on review) | `scripts/sql-params.test.mjs` (B240) |
| D-1 | DoS | Lookup/OTP flooding | Rate limits, request size limits | #2 |
| E-1 | Elevation | Revoked consent still grants access | Consent check on each request, no cached grants | #2 negative test |
| E-2 | Elevation | Break-glass abuse | Justification, time limit, post-hoc review | #9 |
| E-4 | Elevation | Partner dialysis-centre staff (`centre_staff`) read or write beyond their purpose | Write-only: dialysis sessions only, with an active patient `dialysis-entry` consent (re-checked per request, revocable); no read, export, alert or import access; consent API grants them only `dialysis-entry` for `care`; entries stored as source `CENTRE`, `UNVERIFIED`; allowed and refused attempts audited with `entry_source`; JWT role claim must be a known role | #68, `CentreStaffEntryTest` |
| E-3 | Elevation | Unauthenticated endpoint added by mistake | Deny-by-default security chain | `SecurityConfig` (implemented) |
| C-1 | Clinical safety | Software acts as diagnosis or controls a device | ADR-0004; no device writes; clinician-approved thresholds only | #6–#8 |

## Open items
- Key management (KMS/HSM) for FIN encryption keys — choose before any non-synthetic data.
- Data residency and cross-border rules (A012) — legal input required.
- Independent security review of this document — not done.
