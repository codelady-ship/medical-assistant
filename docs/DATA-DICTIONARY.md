# Data dictionary / Məlumat lüğəti — v0.1 (issue #3)

Schema source of truth: `backend/src/main/resources/db/migration/` (Flyway). Seed data: `db/seed/` — **synthetic only**.

## Provenance (on every clinical row)
| Column | Meaning |
|---|---|
| `source` | `GOVERNMENT` · `CLINIC` · `PATIENT` · `DEVICE` · `MEDICAL_AI` — set by the server from the caller's role, never by the client |
| `verification` | `UNVERIFIED` · `CLINICIAN_CONFIRMED` · `SOURCE_VERIFIED` |
| `entered_by` / `author_id` | `app_user.id` of who entered it |
| `created_at`, `updated_at`, `version` | `version` and `updated_at` are set by trigger on every update |
| `record_history` | previous row (jsonb) for every update/delete, per table |

Patient-entered values are always `PATIENT/UNVERIFIED`. A patient-entered lab value is also flagged `needs_review`, so it is never shown as a lab report (A068).

## Tables
| Table | Purpose | Notes |
|---|---|---|
| `app_user` | Accounts and role | Login comes with #2; FIN is never a credential |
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
| `audit_event` | Append-only access log | UPDATE/DELETE blocked by trigger |
| `mental_health.session_note` | Psychology notes, separate schema | Not in the general timeline |
| `genetics.test_result` | Genetic results, separate schema | Not in the general timeline |
| view `patient_timeline` | Union of clinical tables, newest first | |

## Data-entry plausibility ranges (typo guards, not clinical ranges)
`body-weight` 2–400 kg · `systolic-bp` 40–300 mmHg · `diastolic-bp` 20–200 mmHg · `heart-rate` 20–250 /min · `body-temperature` 30–45 Cel.
A value outside its range, or with the wrong unit, is still stored but flagged for manual review. It never triggers a clinical alert.
