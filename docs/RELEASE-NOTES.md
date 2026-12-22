# Release notes — v0.1 demo (sprint 4–10 Dec 2026)

**What this is:** a demo MVP that runs on synthetic data only. It is not a medical device and is not cleared for clinical use.
Live demo: https://medical-assistant-khaki.vercel.app (frontend prototype). The Spring Boot API ships with every module behind a feature flag, and every flag is off by default.

## Readiness gates (B245, B246, B250)
A change reaches `main` (production) only when all of these hold:

| Gate | Evidence |
|---|---|
| Lint, unit tests and build | CI `frontend` job |
| Backend integration tests on PostgreSQL | CI `backend` job (`mvn verify`, embedded PostgreSQL) |
| E2E on desktop and mobile, plus axe accessibility | CI `e2e` job (Playwright) |
| OpenAPI contract is valid, versioned and has no FIN in paths | `OpenApiContractTest` |
| Production keeps working after the merge | `prod-smoke` workflow (read-only; also runs every 6 h) |
| Health check | `GET /actuator/health` (public; no details exposed) |

**Clinical deployment is blocked** (B250) until all of these exist: clinical validation, legal and security approval, authorised integrations, and a data-protection review of any AI provider. Nothing in this release meets those conditions.

## Modules (backend flag → issue)
dialysis (#6) · family-accounts (#5) · clinical-alerts (#8) · doctor-fin-lookup (#9) · notifications (#10) · cpip (#11) · directory (#17) · research (#21) · psychology, chronic (#12) · prescriptions, fhir (#13) · pharmacy (#18) · imaging (#22) · **ai-assistant (#14) · risk-registry (#19) · translation (#23)**

## Login (#2, after the sprint)
- `POST /api/v1/auth/otp/start` with a sandbox number sends a 6-digit code to the sandbox outbox only. The answer is the same whether or not an account exists.
- `POST /api/v1/auth/otp/verify` returns a Bearer JWT (HS256, 15 min; `sub` = user id, `role`). Codes are stored as HMAC, used once, expire after 5 min and lock after 5 wrong tries; starts are limited to 3 per number per 15 min.
- FIN is never accepted for login. Demo accounts: patients +994000000001–003, doctors 101–102, family member 201, admin 901.

## Day 7 additions
- **#14 AI assistant "Medi".** Every message goes through the same safety steps:
  1. The crisis check runs first and works without any model. In a crisis the normal chat stops, emergency contacts are shown, and the message is not stored.
  2. Requests to prescribe or diagnose, and prompt-injection attempts, are caught and answered with a refusal.
  3. The provider is given only facts from the patient's own record.
  4. An output filter removes any sentence that contains a dose, a diagnosis or a percentage.
  
  Without an approved provider the assistant runs in **demo mode**, which is offline and deterministic. On the doctor's side, the assistant only shows data-quality, missing-data and contradiction suggestions. Each suggestion has a structured explanation and a doctor decision (accept, reject or investigate), and that decision changes nothing else in the record. Chat transcripts belong to the patient: doctors cannot open them. Requests are rate-limited per user.
- **#19 Model and evidence registry:**
  - The external models are registered as metadata only (CanRisk/BOADICEA, Gail, IBIS, BCSC, BRCAPRO, SCORE2, FINDRISC, KDIGO). Their licences are unconfirmed and none is enabled.
  - Validation runs compute AUROC, AUPRC, Brier score, sensitivity, specificity, PPV, NPV, calibration intercept and slope, and net benefit, overall and per subgroup.
  - Approval needs a validation run, a clinical lead, a confirmed licence and a second administrator. The database refuses any enabled model that has not been approved.
  - A risk-assessment request always returns 409, so **no risk is ever shown**.
  - The evidence registry accepts sources only from trusted publishers, over https on the publisher's own domain, and assigns an evidence level to each.
- **#23 Medical translation:**
  - Glossary terms are extracted from the source text.
  - The translation itself is written by a person.
  - A different clinician must validate it. Until then, readers see only the original.
  - Each report shows the country's rule (AZ, DE, GB or TR), and translated evidence is never applied automatically.

## Not complete / external dependencies (B249)
- **#2:** login works with a one-time code (sandbox SMS, +994000000xxx numbers only) and returns a 15-minute JWT. Still missing: a real SMS provider, refresh tokens and token revocation, MFA for staff, and verified-identity proofing (myGov/ASAN) — these need an agreement and a legal review.
- **AI:**
  - No real AI provider is approved or connected; the backend assistant runs in demo mode only.
  - The prototype's Gemini advisor (`server/`) runs separately and is not yet routed through this safety layer.
  - Not built yet: streaming, attachments, voice, read-aloud, adaptive questions, and the RAG/pgvector evidence search.
- **Risk:** no clinically approved model exists, and there is no triage, symptom analysis or test suggestion.
- **Security:**
  - Not done yet: malware scanning of uploads, CSRF protection for when cookie sessions are added, incident monitoring, OpenTelemetry/Prometheus, and encrypted backups with restore tests.
  - Load tests have not been run.
- **Pilot:** a pilot needs ethics, legal and clinical approval, consented and anonymised data, clinician feedback collection, and usage metrics. None of these exist.
- **Integrations:** government, device, payment and pharmacy integrations are sandbox-only.
- **Clinical sign-off:** these lists still need clinical review: emergency symptoms, crisis keywords, AI intent keywords, the translation glossary and the model data requirements.

## Backend deploy (Day 8)
- `backend/Dockerfile` builds the image, and `render.yaml` is a Render blueprint: a free web service. Since 22 Dec 2026 the synthetic demo database runs inside its container (#114). Render generates the secrets, nothing secret is in git, and data mode is synthetic only.
- CI job `docker` builds the image, starts it on PostgreSQL, and checks three things: health, a 401 without a token, and that OTP start works.
- CORS allows only the configured https origins (the Vercel demo) and sends no credentials.
- One-click deploy from the owner's Render account: https://render.com/deploy?repo=https://github.com/codelady-ship/medical-assistant
