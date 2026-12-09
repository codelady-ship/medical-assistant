# FHIR R4 xəritələmə / FHIR R4 mapping (#13, A213)

**Status:** sandbox only. No government system (myGov, TƏBİB, TRƏS, e-Resept) has a technical or legal
agreement yet (A215, B214). `medassist.integrations.mode` must be `sandbox`; any other value stops start-up.
Code: `backend/src/main/java/az/medassist/core/fhir/`. Tests: `ClinicalServicesTest`.

## Export — `GET /api/v1/patients/{id}/fhir-bundle`
Bundle `type=collection`, tagged `urn:medassist:data-mode|synthetic`. Only the patient or a treating doctor.

| Internal | FHIR resource | Notes |
|---|---|---|
| `patient` | Patient | `id` = internal UUID. **No `identifier`: the FIN is never exported.** `birthDate` = year only. sex F/M/X → female/male/other |
| `observation` (numeric) | Observation | `status`: UNVERIFIED → `preliminary`, otherwise `final`. LOINC coding when mapped (table below), UCUM unit |
| `allergy_intolerance` (kind=allergy) | AllergyIntolerance | `verificationStatus`: UNVERIFIED → `unconfirmed`, otherwise `confirmed` |
| `prescription` (approved / revoked) | MedicationRequest | `intent=order`; status approved → `active`, revoked → `revoked`; drafts are never exported |
| `consent` (active) | Consent | `provision.type=permit`, period end = expiry, actor Practitioner / RelatedPerson, scopes as action text |

## Observation codes

| Internal code | LOINC | Display | UCUM |
|---|---|---|---|
| systolic-bp | 8480-6 | Systolic blood pressure | mm[Hg] |
| diastolic-bp | 8462-4 | Diastolic blood pressure | mm[Hg] |
| heart-rate | 8867-4 | Heart rate | /min |
| body-weight | 29463-7 | Body weight | kg |
| body-temperature | 8310-5 | Body temperature | Cel |
| blood-glucose | 15074-8 | Glucose [Moles/volume] in Blood | mmol/L |

Codes without a mapping are exported with `code.text` only and are **rejected** on import.

## Import — `POST /api/v1/integrations/fhir/import` (A208, A210)
Flow per entry: resourceType = Observation → `subject` must be `Patient/{patientId}` (patient link) → LOINC
code must be mapped → UCUM `valueQuantity.code` must match → `effectiveDateTime` with offset, not in the future.
Accepted rows: `source=GOVERNMENT`, `verification=UNVERIFIED`, `needs_review=true` (a sandbox is never a verified
source). `external_ref = adapter:entry-id` makes re-imports idempotent. Every call writes an append-only
`integration_sync` row (imported / duplicates / rejected + reasons, never values) and an audit event.
At most 500 entries per call. Caller: the patient or a treating doctor.

## Not yet (needs an agreement first)
Live endpoints, OAuth2 / SMART on FHIR, MedicationDispense, DiagnosticReport, Encounter, DocumentReference,
HL7 v2 (B216), e-Resept sync.
