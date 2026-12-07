# ADR-0004 — Clinical safety boundaries

**Status:** Accepted for the sprint · 2026-12-06 · Issue #1 (A001, A002, A015, B015, B016)

## Decision
- The product is decision support and screening referral. It does not diagnose, prescribe or produce unvalidated risk scores.
- Dialysis: manual session entry, trends, **clinician-configured** thresholds, alert acknowledgment. No control of, or writes to, any device.
- Thresholds and clinical rules ship disabled/empty; only a qualified human clinician can approve them. Agents never simulate that approval.
- AI output identifies itself, shows uncertainty and hands off to a clinician; demo mode is explicit when no provider is configured.
- No live government, device, payment or pharmacy integration until authorisation and validation; sandbox adapters only.
- SaMD intended-purpose classification (FDA CDS, EU MDR/IVDR, EU AI Act) must be done before any clinical use.
