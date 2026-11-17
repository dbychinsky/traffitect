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
- Rounded visual paths for 90 degree road corners.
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

## Intersection Stress Measurements

`src/traffic/vehicles/vehicleStress.test.ts` contains deterministic bounded
scenarios for X and T intersections, consecutive junctions, queues, mixed
fleets, directed road profiles, and curved acute approaches.

The test harness records active and waiting vehicles, connection occupancy,
reservation wait duration, maximum queue length, minimum observed following
gap, completed vehicles, and fixed-step update duration.

These measurements are test diagnostics, not a runtime debug panel or a browser
performance benchmark. Browser FPS and visual movement remain manual checks.

`src/traffic/vehicles/automaticTrafficGenerator.test.ts` covers seeded route
selection, valid directed routes, one-way restrictions, invalid trajectories,
safe spawning, Low/Normal/High fixed-time intervals, proportional runtime
reconfiguration, scheduler pause/resume behavior, active fleet limits,
lifecycle cleanup, and lane graph rebuilds after road edits.

`src/components/RouteControls/RouteControls.test.tsx` covers the automatic
intensity selector, displayed interval, automatic Pause/Resume controls, reset
preference preservation, and the existing manual Route A / Route B controls.

## Performance Baseline

M6.7.1 measurements use the Playwright MCP browser in an isolated context with
the same `1264 x 521` viewport, device pixel ratio `1`, initial camera, road
network, and disabled Lane Overlay. The reported browser cadence is measured
with `requestAnimationFrame` after a three-second warm-up and a twenty-second
sample. WebGL reports ANGLE on Direct3D11 with an NVIDIA GeForce GT 730.

The following results were recorded on the reference development environment.
The `10 vehicles crossing X/T` scenario initially spawned ten requested manual
vehicles but safe-spawn and completion reduced the observed active range during
the sample. The automatic scenario reached the ten-vehicle active limit.

| Scenario                    | Average FPS | Frame median / p95 / p99 (ms) | Long frames >50 ms | Active range | VehicleSystem / simulation p95 (ms) |
| --------------------------- | ----------: | ----------------------------: | -----------------: | -----------: | ----------------------------------: |
| 0 vehicles                  |        31.0 |            31.3 / 31.7 / 62.5 |                 20 |            0 |                           0.1 / 0.0 |
| 5 vehicles                  |        31.3 |            31.3 / 31.7 / 62.6 |                 14 |          0–5 |                           0.1 / 0.1 |
| 10 vehicles crossing X/T    |        30.8 |            31.3 / 31.7 / 62.7 |                 25 |          0–5 |                           0.2 / 0.2 |
| 10-vehicle automatic target |        31.0 |            31.3 / 31.8 / 62.6 |                 20 |         0–10 |                           0.3 / 0.3 |

The instrumented VehicleSystem timings were substantially below the full
browser frame time. In the automatic scenario the average simulation update was
`0.180 ms`, generator update `0.004 ms`, and mesh update `0.011 ms`; the maximum
observed values were `0.4 ms`, `0.3 ms`, and `0.1 ms`. Renderer statistics grew
from 21 draw calls and 414 triangles at the empty baseline to a median of 50
draw calls and 1,006 triangles at the automatic ten-vehicle target.

These measurements do not establish a GPU or compositor bottleneck. The
Playwright browser produced regular long-frame spikes while JavaScript vehicle
work remained small, so the current evidence points away from VehicleSimulation
as the primary cause. A Chrome Performance trace or an equivalent browser
profiler is required before changing rendering architecture or adding worker,
ECS, or instancing infrastructure. See
`src/performance/vehiclePerformanceMetrics.ts` for the dev-only browser harness.
