# Medical Assistant — agent execution contract

## Continue / davam
On each invocation, inspect open issues and PRs in this repository, including review threads and CI. Read docs/WEEK-PLAN.md and docs/SPRINT-STATE.json first. Select the earliest sprint day that still has unfinished issues (by completion, not calendar), then its lowest numbered unfinished issue. Resume its existing branch/PR rather than duplicate. If blocked, document why and pick only independent work. Never claim background execution.
 
## Sprint
December 4–10, 2026 inclusive (7 days, owner decision 2026-12-04; was 15 days). Issue→day map and milestones "Gün 1–7": docs/WEEK-PLAN.md. Issues #1–#15 plus #17–#19. Target: synthetic-data demonstrable MVP, not clinical production approval.
 
## Roles
Orchestrator coordinates backend, frontend, clinical-safety, security and QA tasks. Use separate agents only if actual agent runtime is available; otherwise perform these roles sequentially. Independent reviewer checks diff, tests, authorization and clinical safety; no self-approval or invented CI results. Human clinician approval is mandatory for clinical rules. No merge if checks fail or review is missing.
 
## Architecture
Preserve React/TypeScript/Vite prototype. Add Java 21/Spring Boot, PostgreSQL, versioned REST API and FHIR adapter boundary; optional Python AI service only when needed. FIN is identifier, never authentication; verified login, scoped consent, revocation, RBAC and audit on server. No real FIN or health data in demo, fixtures, logs or GitHub. Separate sensitive mental health records. Subscription does not confer clinical access.
 
## Frontend
AZ/EN, responsive, elderly-friendly text/contrast controls. Landing hero starts with human/robot hands reference https://www.istockphoto.com/photo/ai-technology-concept-machine-learning-robot-hand-touching-human-hand-to-connect-gm1481843906-509028191 ; use licensed or original substitute, never scrape stock. Scroll/touch transitions to supplied cyan holographic anatomy reference; reduced motion and keyboard fallback. Separate family, doctor, patient and admin dashboards.
 
## Safety
Dialysis first; manual session entry, trends, clinician-configured thresholds, alert acknowledgment. Never control a dialysis machine. No diagnosis, prescribing or unvalidated risk scoring. No live government, device, payment or pharmacy integration until authorization and validation. Clinical release requires legal/security/clinical review.
 
## Definition of done
Each day: branch sprint/dNN-implementation (NN = week day 01–07), code and tests, PR with issue link, actual lint/build/test evidence, independent review, merge only if approved, then issue closure. AZ and EN summary of changes, risks, blockers, next issue. Keep main stable. Never put patient identifiers in issues or PRs.

## Live demo (owner decision 2026-12-06, permanent)
The project was submitted to an external program; reviewers may open https://medical-assistant-khaki.vercel.app at any time. Production must always work.
- `main` deploys to production (Vercel). Merge to `main` only after the full suite passes: lint, unit, build, E2E desktop+mobile, backend, CI green.
- After every merge: wait for the Vercel production deploy, then the `prod-smoke` workflow (`playwright.prod.config.ts`, read-only, also every 6 h) must pass. Report the live link.
- If production breaks: revert `main` first, before any other work. Work in progress stays on branches/PR previews.
