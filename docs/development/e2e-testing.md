# End-to-End Testing

## Purpose and Scope

Use Playwright to verify critical browser scenarios through the real UI when those scenarios are implemented. E2E tests complement domain unit tests and do not replace manual visual review or performance profiling.

This document defines testing rules, not an assertion that Playwright or any E2E command is currently installed on `main`. Inspect `package.json`, Playwright configuration, and existing scenarios before proposing or running commands.

## Execution Policy

- Run Smoke and Full Playwright suites only when the developer explicitly requests them.
- Never attach these suites to pre-commit, pre-push, build, CI, or deployment workflows.
- Do not silently install Playwright or browser binaries.
- Prefer targeted Vitest tests and static checks during normal development.
- Do not claim tests passed unless the commands were actually run.
- Do not use Playwright as the primary FPS or simulation benchmark.

## Scenario Design

- Exercise real user interactions (including actual canvas pointer input where appropriate).
- Ensure a scenario establishes its required state before asserting outcomes.
- For bugs, reproduce the defect first; add a regression that fails for the original behavior when feasible.
- Keep scenarios deterministic, with bounded waits and stable fixtures.
- Test domain invariants separately from UI effects and visual appearance.
- A test that verifies graph connections alone must not be described as proving vehicle safety or visual geometry.
- Never modify domain mechanics just to make an incorrect test expectation pass.

## Diagnostics

When UI scenarios require internal inspection, a development-only, read-only diagnostic interface may expose detached snapshots. Do not expose mutable collections, state setters, privileged mutation methods, or production-only internals.

Use diagnostics to confirm setup and domain outcomes, but use actual browser interaction to exercise user-facing behavior.

## Evidence and Failure Analysis

For a failing scenario, preserve the minimal reproduction, relevant assertion details, and available screenshots, traces, or videos. Review browser console errors and unexpected warnings. Report what was actually observed, distinguish confirmed failures from suspected causes, and do not claim a fix without verification.

## 3D and Geometry Limitations

Passing E2E tests does not prove that roads join visually, junction surfaces are continuous, vehicles follow smooth paths, or collision-free motion holds between sampled frames. Review rendered geometry, actual vehicle movement, and meaningful camera angles. For reported visual defects, compare before-and-after visual evidence where possible.

Do not carry old road geometry, routing, lane graph, or intersection assumptions into new scenarios without confirming that they match the newly approved architecture.

## Adding Scenarios

1. Identify the user-visible behavior and applicable domain invariant.
2. Reproduce failures through real UI interaction when possible.
3. Add focused unit or integration tests for domain logic.
4. Add a deterministic E2E scenario only when browser interaction is essential.
5. Run the relevant unit/static checks and requested E2E suite.
6. Review screenshots or movement visually where appearance matters.
7. Report commands, outcomes, unresolved issues, and relevant artifacts.
