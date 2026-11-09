# Testing Guide

## Test Tools

- Vitest runs unit and integration tests.
- React Testing Library tests user-visible React behavior.
- `@testing-library/user-event` is available for realistic browser-like input.
- `@testing-library/jest-dom` provides DOM-specific matchers.
- TypeScript checks the project types without emitting files.
- ESLint checks source code quality.
- Prettier checks repository formatting.

Playwright covers explicitly requested browser-level scenarios when installed and configured. See [`e2e-testing.md`](./e2e-testing.md) for scope, diagnostic rules, and visual review limitations. Smoke and Full E2E suites are manual, never part of pre-commit, pre-push, build, or CI. Do not assume Playwright or specific E2E scripts exist on the current branch.

## Commands

Run the unit test suite once:

```bash
npm run test
```

Run Vitest in watch mode:

```bash
npm run test:watch
```

Run the other project checks:

```bash
npm run typecheck
npm run lint
npm run format:check
npm run build
```

## Current Tests

The current tests cover:

- `BrandHeader` rendering its project name and initial scene status.
- `useViewStore` transitioning the scene status to `ready`.
- Road editor angle snap and minimum segment validation.
- Straight centerlines and local pavement connections at shared road nodes.
- 90 degree, 140 degree, and consecutive straight-segment geometry.
- `useRoadEditorStore` retaining a completed road and clearing its draft.

The R3F canvas is not rendered by the current DOM tests because WebGL scene
behavior belongs to browser-level coverage. A future E2E test should verify that
the scene loads and that camera controls respond to user input.

## Testing Rules

- Run unit tests and relevant static checks for the changed logic.
- Run Smoke or Full Playwright suites only on explicit developer request; do not wire them into Git hooks, builds, or CI.
- Test each new game stage's domain behavior, not only UI presentation or graph topology.
- Reproduce a reported defect before changing implementation, and preserve a failing regression test when feasible.
- Never change gameplay, routing, or geometry solely to satisfy an incorrect test assumption.
- Automated test success does not establish visual correctness of 3D geometry or movement; review actual rendered results.
- For significant 3D changes, check real canvas interactions and visually inspect relevant screenshots or recordings.

- Add a unit test for new simulation or domain logic.
- Add a regression test for every bug fix.
- Test road network connections and routing separately from rendering.
- Test worker contracts separately from the simulation implementation when
  Web Workers are introduced.
- Use browser-level tests for critical UI flows once those flows exist.
- Do not use Playwright as the primary performance benchmark.
