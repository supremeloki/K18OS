# K18OS — Phase 7: Project Engine

Status: Phase 7 baseline merged in PR #9. Acceptance hardening is in PR #10; the initial CI run exposed one stale exact-object expectation in the data-layer test, which was updated to include the new normalized timeline fields. The final PR head still requires CI/browser acceptance.

## Scope
- Project metadata: goal, priority, blocker, risk, decision and scope-change record.
- Ordered phases with explicit status, dependency graph, timeline dates, per-phase blocker/risk/decision/scope metadata and deliverables.
- Every new deliverable requires an explicit acceptance criterion; legacy deliverables can be upgraded before completion.
- Tasks can be linked to a specific project phase; workspace validation enforces that the phase belongs to the linked project.
- Dependency state is protected in both directions: completed prerequisites cannot reopen while downstream phases remain complete.
- Dependency validation rejects missing references, self-dependencies and cycles.
- A phase cannot be activated/completed until its dependencies are complete.
- A phase cannot be marked done while any deliverable remains open.
- Project progress is derived only from completed deliverables. No deliverables means unknown, not 0%.
- Phase and deliverable management is available inline from project cards; task records can link to an exact phase.
- Timeline and bottleneck views expose blocked, dependency-waiting and overdue phases.

## Verification
- Pure project engine unit tests cover unknown progress, deliverable-derived progress, dependency integrity, dependency gating, phase completion gating, record creation, and reopening.
- Canonical source syntax, complete test suite, production artifact assertions, and desktop/mobile browser acceptance run in GitHub Actions.
- No production deployment is part of this phase.

## Acceptance gate
- [x] Project metadata fields are editable and persisted.
- [x] Phase creation and status changes are wired to workspace state.
- [x] Phase timeline dates and blocker/risk metadata are visible.
- [x] Deliverables require acceptance criteria before completion.
- [x] Tasks can link to project phases and are validated against project ownership.
- [x] Dependency reopening invariants are enforced.
- [x] Deliverables can be added and marked complete/reopened.
- [x] Dependency graph validation and dependency gating are enforced.
- [x] Progress derives from actual deliverable states; missing data remains unknown.
- [ ] CI and browser acceptance pass on the final phase commit.
