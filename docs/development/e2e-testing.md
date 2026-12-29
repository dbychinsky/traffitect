# End-to-End Testing

## Purpose and Scope

Use Playwright to verify critical browser scenarios through the real UI.
E2E tests complement domain unit tests and do not replace manual visual review
or performance profiling.

The repository includes an independently runnable Playwright Test suite.
Playwright MCP remains available for manual exploration and visual inspection.
It is a separate tool and is not required to run the project E2E tests.

## Execution Policy

- Run Playwright E2E tests for relevant editor, Canvas interaction, and road
  construction changes.
- Do not run E2E tests for unrelated changes.
- Never attach these suites to pre-commit, pre-push, build, CI, or deployment workflows.
- Install Playwright and its browser binaries only as documented below.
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

## Installation and Commands

Install project dependencies and Chromium once:

```bash
npm install
npx playwright install chromium
```

The configured Vite server starts on `127.0.0.1:5187`.
The port is dedicated to E2E runs and fails fast if already occupied.

Available commands:

```bash
npm run test:e2e
npm run test:e2e:mobile
npm run test:e2e:headed
npm run test:e2e:ui
npm run test:e2e:report
```

Run one scenario by title:

```bash
npx playwright test e2e/asymmetric-roads.desktop.spec.ts \
  --project=chromium-desktop -g "A01"
```

The default command runs only the desktop project.
The desktop regression suite contains 20 independent scenarios: 14 road
construction scenarios (A01-A09, A11-A14 and A17) and six A10 automatic traffic
scenarios.
Construction coverage includes asymmetric profiles, curved construction, road
continuation, mixed-profile junctions, removal, Undo/Redo, network import/export
and standard road compatibility.
A10 covers both straight asymmetric orientations, curved roads, mixed-profile
T-junction and four-way traversal, concurrent four-way approaches, and traffic
pause, resume and reset controls.
The mobile command runs the `chromium-mobile-portrait` and
`chromium-mobile-landscape` projects against `e2e/asymmetric-roads.mobile.spec.ts`.
Each project runs eight scenarios for A15-A16 using emulated touch: all four
asymmetric profiles, curved drafts and cancellation, continuation and a
mixed-profile T-junction, unsupported-transition feedback, mobile camera
interaction, and automatic traffic.
These browser projects are device emulations, not physical-device acceptance.

The development-only lane-change fixture at `/dev/lane-change` retains straight
and curved four-lane roads and includes a one-way four-lane scenario for three
consecutive lane changes in each direction.
Its maneuver distance is calculated from vehicle speed, dimensions, lane
separation, local curvature, and remaining lane distance.
The targeted browser coverage checks disabled direction controls, active
maneuver controls, the 0.5-second signal lead, indicators, pause and cancellation,
progress, duration, reset, and repeated adjacent-lane changes.

`e2e/lane-change-traffic.desktop.spec.ts` covers the same page with the
multi-vehicle traffic presets: a safe maneuver with surrounding traffic,
requests rejected as unsafe, a rejection that appears after signaling, two
competing requests, two independent simultaneous maneuvers, and pause, cancel,
reset, and repeated requests.
It also checks that every spawned vehicle is rendered and that the controlled
vehicle is highlighted, through `data-rendered-vehicles` and
`data-controlled-vehicle` on the canvas.
The scenarios attach representative screenshots to each test's output.
The outcomes are decided by `VehicleSimulation`, not by the page.
The marking presets display the generated dashed and solid divider and cover
immediate marking rejection and rejection after signaling revalidation.
Their screenshots are browser evidence, not a continuous safety proof.

`e2e/traffic-statistics.desktop.spec.ts` and
`e2e/traffic-statistics.mobile.spec.ts` cover the Traffic statistics window: the
empty state, live values, the efficiency chart, pause, a road edit, scenario
restart, moving, collapsing, and the fit on small screens in both orientations.

`e2e/traffic-flow-overlay.desktop.spec.ts` reads rendered pixels to check that a
queue tints only its own direction of an asymmetric road, and builds roads while
the overlay is on.
`e2e/traffic-flow-overlay.mobile.spec.ts` checks the toggle and the legend.

`e2e/object-statistics.desktop.spec.ts` builds roads with the overlay on, selects
a road, a lane, and an intersection, and checks the reset after Undo and the
removal tool.
`e2e/object-statistics.mobile.spec.ts` checks selection by tap and the fit of the
window in both orientations.

`e2e/scenario-goals.desktop.spec.ts` checks that goal progress continues
after a traffic setting changes, and that play continues after the goals of an
imported scenario are reached.
`e2e/scenario-goals.mobile.spec.ts` checks the Goals window on small screens.

`e2e/autonomous-lane-changes.desktop.spec.ts` checks that the gameplay setting
is off by default and can be toggled in Sandbox and North Village.
Sandbox coverage preserves active traffic and assigned destinations while
toggling and editing the road, then checks sampled collision and deadlock
diagnostics.

The North Village comparison restarts the scenario and runs normal automatic
traffic for 46 simulation seconds with lane changes disabled and enabled.
It checks matching requested trip counts, similar simulation durations,
completed routes, assigned destinations, and sampled traffic conflicts.
The test attaches diagnostic snapshots, a video, a trace, and a JSON comparison
with average frame rate, active vehicle counts, and median and p95 render-loop,
vehicle-system, and simulation timings.
This profile describes the local desktop browser run and is not a
target-hardware benchmark or a performance threshold.
The captured automatic-traffic comparison did not trigger a lane change, so it
does not quantify the cost of an active maneuver.

