# Phase 9 — Life Domains & Review System

Status: implementation hardening committed; BLOCKED pending successful current-head CI execution and responsive browser acceptance. A runner-allocation failure is not a test pass.

## Canonical taxonomy

The implementation reuses K18Data.DOMAIN_REGISTRY as the single canonical metadata source. On 2026-11-23 the user explicitly selected the PR #11 implementation as the taxonomy authority; it supersedes the alternative taxonomy proposed in the Phase 1 contract for this implementation. Do not silently replace these IDs/names with the Phase 1 proposal.

| Stable ID | Canonical Persian name |
|---|---|
| career | مسیر حرفه‌ای و شغل |
| ai | مهندسی هوش مصنوعی |
| products | محصولات و کسب‌وکارها |
| education | دانشگاه و پژوهش |
| legal | امور حقوقی و اداری |
| health | سلامت و آمادگی جسمانی |
| finance | مالی و دارایی |
| relationships | روابط و خانواده |
| personal | زندگی شخصی و ذهن |
| network | شبکه و حضور دیجیتال |
| learning | یادگیری و گواهی‌ها |
| operations | زندگی روزمره و عملیات |

Registry entries describe scope, inputs, outputs and Hub grouping. They are not user records and are never auto-inserted into state.domains. Existing domain IDs and custom records remain intact. A user can create a canonical record from a registry entry or keep a custom domain.

## Domain data model

- The workspace stores a dedicated `domainEntries` collection (schema v8) rather than overloading the domain record's descriptive fields.
- Each entry has a stable ID, domain ID, recorded date, controlled value type, value, optional unit, note, evidence URL and creation timestamp.
- Text, number, date, boolean, duration, currency and percentage values are supported. Numeric/duration/currency/percentage entries require an explicit unit; date and boolean values are strictly validated.
- Every entry declares its source kind: objective metric, qualitative self-assessment or qualitative observation. Objective metrics require a note or evidence URL. Self-assessment and qualitative observations remain text-only until a transparent scoring rubric is approved; no numerical self-assessment score is accepted.
- Entries must reference an explicitly created canonical or custom domain. Registry metadata alone cannot own an entry.
- The domain overview displays the latest recorded value and date; a domain without entries remains Unknown / ثبت‌نشده.
- Entry history is preserved and sorted by recorded date, then creation timestamp. Domain identity cannot be changed or deleted while entries/reviews depend on it.
- No aggregate score, hidden weighting or cross-entry double counting is performed; entries remain individually traceable.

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
| Per-domain review history | domain isolation, newest-first ordering (including same-day timestamp tie-break) and complete field rendering |
| Weekly/monthly cadence | independent latest weekly/monthly records, separate due states and calendar-month boundary tests |
| Real evidence required | empty review rejection |
| Invalid date rejected | strict ISO date test |
| No invented score | overview schema test asserts score/rating absent |
| Global reviews remain separate | app filters domainId reviews from global review UI |
| Review referential integrity | strict validation rejects orphaned domain IDs, invalid taxonomy IDs and duplicate `(domainId, period, date)` keys |
| DomainEntry persistence | schema-v8 migration, typed value/unit validation, explicit domain reference, dated history and backup compatibility tests |
| Objective vs subjective evidence | source-kind separation; objective provenance required; self-assessment remains qualitative until a rubric exists |
| Latest domain data | overview cards show latest recorded value/date; no entry remains Unknown |

## Data compatibility

No existing workspace collection is renamed or removed. The reviews collection is extended with optional domainId, period, decision, nextAction and evidence fields; existing global review records remain readable. The new domainEntries collection is additive and schema-v7 backups migrate with an empty collection.


## Acceptance hardening

- Canonical registry remains metadata-only; user records are explicit and custom domains remain separate.
- Per-domain review histories require at least one real field and retain evidence/decision/next action; no score is generated.
- Automated tests cover registry cardinality, unknown states, review isolation, cadence separation, DomainEntry schema/migration, typed values, provenance and backup round trips. Browser acceptance covers create, render, reload, backup/restore and mobile layout; the phase gate remains blocked until CI executes these tests and passes.


## Duplicate prevention and validation

- A domain review is unique per `(domainId, period, date)`. Re-submitting the same period updates the existing record instead of creating a second countable entry.
- Strict schema validation rejects orphaned domain references, duplicate review periods, invalid timestamps, malformed evidence fields and empty domain reviews.
- When multiple review records share a date but differ by period, the latest valid `createdAt` determines the current overview state.


