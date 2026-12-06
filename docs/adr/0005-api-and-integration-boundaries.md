# ADR-0005 — Versioned REST API and integration boundaries

**Status:** Accepted for the sprint · 2026-12-06 · Issue #1 (A009, A019, A030, B009)

## Decision
- Public API under `/api/v1`, described in `docs/api/openapi.yaml` (contract first; endpoints marked `x-status: planned` are not implemented yet).
- Errors use RFC 9457 problem+json; no stack traces or identifiers in error bodies.
- External systems (TRƏS/e-health, myGov ID, labs, pharmacies, payments) sit behind adapter interfaces with sandbox
  implementations. FHIR R4 is the mapping format at the adapter boundary, not the internal model; FHIR is not a security protocol.
- Breaking changes go to `/api/v2`; additive changes stay in v1.
