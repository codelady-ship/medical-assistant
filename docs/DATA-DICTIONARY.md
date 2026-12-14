# Data dictionary / Məlumat lüğəti — v0.1 (issue #3)

Schema source of truth: `backend/src/main/resources/db/migration/` (Flyway). Seed data: `db/seed/` — **synthetic only**.

## Provenance (on every clinical row)
| Column | Meaning |
|---|---|
| `source` | `GOVERNMENT` · `CLINIC` · `PATIENT` · `DEVICE` · `MEDICAL_AI` · `CENTRE` (#68, partner dialysis-centre staff) — set by the server from the caller's role, never by the client |
| `verification` | `UNVERIFIED` · `CLINICIAN_CONFIRMED` · `SOURCE_VERIFIED` |
| `entered_by` / `author_id` | `app_user.id` of who entered it |
| `created_at`, `updated_at`, `version` | `version` and `updated_at` are set by trigger on every update |
| `record_history` | previous row (jsonb) for every update/delete, per table |

Patient-entered values are always `PATIENT/UNVERIFIED`. A patient-entered lab value is also flagged `needs_review`, so it is never shown as a lab report (A068).

## Tables
| Table | Purpose | Notes |
|---|---|---|
| `app_user` | Accounts and role | Login comes with #2; FIN is never a credential. Roles include `centre_staff` (V15, #68): partner dialysis-centre staff, write-only with the patient's `dialysis-entry` consent |
| `organization` | Clinic, hospital, lab, pharmacy, dialysis centre | |
| `patient` | Unified profile | `fin_hmac` + `fin_ciphertext` (filled in #2), `fin_masked` for display; emergency contact only with consent (DB constraint) |
| `care_relationship` | Doctor ↔ patient treatment relationship | Required for doctor access |
| `consent` | Scoped (`summary`, `timeline`, `dialysis`, …), purpose, expiry, revocation | Checked on every request |
| `condition` | Diagnoses, chronic conditions, screening and biopsy results | |
| `procedure_history` | Surgeries / procedures | |
| `allergy_intolerance` | `allergy` / `contraindication` / `side-effect` kept as separate kinds | A059 |
| `medication_statement` | Current and past medications | Prescribing is out of scope |
| `observation` | Vitals, labs, lifestyle, symptoms, wellbeing, reproductive | `needs_review` + `review_reason` from data-entry plausibility checks (not clinical thresholds) |
| `clinical_note` | Encounter notes | Only the author edits (enforced in #3 follow-up / #12) |
| `dialysis_session` | Manually entered sessions | API comes in #6 |
| `medical_document` | Metadata for files in encrypted object storage | `encrypted` must be true |
| `audit_event` | Append-only access log | UPDATE/DELETE blocked by trigger. `entry_source` (V15, #68): source of a written entry, e.g. `CENTRE` for a centre-staff write, set on allowed **and** refused attempts; null for other events |
| `mental_health.session_note` | Psychology notes, separate schema | Not in the general timeline |
| `genetics.test_result` | Genetic results, separate schema | Not in the general timeline |
| view `patient_timeline` | Union of clinical tables, newest first | |

## Data-entry plausibility ranges (typo guards, not clinical ranges)
`body-weight` 2–400 kg · `systolic-bp` 40–300 mmHg · `diastolic-bp` 20–200 mmHg · `heart-rate` 20–250 /min · `body-temperature` 30–45 Cel · `blood-glucose` 0.5–50 mmol/L · `pain-score` 0–10 /10.
A value outside its range, or with the wrong unit, is still stored but flagged for manual review. It never triggers a clinical alert.

## Family and subscription (issue #5, `V2__family_subscription.sql`)
| Table | Purpose | Notes |
|---|---|---|
| `consent.granted_by` | Who granted the consent | The patient themself today; a legal representative later (B122) |
| `family_group` | A family, one owned per user | Admins cannot create or join |
| `family_membership` | Member, relation, `owner`/`member` role, `left_at` | Membership is social only — it never opens a record |
| `family_invitation` | One-time invitation, 7 days | Only `token_sha256` is stored; token goes in the request body, never a URL |
| `subscription_plan` | `individual` / `family` / `professional` / `clinic` entitlements, trial days, period | `price_minor` is **null until the owner sets it** (B128). Check constraint forbids `recordAccess`/`clinicalAccess`/`patientAccess` keys (B127) |
| `subscription` | Trial / active / cancelled / expired; at most one current per user | Expiry is applied lazily on read |
| `billing_event` | Trial start, renewal, cancel, resume | `provider` must be `sandbox` (B126); append-only trigger |

Record access is decided only by `AccessPolicy`: own record, treatment relationship, or the patient's active consent. It never reads `family_*` or `subscription*` tables. Leaving or being removed from a family revokes every `family-monitoring` consent between that person and the remaining members, in both directions.

## Dialysis sessions (issue #6, `V3__dialysis_sessions.sql`)
| Column | Meaning |
|---|---|
| `started_at` | Start time; must fall on `session_date` (Asia/Baku) |
| `pre_/post_weight_kg`, `pre_/post_systolic`, `pre_/post_diastolic`, `pre_/post_pulse`, `duration_min` | Ranges enforced by API **and** DB check constraints (data-entry ranges, not clinical thresholds) |
| `measured_fluid_removal_ml` | Fluid removal as **measured** by the team/machine; null when not measured. The API reports `weightChangeKg` separately and never derives fluid removal from weight (B136) |
| `symptoms` | Free-text symptom list |
| `device_ref` | `mock:<batch>` for mock imports; required exactly when `source = 'DEVICE'` |

Who writes: the patient (`PATIENT/UNVERIFIED`), a family member with consent scope `dialysis-entry` (`PATIENT/UNVERIFIED`, `entered_by` = family member), the treating team (`CLINIC/CLINICIAN_CONFIRMED`), mock import (`DEVICE/UNVERIFIED`). Patients and family may correct only their own unverified entries. Every change keeps the previous row in `record_history`. Nothing controls a dialysis machine.

Consent scopes now: `summary`, `dialysis` (read sessions), `dialysis-entry` (write sessions), `vitals` (read daily readings), `timeline`, `alerts`.
