# ADR-0003 — Synthetic data only

**Status:** Accepted for the sprint · 2026-12-06 · Issue #1 (B014, A018, A048)

## Decision
- The backend refuses to start unless `medassist.data-mode=synthetic` (`DataModeGuard`).
- Fixtures live in `fixtures/synthetic/`, use `SYN#####` identifiers (8 chars, cannot be a real 7-char FIN),
  `@example.org` e-mails and `+994000000xxx` phones. `scripts/check-synthetic.mjs` enforces this in CI.
- Real patient, genetic or mental-health data require legal basis, ethics approval, consent and a security review first.
  Changing the data mode is a release decision, not a code change an agent may make.