## Implementation hardening (PR #11)

- Overview exposes independent weekly and monthly last-review dates, next-review dates and due states while preserving the existing `reviewDue` compatibility field.
- Domain cards show the latest state for both cadences; review history renders every non-empty review field rather than hiding all but one field.
- Registry metadata remains non-persistent. Reviews and DomainEntries must resolve to a user-created domain record through its record ID or preserved taxonomy ID.
- Schema v8 adds the `domainEntries` collection additively. Schema-v7 snapshots migrate to v8 with an empty collection; schema-v5/v6 migrations remain covered. The cloud API accepts v5–v7 snapshots for client-side migration and requires the new collection for v8 writes.
- Focused source/runtime assertions and syntax checks have been executed during implementation. The latest GitHub Actions run still needs a successful runner allocation; no passing CI or browser result is claimed until that run completes.


## Current verification blocker — 2026-11-23

- The current PR head's GitHub Actions job failed before executing any step: `runner_id: 0`, `steps: []`.
- The same allocation failure reproduced on both `ubuntu-latest` and the fallback `ubuntu-slim` labels. This is not a product-test failure and is not a passing result; it prevents the official test suite and Chromium desktop/mobile acceptance from running.
- The workflow runner was restored to `ubuntu-latest` after the `ubuntu-slim` fallback also failed before runner allocation.
- The GitHub Actions permissions/billing controls could not be inspected through the connected GitHub integration. No cause is asserted without evidence.
- Phase 9 remains **BLOCKED**. Do not merge or mark DONE until the repository's Actions runner allocation is restored, the workflow executes all steps successfully on the current SHA, and desktop/mobile browser acceptance passes.


## Blocker diagnosis — 2026-11-23

### GitHub Actions runner allocation

- The current verification job on commit `e64580a1647c19839f8bd391b7000fff3c1b9811` (run [#231](https://github.com/supremeloki/K18OS/actions/runs/45223148813), job `137862477985`) completed as failure with `runner_id: 0`, empty runner name, and `steps: []`. Fetching job logs returned `BlobNotFound`; the steps endpoint independently confirms an empty list.
- Reproduced on both `ubuntu-latest` and a temporary `ubuntu-slim` runner label. The temporary label change was reverted; the workflow remains on `ubuntu-latest`.
- This confirms the job is rejected before any workflow step executes. It does not identify whether the cause is billing/spending limits, repository Actions policy, an account-level restriction, or a GitHub runner orchestration fault. The GitHub connector cannot read the required billing and Actions settings. Do not alter repository visibility or disable security controls as a workaround.
- Required account-side diagnosis: check GitHub **Settings → Billing and licensing → Budgets and alerts / Actions usage** and **Repository Settings → Actions → General**. If budgets/payment and policy are clear, contact GitHub Support with run IDs `45222415294`, `45223042586`, `45223148813` and job IDs `137860146163`, `137862109313`, `137862477985`.

### Vercel private-repository author verification

- The Vercel project `k18os` is owned by Hobby team `loki ai team` and is linked to private repository `supremeloki/K18OS`. The team has one confirmed owner.
- The Vercel GitHub namespace lookup returned an empty list for the authenticated Vercel account. The latest deployment is `BLOCKED` and its troubleshooting link is the Vercel team-configuration guide. The current GitHub commit identity is `M.K. XVIII <kooroushmasoumi@gmail.com>`.
- Vercel's Hobby/private-repository rules require the commit author to resolve to the Hobby team owner through the Git provider login connection. The available Vercel integration cannot modify Account Settings → Login Connections.
- Required account-side fix: connect the GitHub account `supremeloki` to the Vercel account under [Vercel Account Settings → Login Connections](https://vercel.com/account/settings/authentication). After the connection is confirmed, push a fresh commit to trigger a new Preview check. Do not make the private repository public or upgrade the plan as a workaround without an explicit decision.

### Current gate

Phase 9 stays **BLOCKED** until (1) GitHub assigns a runner and the full CI + Chromium desktop/mobile tests pass on the current head, and (2) the Vercel author check is resolved or explicitly classified as non-required for the phase acceptance. No merge or DONE status is authorized by these checks alone.
