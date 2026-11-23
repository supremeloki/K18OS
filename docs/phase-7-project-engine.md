# K18OS — Phase 7: Project Engine

Status: implementation on `feat/phase-7-project-engine`; awaiting CI and browser acceptance.

## Scope
- Project metadata: goal, priority, blocker, risk, decision and scope-change record.
- Ordered phases with explicit status, dependency graph and deliverables.
- Dependency validation rejects missing references, self-dependencies and cycles.
- A phase cannot be activated/completed until its dependencies are complete.
- A phase cannot be marked done while any deliverable remains open.
- Project progress is derived only from completed deliverables. No deliverables means unknown, not 0%.
- Phase and deliverable management is available inline from project cards; existing task/project links remain intact.

## Verification
- Pure project engine unit tests cover unknown progress, deliverable-derived progress, dependency integrity, dependency gating, phase completion gating, record creation, and reopening.
- Canonical source syntax, complete test suite, production artifact assertions, and desktop/mobile browser acceptance run in GitHub Actions.
- No production deployment is part of this phase.

## Acceptance gate
- [x] Project metadata fields are editable and persisted.
- [x] Phase creation and status changes are wired to workspace state.
- [x] Deliverables can be added and marked complete/reopened.
- [x] Dependency graph validation and dependency gating are enforced.
- [x] Progress derives from actual deliverable states; missing data remains unknown.
- [ ] CI and browser acceptance pass on the final phase commit.
