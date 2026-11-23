# Phase 9 — Life Domains & Review System

Status: implementation updated; final acceptance remains pending the new CI run and browser verification.

## Canonical taxonomy

The implementation reuses K18Data.DOMAIN_REGISTRY as the single canonical metadata source. It contains the twelve stable IDs and Persian names defined by Phase 1:

career, ai, products, education, legal, health, finance, relationships, personal, network, learning, operations.

Registry entries describe scope, inputs, outputs and Hub grouping. They are not user records and are never auto-inserted into state.domains. Existing domain IDs and custom records remain intact. A user can create a canonical record from a registry entry or keep a custom domain.

## Review model

- Domain records are explicitly user-created.
- The Domains view shows all canonical registry entries with recorded/unrecorded and latest-review state.
- Each domain has a separate review history keyed by taxonomyId (or the custom domain ID).
- Review cadence is weekly or monthly.
- Review fields: wins/facts, blockers/risks, decision, next action and evidence.
- Empty reviews are rejected. Invalid dates and cadence values are rejected.
- Domain reviews are stored in the existing reviews collection; global weekly reviews remain separate and continue to render in the existing Review view.
- No synthetic score, rating, weight or default health/finance/relationship value is generated. Missing data remains Unknown.

## Acceptance matrix

| Requirement | Evidence/test |
|---|---|
| Exactly 12 stable IDs | registry cardinality and uniqueness test |
| Metadata-only registry | no automatic domain seed; UI create action is explicit |
| Existing and custom records | taxonomyId mapping; custom domains are not falsely mapped |
| Per-domain review history | domain isolation and descending date test |
| Weekly/monthly cadence | cadence validation and calendar-month due-date test |
| Real evidence required | empty review rejection |
| Invalid date rejected | strict ISO date test |
| No invented score | overview schema test asserts score/rating absent |
| Global reviews remain separate | app filters domainId reviews from global review UI |

## Data compatibility

No workspace collection is renamed or removed. The reviews collection is extended with optional domainId, period, decision, nextAction and evidence fields; existing global review records remain readable.


## Acceptance hardening

- Canonical registry remains metadata-only; user records are explicit and custom domains remain separate.
- Per-domain review histories require at least one real field and retain evidence/decision/next action; no score is generated.
- CI verifies all twelve IDs, unknown state, review isolation and monthly cadence. The final phase gate remains dependent on the new CI run.


## Duplicate prevention and validation

- A domain review is unique per `(domainId, period, date)`. Re-submitting the same period updates the existing record instead of creating a second countable entry.
- Strict schema validation rejects orphaned domain references, duplicate review periods, invalid timestamps, malformed evidence fields and empty domain reviews.
- When multiple review records share a date but differ by period, the latest valid `createdAt` determines the current overview state.
