# ADR-0001 — Modular monolith

**Status:** Accepted for the sprint · 2026-12-06 · Issue #1 (A003–A009, B002–B008)

## Context
Source documents describe ~16 backend domains (Identity, Patient, Provider Registry, Appointments, Clinical Records,
Mental Health, Medication Safety, Prescription, Pharmacy, Lab, Monitoring, Notification, AI Recommendation,
Evidence Registry, CPIP Risk Engine, Consent & Audit) and mention Kafka, Redis and microservices. The master prompt
and b.txt §458 limit v1 to a modular monolith without Kafka or microservices. One developer, 7-day sprint.

## Decision
- **Frontend:** keep the existing React + TypeScript + Vite prototype (`src/`); add routing and a data-fetching layer when screens move to the API.
- **Core backend:** one Spring Boot 3.5 / Java 21 application in `backend/`, package per module under `az.medassist.core.<module>`.
  Modules call each other through Java interfaces; no module reads another module's tables.
- **Database:** PostgreSQL, one schema per module where practical; Flyway migrations (issue #3).
- **Mental-health records:** separate module and schema with its own access policy (A049).
- **AI service:** optional Python/FastAPI service only when a feature needs it (B005); not created in the sprint until then.
- **Not in v1:** Kafka (in-process domain events instead), Redis (optional cache, never source of truth — B006),
  service split. Each can be introduced later behind the existing module interfaces.
- Existing Node prototype server (`server/`, `api/`) stays for the demo until each feature has a Spring endpoint; it must not gain new clinical logic.

## Consequences
+ Single deployable, simple CI, transactions across modules where needed.
+ New disease modules (A003/A005) are new packages with their own data model and validation notes.
− Module discipline is by convention; an ArchUnit test should enforce package boundaries (follow-up in #3).
− Scaling is vertical until a module is split out.