Separate deterministic manual-route tests in both modes create an unsafe
stopped queue and verify that autonomous lane changes do not bypass the unsafe
source gap or redirect destinations.
These tests are not included in the automatic traffic performance comparison.

`e2e/autonomous-lane-changes-gameplay.desktop.spec.ts` imports a Sandbox map
from `e2e/fixtures/` or loads North Village and runs automatic traffic at high intensity for 110 simulation seconds in Sandbox and 180 in North Village.
Sandbox requires completed mandatory-turn and traffic-distribution lane changes.
North Village requires mandatory turns and either of the other two, because
passes are rare and frame timing decides whether one happens.
Both require stable destinations, arrivals only at assigned destinations, no lane
change reversed within five seconds, and no sampled conflict or deadlock.
The attached `lane-change-evidence` JSON lists every maneuver with its cause,
time, and outcome.
Driver parameters are the gameplay defaults.
To repeat a run manually, import the Sandbox file with "Files" and "Import from
file" or load North Village, and start automatic traffic at high intensity.
Both tests take a few minutes each and can run together:

```sh
npx playwright test e2e/autonomous-lane-changes-gameplay.desktop.spec.ts --project=chromium-desktop --workers=2 --fully-parallel
```

`e2e/road-service-depot.desktop.spec.ts` checks the depot preview, rotation,
placement, road access, removal, Undo, Redo, and a saved map.
`e2e/road-service-depot.mobile.spec.ts` covers placement and removal by touch.

`e2e/highway.desktop.spec.ts` builds a highway and changes its speed limit.

`e2e/junction-angle.desktop.spec.ts` checks that the editor explains and rejects
a road that joins another road at less than 20 degrees.

## Directory Structure and Artifacts

- `playwright.config.ts` defines browser projects, reporters, artifacts, and the
  development server.
- `e2e/` contains Playwright Test scenarios and reusable browser helpers.
- `test-results/` contains per-test output, screenshots, traces, and videos.
- `playwright-report/` contains the HTML report.

Generated test output and browser binaries are excluded from Git.
The HTML and terminal reporters run for each E2E invocation.
Scenario screenshots are attached to the HTML report.
Failure screenshots, traces, and videos are retained on failure.

Open the latest HTML report with `npm run test:e2e:report`.
Open a failed test trace with:

```bash
npx playwright show-trace test-results/<test-folder>/trace.zip
```

## Playwright MCP and Playwright Test

Playwright MCP is an agent-connected browser for interactive exploration,
debugging, and visual inspection.
It is useful for investigation but depends on the connected MCP environment.

Playwright Test runs from the repository with Node.js, its checked-in
configuration, and installed Chromium.
It provides deterministic assertions, isolated browser contexts, and
reproducible reports without an AI agent or MCP connection.
Use Playwright Test for regression coverage and MCP as a complementary manual
inspection tool.

## Diagnostics

When UI scenarios require internal inspection, a development-only, read-only
diagnostic interface may expose detached snapshots.
`window.traffitect.inspectRoadEditor()` reports editor selection and preview
state.
`window.traffitect.inspectRoadNetwork()` reports detached node and segment
topology, physical lanes, candidate and effective lane connections, trajectory
issues, and unavailable movement configuration keys.
`window.traffitect.inspectDepots()` reports depots and the road segment behind
each driveway.
`window.traffitect.inspectTrafficSession()` reports detached active vehicle
positions and routes, completed routes, automatic spawn attempts, observed
connections, junction admission metrics, conflicting connections, and blocking
diagnostics.
Do not expose mutable collections, state setters, privileged mutation methods,
or production-only internals.

Use diagnostics to confirm setup and domain outcomes, but use actual browser interaction to exercise user-facing behavior.
Road construction scenarios must select tools through the catalogue and use
Canvas pointer input.
Mobile Canvas confirmation scenarios use emulated touch input and the
user-facing construction controls.
Representative preview and committed Canvas screenshots are attached to the
HTML report for visual review.

## Evidence and Failure Analysis

For a failing scenario, preserve the minimal reproduction, relevant assertion details, and available screenshots, traces, or videos. Review browser console errors and unexpected warnings. Report what was actually observed, distinguish confirmed failures from suspected causes, and do not claim a fix without verification.

## 3D and Geometry Limitations

Passing E2E tests does not prove that roads join visually, junction surfaces are continuous, vehicles follow smooth paths, or collision-free motion holds between sampled frames. Review rendered geometry, actual vehicle movement, and meaningful camera angles. For reported visual defects, compare before-and-after visual evidence where possible.

Traffic E2E snapshots and screenshots are sampled browser evidence. The
concurrent-junction scenario checks sampled connection occupancy and requires
bounded completion after spawning stops; it does not prove collision safety
between browser samples. Fixed-step traffic tests separately verify collision,
route traversal, and junction conflict invariants.

Do not carry old road geometry, routing, lane graph, or intersection assumptions into new scenarios without confirming that they match the newly approved architecture.

## Adding Scenarios

1. Identify the user-visible behavior and applicable domain invariant.
2. Reproduce failures through real UI interaction when possible.
3. Add focused unit or integration tests for domain logic.
4. Add a deterministic E2E scenario only when browser interaction is essential.
5. Run the relevant unit/static checks and requested E2E suite.
6. Review screenshots or movement visually where appearance matters.
7. Report commands, outcomes, unresolved issues, and relevant artifacts.
