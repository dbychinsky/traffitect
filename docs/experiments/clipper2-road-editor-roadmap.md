# Traffitect Clipper2 Road Editor Roadmap

**Status:** M3.2 implementation complete - awaiting manual browser acceptance
**Target branch:** `experiment/clipper2`
**Target worktree:** `D:\projects\traffitect-clipper2`
**Reference worktree:** `D:\projects\traffitect` (read-only)
**Last reviewed:** 2026-10-19
**Tested revision:** local working tree; M3.2 task `bd2606b`

## Goal And Scope

Build a reliable road geometry foundation and a small browser Road tool before
adding routing, lanes, traffic simulation, or persistence.

## Phase 0: Baseline

Completed. The isolated Clipper2 adapter, exact legacy fixtures, coverage
diagnosis, thin-feature limitation, geometry contract, and browser milestone
specification are retained in the experiment.

## Phase 1: Geometry Foundation

**Status:** Complete.

### Implemented Modules

- `src/geometry/roadGeometryTypes.ts` defines source graph models, compiled
  geometry, split mappings, diagnostics, and the typed result contract.
- `src/geometry/roadGeometryCompiler.ts` builds canonical full-width straight
  corridors, detects endpoint/interior intersections, creates deterministic
  junction IDs, emits split pieces, unions the authoritative surface, and
  rejects invalid or unsupported inputs without partial output.
- `src/geometry/roadGeometryTriangulation.ts` triangulates disconnected regions
  and regions with holes while checking exact lattice area.
- `src/geometry/clipper2Adapter.ts` remains the isolated Boolean backend.

### Accepted Configurations

Focused Vitest coverage demonstrates:

- one straight segment with world area `20` for length `10` and width `2`;
- endpoint-connected roads with `junction-node-*` identity;
- perpendicular crossing with four split pieces;
- diagonal nonzero-angle crossing with four split pieces;
- T-junction with deterministic `junction-t-*` identity;
- reversed segment endpoint order and reversed input record order;
- disconnected components;
- holes and disconnected triangulation components;
- exact triangle area, positive winding, and no degenerate triangles;
- zero-length, unsafe conversion, and collinear overlap rejection.

### Invariants

- `REQUIRED` is independently derived from source corridors.
- `PRODUCED` is derived from compiled segment corridors.
- `PARTITIONED` is derived from the triangulated surface.
- Both directions of coverage difference and symmetric difference are checked.
- Triangle area is compared using exact lattice `BigInt` arithmetic.
- Stable source IDs, junction IDs, split piece IDs, and canonical output order
  are preserved independently of input record order.

### Known Unsupported Cases

- The exact legacy one-lattice-step triangle with doubled area `193341` is
  rejected by the adapter as `POSITIVE_AREA_LOST`.
- The legacy material browser candidate is retained as regression data but is
  not compiled by this small Phase 1 compiler. Its exact legacy missing area is
  `0.4215177766000001` across the three recorded components.
- Collinear overlapping segments are rejected as
  `UNSUPPORTED_PARALLEL_OVERLAP`.
- No fallback to the legacy Boolean implementation is used.

## Phase 1 Verification

- `npm test`: 4 test files and 20 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- Prettier check is limited to changed files and passed.
- `git diff --check`: passed.
- The existing Vite development server at
  `http://127.0.0.1:5180/` returned HTTP 200; it was not stopped or replaced.
- `npm run architecture:check` is unavailable because no such package script
  exists.
- Playwright and full browser E2E were not run.

## Phase 2: Browser Vertical Slice

**Status:** Accepted by the user; implementation retained for later phases.

### Implemented Modules

- `src/editor/roadEditorTransaction.ts` snaps intentional node and centerline
  endpoints, creates stable source IDs, and compiles candidate networks.
- `src/state/roadEditorStore.ts` owns the active tool, accepted network,
  accepted compiled geometry, construction preview, and last rejection.
- `src/state/roadEditorDebug.ts` exposes a read-only development snapshot at
  `window.__TRAFFITECT_TEST__.getSnapshot()`.
- `src/scene/compiledPavementGeometry.ts` converts the compiler lattice into
  one top-facing disposable `THREE.BufferGeometry`.
- `src/scene/CityScene.tsx` handles ground input, preview, Escape cancellation,
  orbit-gesture filtering, and non-raycastable pavement/preview meshes.
- `src/components/RoadToolPanel/` provides the Road tool selector, status,
  counts, cancel action, and compiler diagnostics.

### Implemented Behavior

- A first left click starts a straight road construction.
- Pointer movement changes preview only and never publishes source geometry.
- A second left click compiles and atomically publishes the candidate on success.
- Success returns to the ready-to-start state for successive roads.
- Existing nodes and centerlines are snapped intentionally within a small
  documented interaction radius.
- Crossings, diagonal crossings, endpoint connections, and T-junctions use
  the Phase 1 compiler topology and split mappings.
- Escape and the Cancel button clear unfinished construction without deleting
  accepted roads.
- Rejected candidates preserve the accepted network and compiled pavement while
  retaining the candidate and exact diagnostics after pointer movement.
- Accepted pavement is rendered as one mesh from authoritative compiled
  triangles; per-road and per-junction asphalt meshes are not rendered.

### Phase 2 Verification

- `npm test -- --run`: 7 test files and 29 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- Targeted Prettier check for changed files: passed.
- `git diff --check`: passed.
- Full repository `format:check` still reports pre-existing formatting issues in
  untouched baseline files; they were not mass-formatted.
- `npm run architecture:check` is unavailable because no such package script
  exists.
- The user reported successful manual checks on the new editor at
  `http://127.0.0.1:5180/`: straight road, orthogonal and diagonal crossing,
  T-junction, repeated construction, orbit drag, Escape cancellation, and
  zero-length rejection/diagnostic.
- Playwright and full browser E2E were not run.

### Known Limitations And Next Phase

- Phase 2 interaction was manually confirmed by the user on port `5180`,
  including the T-junction and `ZERO_LENGTH_SEGMENT` diagnostic.
- This editor intentionally does not add lanes, markings, routing, traffic,
  persistence, undo/redo, or legacy B1-B5 migration.
- Phase 3 geometry robustness is recorded below.

### Manual Browser Acceptance

- [ ] Road tool is visible and selected.
- [ ] Draw one straight segment with two clicks.
- [ ] Draw another road across it and verify the intersection without spikes.
- [ ] Draw a diagonal crossing and a T-junction.
- [ ] Build three or more consecutive segments and verify completion.
- [ ] Orbit or drag the camera without placing a road.
- [ ] Press Escape during preview and verify accepted roads remain.
- [ ] Right-click during preview cancels it without changing accepted roads,
      history, or geometry; the browser context menu does not appear.
- [ ] Right-button camera drag does not update the preview or trigger Select or
      Upgrade actions; middle-button orbit and wheel zoom remain unchanged.
- [ ] Trigger invalid construction and verify accepted geometry is unchanged
      while rejection diagnostics remain visible.
- [ ] Inspect for cracks, overlaps, missing fill, and incorrect winding.
- [ ] Capture a screenshot and development snapshot for any discrepancy.

## Phase 3: Geometry Robustness

**Status:** Accepted by the user; implementation retained for later phases.

### Implemented Modules

- `src/geometry/phase3Fixtures.ts` defines deterministic supported fixtures for
  short roads, orthogonal/diagonal/acute crossings, close junction chains, a
  `2x2` grid, a closed loop, a crossing with a nearby T-junction, and
  disconnected directions.
- `src/geometry/phase3GeometryRobustness.test.ts` checks exact required,
  produced, and partitioned coverage, both-direction differences, symmetric
  difference, triangle winding, uniqueness, determinism, and typed rejection.
- `src/geometry/phase3GeometryBenchmark.test.ts` records bounded compilation
  timing with warmup and sample counts without imposing a speed target.
- `src/geometry/clipper2Adapter.ts` now exposes constrained Clipper2 polygon
  triangulation through the existing pure geometry adapter.
- `src/geometry/roadGeometryTriangulation.ts` validates constrained triangulator
  output against exact component area and preserves component identity.
- `src/geometry/roadGeometryCompiler.ts` rejects distinct intersections that
  collapse to one lattice key as `AMBIGUOUS_INTERSECTION`.
- `docs/experiments/clipper2-phase-3-regression-catalog.md` records fixture
  areas, topology counts, explicit rejections, legacy status, and benchmark
  results.

### Supported Geometry Evidence

All supported fixtures have zero exact missing/added/symmetric-difference area,
positive nondegenerate unique triangles, and deterministic output. The measured
world areas are:

- `short-positive-road`: `0.002`.
- `orthogonal-crossing`: `76`.
- `diagonal-crossing`: `109.1375635832`.
- `acute-crossing`: `60.398041188200004`.
- `close-junction-chain`: `22`.
- `two-by-two-grid`: `224`.
- `closed-rectangular-loop`: `116`.
- `crossing-with-nearby-t-junction`: `90`.
- `disconnected-diverse-directions`: `56.97064`.

The `two-by-two-grid` output remains byte-identical after reversing segment
directions and record insertion order. The editor transaction also rejects
duplicate construction atomically with `DUPLICATE_SEGMENT`.

### Root Causes And Corrections

- The previous ear-clipping hole bridge could not triangulate the concave outer
  boundary generated by a grid or loop. The compiler now uses the constrained
  triangulation operation from the existing Clipper2 adapter and independently
  checks every component's exact doubled lattice area.
- The previous topology event merge used only the rounded lattice key. Distinct
  world intersections could therefore be silently merged. The compiler now
  rejects that condition with `AMBIGUOUS_INTERSECTION` and source segment IDs.
- No tolerance, `SNAP_GRID`, positive-area policy, z-offset, render ordering,
  or fallback Boolean engine was changed.

### Legacy And Thin-Feature Status

- The original 13-node/14-segment `FORBIDDEN_SURFACE` candidate remains
  preserved as historical adapter evidence and is not claimed as a new-model
  compiler fixture.
- The original 17-node/21-segment `MATERIAL_PARTITION_MISMATCH` candidate and
  `lastGeometryRejection.candidateNetwork` remain preserved. Its legacy
  `COVERAGE_MISSING` value is `0.4215177766000001`, with the documented two
  `node-8` components and one `node-17` thin-corridor component.
- The exact thin triangle with doubled lattice area `193341` remains rejected
  as `POSITIVE_AREA_LOST` by `clipper2-ts@2.0.1-18`.
- Zero-length, collinear overlap, unsafe/non-finite input, duplicate editor
  construction, and collapsed distinct intersections remain explicit typed
  rejection cases.

### Phase 3 Verification

- `npm test -- --run`: 9 test files and 42 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- The Phase 3 bounded benchmark passed 25/25 samples for each of four fixtures.
- Targeted Prettier checks for the Phase 3 files passed after formatting the
  changed geometry modules; the full repository check still reports unrelated
  baseline formatting issues.
- `git diff --check`: passed.
- `npm run architecture:check` is unavailable because no such package script
  exists.
- Playwright and full browser E2E were not run.

### Phase 3 Manual Browser Acceptance

- [ ] Repeat the Phase 2 straight road, crossing, T-junction, repeated
      construction, orbit, Escape, and rejection recovery checks on the current
      build.
- [ ] Inspect close junction chains for cracks, spikes, overlap, or missing
      fill.
- [ ] Build and inspect a `2x2` grid with multiple intersections.
- [ ] Build and inspect a closed rectangular loop and its inner opening.
- [ ] Trigger a duplicate or collapsed/invalid construction and verify the
      accepted network and pavement remain unchanged with diagnostics visible.
- [ ] Inspect `window.__TRAFFITECT_TEST__.getSnapshot()` after a rejection.

Phase 3 was manually accepted by the user before Phase 4.1. The checklist above
retains the detailed regression record. Phase 4.1 implementation is recorded
below.

## Phase 4.1: Road Management

**Status:** Accepted by the user; implementation retained for Phase 4.2.

### Implemented Modules

- `src/editor/roadSelection.ts` selects source centerlines with a bounded
  zoom-aware world tolerance and deterministic nearest/ID tie-breaking.
- `src/editor/roadProfileCatalog.ts` defines the bounded editor profile catalog:
  `local` width `2` and `wide` width `4` world units.
- `src/editor/roadEditorTransaction.ts` creates deletion and profile-edit
  candidates while preserving source IDs and removing only orphan nodes.
- `src/state/roadEditorStore.ts` owns selected source identity, profile edits,
  deletion, Escape priority, atomic recompilation, and operation diagnostics.
- `src/scene/CityScene.tsx` handles Select-mode source hit testing and renders a
  separate non-raycastable source centerline highlight.
- `src/components/RoadToolPanel/` exposes Select/Road tools, selected source ID,
  profile selector, clear selection, delete action, and diagnostics.
- `src/editor/roadSelection.test.ts`,
  `src/editor/roadManagementTransaction.test.ts`,
  `src/components/RoadToolPanel/RoadToolPanel.test.tsx`, and the extended
  `src/state/roadEditorStore.test.ts` cover the Phase 4.1 state and geometry
  behavior.

### State And Mutation Semantics

- Select mode clicks source centerlines, never derived split pieces or triangles.
- Empty ground clears selection; Escape cancels construction first and clears
  selection on a subsequent Escape.
- Switching tools clears unfinished construction, preview, and stale selection.
- Delete creates a candidate from `RoadNetwork.segments`, removes unreferenced
  nodes, preserves shared nodes and keeps profiles registered, including on an
  empty accepted network.
- Profile edits preserve the selected source segment ID and recompile the whole
  network using the profile definition, not rendered triangle mutation.
- Valid edits publish candidate network and compiled geometry atomically.
- Rejected edits retain the previous network, compiled geometry reference,
  selection, and visible diagnostic with operation metadata.
- The accepted pavement remains one authoritative compiled union mesh. The
  selected centerline highlight is an independent line overlay and is excluded
  from raycasting.

### Phase 4.1 Verification

- `npm test -- --run`: 12 test files and 57 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- Targeted Prettier check for Phase 4.1 files: passed.
- `git diff --check`: passed.
- `npm run architecture:check` remains unavailable because no such package
  script exists.
- Full repository formatting retains the previously documented unrelated
  baseline issues; no mass-formatting is planned.

### Phase 4.1 Manual Browser Acceptance

- [x] Draw three roads including a crossing, then switch to Select.
- [x] Select an individual source road and verify highlight and source ID.
- [x] Change profile to wide and back; verify no holes, spikes, or overlaps and
      no logical changes to other roads.
- [x] Delete one road at a crossing; verify the other survives and junctions
      update.
- [x] Delete the last road; verify no ghost asphalt or stale selection.
- [x] Build a closed loop, delete one side, and verify remaining pavement and
      inner opening.
- [x] Click empty ground, press Escape, and switch tools without unwanted
      editing.
- [x] Drag the camera in Select and Road modes without unwanted editing.
- [ ] Trigger rejected profile editing and verify previous geometry remains with
      diagnostics, if naturally reproducible.
- [ ] Build a new road after editing and verify preview, snapping, and
      construction. Construction completion was observed; preview and snapping
      were not independently verified.

Phase 4.1 was manually accepted by the user before Phase 4.2. The checklist
above retains the detailed interaction record. Phase 4.2 is recorded below.

## Phase 4.2: Undo / Redo

**Status:** Implementation complete - awaiting manual browser acceptance.

### Implemented Modules

- `src/editor/roadEditorHistory.ts` provides immutable-by-value source-network
  cloning and the bounded capacity of `50` accepted history steps.
- `src/state/roadEditorStore.ts` routes construction, deletion, and profile
  changes through one accepted-edit boundary and adds Undo/Redo restoration.
- `src/editor/roadEditorKeyboard.ts` maps Ctrl/Cmd Undo and Redo shortcuts while
  preserving native history in editable controls.
- `src/components/RoadToolPanel/` provides accessible Undo and Redo controls
  with disabled states and keyboard tooltips.
- `src/scene/CityScene.tsx` handles global editor shortcuts without allowing
  repeated keydown, text fields, camera gestures, or pointer movement to create
  history commands.
- `src/state/roadEditorDebug.ts` continues to expose the read-only bridge; its
  snapshot now includes history depths/capacity, command metadata, stable source
  IDs, and restore diagnostics.

### History And Mutation Semantics

- `past` stores cloned accepted predecessor networks and `future` stores cloned
  undone networks; compiled Three.js geometry is never stored in history.
- One successful construction, deletion, or profile change creates exactly one
  history step. Preview, pointer movement, selection, tool changes, Escape,
  rejected edits, and no-op edits do not.
- A successful edit after Undo clears the Redo branch. Rejected and no-op edits
  preserve it.
- Undo and Redo recompile the requested network before atomically publishing the
  restored network and compiled geometry. Failed restoration leaves network,
  geometry, and history pointers unchanged and exposes a typed diagnostic.
- Undo/Redo cancels unfinished construction, clears invalid restored selection,
  clears stale rejection state on success, and preserves the current tool.
- Empty networks are valid history states, including Undo/Redo around deletion
  of the last road.

### Phase 4.2 Verification

- `npm test -- --run`: 14 test files and 77 tests passed.
- Targeted history/store/UI/keyboard tests: 4 test files and 32 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- Targeted Prettier checks for changed Phase 4.2 files: passed.
- `git diff --check`: passed.
- `npm run architecture:check` remains unavailable because no such package
  script exists.
- Full repository formatting retains the previously documented unrelated
  baseline issues; no mass-formatting is planned.
- Playwright and full browser E2E were not run.

### Phase 4.2 Manual Browser Acceptance

- [ ] Draw one road; Undo removes it; Redo returns it exactly.
- [ ] Build a crossing; Undo removes only the latest road; Redo restores the
      crossing without cracks.
- [ ] Select and delete a road; Undo restores it; Redo deletes it.
- [ ] Change local to wide; Undo/Redo restores each width without ghost
      pavement.
- [ ] Undo several operations and make a new road; Redo becomes unavailable.
- [ ] Use Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y, and toolbar buttons.
- [ ] Start a preview and use Undo without a stuck preview or new road.
- [ ] Keep native Undo/Redo behavior in editable UI fields.
- [ ] Orbit camera, select, cancel, and trigger rejected construction without
      changing history depths.

Phase 4.2 is not finally accepted until these browser scenarios are confirmed
by the user. Phase 4.3 and later phases have not been started.

## Migration M1: Legacy Straight Source-Network Adapter

**Status:** Implemented. M2 is recorded below.

### Implemented Modules

- `src/geometry/legacyRoadNetworkAdapter.ts` validates the source-grounded
  legacy in-memory network shape and returns the current `RoadNetwork` without
  importing the legacy worktree.
- The adapter preserves node and segment IDs, endpoint direction, explicit
  profile identity, and legacy type fallback semantics.
- `profileMappings` preserves legacy lane counts, lane width, labels, and
  material roles outside the current width-only compiler profile.
- Unsupported cubic records fail atomically with typed source-specific
  diagnostics and retained control-point metadata.
- `docs/experiments/clipper2-legacy-source-adapter-contract.md` records the
  schema, API, profile units, diagnostics, limitations, and M2 boundary.

### M1 Verification

- `src/geometry/legacyRoadNetworkAdapter.test.ts`: 8 tests passed.
- Targeted geometry/editor/store/UI Vitest run: 12 test files and 82 tests
  passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- Targeted Prettier check for M1 files and updated documents: passed.
- `git diff --check`: passed with existing line-ending normalization warnings.
- A source-grounded six-segment Region 01 straight subset adapts and compiles
  through the current `compileRoadGeometry` with exact required/produced area
  equality.
- Unknown profiles, missing nodes, duplicate IDs, invalid coordinates, invalid
  widths, missing references, inconsistent profile/type data, unsupported
  elevation, and cubic records are rejected without partial output.
- The current editor profile catalog and compiler contracts were not changed.
- Region loading, scenery, camera framing, curves, routing, lanes, traffic, and
  the legacy B1-B5 Boolean stack remain outside M1.

### M1 Boundary

M1 ends at the pure source-network compatibility boundary. Region loading,
scenery, camera framing, and Upgrade interaction are documented in the M2
section below. M2 does not migrate traffic, cubic geometry, or the legacy
Boolean stack.

## Migration M2: Region 01, Camera, And Upgrade Tool

**Status:** Implemented - awaiting manual browser acceptance.

### Implemented Modules

- `src/region/regionDefinition.ts` contains the source-grounded Region 01
  bounds, six straight source segments, authored camera frame, and seven
  scenery placements.
- `src/region/regionNetwork.ts` calls the M1 adapter, scopes legacy profile IDs,
  and produces the current editor network without a second graph.
- `src/state/roadEditorStore.ts` loads the authored network atomically through
  the current compiler and exposes typed region diagnostics and lifecycle state.
- `src/scene/RegionSceneryLayer.tsx` renders current low-poly house/tree
  primitives from authored placements and excludes them from raycasting.
- `src/scene/CityScene.tsx` uses region bounds/camera framing, configures
  middle-button orbit with full azimuth rotation and wheel zoom, and handles
  Upgrade hit testing without mutating selection in Select mode.
- `src/components/RoadToolPanel/` exposes the separate Upgrade tool and target
  profile selector while showing the selected source profile read-only.

### M2 Behavior

- Region 01 loads on scene initialization through the adapter and compiler.
- Initial authored roads remain source segments with stable IDs; compiled
  pavement remains the single authoritative surface.
- Select mode never changes a road profile.
- Upgrade mode highlights the hovered source road and applies the selected
  target profile through the existing atomic profile-edit/history boundary.
- Camera middle-button drag rotates through the full azimuth range; the wheel
  is reserved for zoom and camera limits come from Region 01.
- Curves, routing, lanes, traffic, persistence, and legacy B1-B5 Boolean code
  remain outside M2.

### M2 Verification

- `npm test`: 16 test files and 89 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- Targeted Prettier check for changed M2 files and documents: passed.
- `git diff --check`: passed with existing line-ending normalization warnings.
- `npm run architecture:check` remains unavailable because no such package
  script exists.
- Playwright and full browser E2E were not run.

### M2 Manual Browser Acceptance

- [ ] Confirm Region 01 opens with six authored roads, scenery, and camera frame.
- [ ] Confirm middle-button drag rotates 360 degrees without creating roads.
- [ ] Confirm the wheel zooms and camera distance remains bounded.
- [ ] Confirm Select mode changes selection only and never changes width.
- [ ] Choose a target profile in Upgrade, click a road, and verify the width and
      compiled pavement update atomically.
- [ ] Confirm Upgrade hover highlighting and diagnostics for a rejected edit.

M2 is not finally accepted until these scenarios are confirmed manually.

## Migration M2.1: Region 01 Upgrade Triangulation Fix

**Status:** Implemented - awaiting manual browser acceptance.

### Proven Regression

The exact user-supplied seven-node/six-segment candidate is a valid concave
single-component union with no holes. Its lattice frame is
`anchorX = -11`, `anchorZ = -6`, and its physical surface is one 17-vertex
component with:

- `REQUIRED`/`PRODUCED` area: `2160000000000` doubled lattice units;
- world area: `108.00000000000001`;
- source corridors: six positive-area rectangles, including the widened
  `segment-3` corridor.

The Clipper2 TypeScript triangulator returned `success` but produced 13
positive-CCW triangles with summed area `2994000000000`. Their union had area
`2807848540000`, with `647848540000` added area and the same positive area in
the symmetric difference. The expected area mismatch was therefore not a
compiler or source-union error: the triangulator output crossed the concave
indentations and extended outside the physical union. Running the package with
`useDelaunay = true` produced the same 13-triangle/`2994000000000` result.

### Implemented Fix

- `src/geometry/roadGeometryTriangulation.ts` independently validates both
  exact summed area and spatial coverage of Clipper2 output.
- When a simple no-hole component fails that validation, deterministic integer
  ear clipping triangulates the canonical outer ring without changing
  `SNAP_GRID`, coordinates, source IDs, or positive-area policy.
- Components with holes continue to use the existing Clipper2 constrained
  triangulation path; failed fallback and all compiler partition checks remain
  fail-closed.
- `src/geometry/fixtures/region01UpgradeTriangulationRegression.ts` preserves
  the exact rejected candidate as a checked-in fixture.
- `src/geometry/region01UpgradeTriangulationRegression.test.ts` keeps the raw
  Clipper2 mismatch as evidence and verifies the corrected compiler output.
- `src/state/roadEditorStore.test.ts` verifies repeated `segment-3` upgrades
  and downgrades remain atomic and preserve unrelated source IDs and junctions.

After the fix the exact candidate produces 14 positive unique triangles:
`REQUIRED`, `PRODUCED`, and `PARTITIONED` are each `2160000000000`, the summed
triangle area is identical, and missing/added/symmetric differences are zero.
The known thin positive-area triangle remains rejected as
`POSITIVE_AREA_LOST`.

### M2.1 Verification

- `npm test`: 17 test files and 92 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- Targeted Prettier checks: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- `git diff --check`: passed with existing line-ending normalization warnings.
- Playwright and full browser E2E were not run.

### M2.1 Manual Browser Acceptance

- [ ] Open `http://127.0.0.1:5180/` in the new worktree and load Region 01.
- [ ] Enter Upgrade, choose `wide / 4 m`, and click `segment-3`.
- [ ] Upgrade and downgrade `segment-3` repeatedly without
      `TRIANGULATION_FAILED`, spikes, holes, or overlaps.
- [ ] Upgrade other roads near both junctions.
- [ ] Confirm rejected invalid operations retain network, mesh, history, and
      selection while showing diagnostics.
- [ ] Recheck middle-button orbit, wheel zoom, and Select width preservation.

M2 and M2.1 remain pending manual acceptance until these scenarios are
confirmed by the user.

## Migration M2.2: Crossing Triangulation Regression

**Status:** Implemented - awaiting manual browser acceptance.

### Proven Regression

The exact 11-node/8-segment candidate from task `340d650` reproduces the
browser-reported `TRIANGULATION_FAILED` on the pre-fix local compiler. The
compiler creates one produced component with an outer ring of 32 vertices and
two holes. Its lattice frame is:

- `anchorX = -11`;
- `anchorZ = -10.755842591535044`;
- `SNAP_GRID = 1e-5`.

The produced physical area is `2980322272987` doubled lattice units. The
Clipper2 TypeScript triangulator reports success but returns 38 triangles with
summed area `2939447557575`. Their union has area `2929946974575`, with
`52109214206` missing area, `1733866800` added area, and
`53843081006` symmetric-difference area. The task text records a different
`got` value of `2993447557575`; the local reproduction on the current
`clipper2-ts@2.0.1-18` and compiler revision produced the values above.

The failure is in triangulation of a valid polygon-with-holes result. Source
corridor construction, Boolean union, lattice conversion, and produced area
are correct. The invalid Clipper2 triangles cover some hole/boundary regions
incorrectly; this is not evidence that the source crossing angle is invalid.

### Implemented Fix

- `src/geometry/roadGeometryTriangulation.ts` now independently validates
  Clipper2 output for exact area and both-direction spatial differences.
- When the primary result is invalid, simple components use deterministic
  integer ear clipping, and components with holes use deterministic visible
  integer bridges before ear clipping.
- Bridged weakly-simple rings use the integer ear-clipping path without a
  separate diagonal rejection; the resulting triangle set is accepted only if
  exact area, positive winding, union, missing, added, and symmetric spatial
  checks all pass.
- No change was made to `SNAP_GRID`, coordinate conversion, positive-area
  handling, source IDs, Boolean fallback policy, or render behavior.
- The thin positive-area triangle remains rejected as `POSITIVE_AREA_LOST`.

### Regression Coverage

- `src/geometry/fixtures/crossingTriangulationRegression.ts` preserves all
  source coordinates, IDs, profile widths, segment directions, and Region 01
  identity from the exact task candidate.
- `src/geometry/crossingTriangulationRegression.test.ts` checks the exact
  candidate, raw Clipper2 evidence, canonical areas, two holes, spatial
  differences, positive unique triangles, source order/direction invariance,
  and constructed 15°, 10°, and 5° valid crossings.
- `src/state/roadEditorStore.test.ts` explicitly verifies that a rejected edit
  retains accepted geometry, selection, diagnostics, and history pointers.
- Existing M2.1 upgrade, holes, grid, loop, disconnected, thin-feature, and
  Phase 3 geometry regressions remain covered.

After the fix the exact candidate compiles as valid with one component and 39
positive unique triangles. `REQUIRED`, `PRODUCED`, and `PARTITIONED` are each
`2980322272987` doubled lattice units, summed triangle area is identical, and
all missing/added/symmetric differences are zero.

### M2.2 Verification

- Targeted Vitest: 5 test files and 56 tests passed.
- Full Vitest, typecheck, lint, build, Prettier, and `git diff --check` are
  still required before final acceptance reporting.
- Playwright and full browser E2E were not run, as required by the task.

### M2.2 Manual Browser Acceptance

- [ ] Reproduce the two added diagonal Region 01 roads in the new worktree at
      `http://127.0.0.1:5180/` and verify accepted continuous pavement.
- [ ] Construct additional diagonal crossings at several angles and inspect
      for spikes, holes, overlaps, and double surfaces.
- [ ] Repeat the M2.1 `segment-3` wide Upgrade scenario.
- [ ] Trigger an invalid construction and verify atomic network, geometry,
      history, selection, and persistent diagnostics.
- [ ] Capture `window.__TRAFFITECT_TEST__.getSnapshot()` and a screenshot if
      browser behavior differs from the pure compiler result.

M2.2 is not finally accepted until these browser scenarios are confirmed by
the user.

## Migration M3: Profiles, Materials, Markings, And Junction Presentation

**Status:** Implemented - awaiting manual browser acceptance.

### Source-Grounded Profile Mapping

The read-only legacy source defines three profiles in
`src/core/road-network/roadProfiles.ts`:

| Profile          | Width | Directional lanes | Total lanes | Lane width | Material role |
| ---------------- | ----: | ----------------: | ----------: | ---------: | ------------- |
| Legacy `local`   | `1.2` |               `1` |         `2` |      `0.6` | `road`        |
| Legacy `wide`    | `2.4` |               `2` |         `4` |      `0.6` | `road`        |
| Legacy `highway` | `1.2` |               `1` |         `2` |      `0.6` | `highway`     |
| Current `local`  |   `2` |               `1` |         `2` |        `1` | `road`        |
| Current `wide`   |   `4` |               `2` |         `4` |        `1` | `road`        |

The current 2 m and 4 m lane policy is explicit current-editor semantics, not a
claim that the legacy lane width was 1 m. Region 01 profile IDs remain
namespaced as `region-01:legacy:*`; the highway profile is not added to the
current Build/Upgrade selector because its legacy material and lane metadata are
not yet a selectable current-editor contract.

### Implemented Modules

- `src/editor/roadProfileSemantics.ts` resolves current and namespaced legacy
  IDs to typed lane counts, lane width, material role, and marking policy without
  extending the width-only compiler profile.
- `src/scene/roadMarkingGeometry.ts` derives deterministic edge lines, center
  dividers, and four-lane separators from accepted source segments and compiled
  junction identities.
- `src/scene/RoadLaneMarkings.tsx` renders non-raycastable visual overlays above
  the one authoritative Clipper2 pavement union.
- `src/scene/CityScene.tsx` composes the markings layer without changing input,
  selection, preview, or pavement ownership.
- `src/shared/theme/colors.ts` adds road and highway marking colors.

### Presentation Semantics And Boundaries

- The canonical pavement remains one mesh from
  `compiledGeometry.triangles`; no per-source asphalt meshes or fake coverage
  overlays were added.
- Highway material role is visibly distinguished by highway-colored derived
  markings. Exact per-face highway asphalt attribution is deferred because the
  current compiled triangle contract does not expose a safe source-to-face
  material partition. This avoids violating exact `REQUIRED`/`PRODUCED`/
  `PARTITIONED` coverage invariants.
- Edge markings and lane dividers are visual-only and excluded from raycasting.
  They use accepted source segment IDs, profile widths, and typed lane metadata.
- Markings terminate before endpoint, T, orthogonal, diagonal, and acute
  junction footprints. Acute-angle clearance is angle-aware, so narrow valid
  corridor overlaps do not receive stripes through their shared area.
- The existing compiled union remains the visible intersection presentation;
  no second junction asphalt surface is generated.
- Existing Build/Upgrade/Edit controls, current `local`/`wide` geometry widths,
  right-click cancellation, camera gestures, atomic edits, and history remain
  unchanged.

### M3 Verification

- Added semantic mapping tests for current profiles, namespaced legacy profiles,
  highway material role, and unknown metadata.
- Added marking tests for current and legacy profiles, deterministic reversed
  endpoints and input order, profile-specific marking counts, T-junctions,
  orthogonal crossings, and 15/10/5 degree crossings.
- `npm test`: 21 test files and 118 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- Targeted Prettier checks for touched source and documentation files passed.
- `git diff --check`: passed with existing line-ending normalization warnings.
- Browser manual acceptance was not run. Playwright and full browser E2E remain
  intentionally excluded.

### M3 Manual Browser Acceptance

- [ ] Region 01 keeps its seven authored nodes, six source roads, scenery, and
      legacy 1.2/2.4 widths.
- [ ] Legacy local, wide, and highway semantics are visibly differentiated only
      where the current presentation layer supports them.
- [ ] Build defaults to current Local 2 m; switching to Wide 4 m updates preview
      width, accepted pavement, and markings together.
- [ ] Upgrade changes only the clicked road and updates its derived markings;
      Edit and selection remain read-only.
- [ ] Endpoint, T, orthogonal, diagonal, and acute junctions do not show
      markings crossing the junction footprint or terrain gaps.
- [ ] Delete, Undo, Redo, Select, hover, right-click cancel, middle-button orbit,
      and wheel zoom remain correct.
- [ ] Invalid construction or Upgrade retains the previous accepted pavement and
      visual presentation while showing its diagnostic.

## Migration M3.1: Junction Lane Marking Cleanup

**Status:** Implemented - awaiting manual browser acceptance.

### Proven Reproduction And Root Cause

The pre-fix marking generator was tested with deterministic fixtures rather than
claiming the screenshot was a byte-identical network. Two new pre-fix cases
failed:

- An offset orthogonal corridor overlapped a main-road edge stripe even though
  its centerline had no junction event.
- A 15 degree crossing overlapped the full edge stripe outside the old
  centerline-based clearance interval.

The previous implementation projected each `CompiledJunction.position` onto
the source centerline and used one symmetric clearance for every marking
offset. It considered only `junction.segmentIds`, so a positive-area corridor
overlap without a centerline intersection was invisible to trimming. For an
acute crossing, an offset edge stripe also reaches a different longitudinal
boundary than its centerline. The old interval therefore allowed the actual
width-bearing Three.js box to enter another accepted corridor.

### Implemented Correction

- `src/scene/roadMarkingGeometry.ts` creates one lattice-safe rectangle for
  each full marking strip, including its real visual width and a two-lattice-step
  rounding margin used only during visual clipping.
- The strip is intersected with its own compiled source corridor, then positive
  intersections with every other accepted compiled source corridor are
  projected back to source-axis intervals and subtracted.
- The approach handles endpoint, T, orthogonal, diagonal, acute, offset and
  near-parallel corridor footprints without relying on `CompiledJunction` as
  the exclusion relationship.
- The output remains rectangular visual strips rendered by the existing
  non-raycastable `RoadLaneMarkings` boxes. The overlay transform is verified
  against the same `ROAD_MARKING_WIDTH` and rotation convention.
- Solid visual fragments no longer than `2 * ROAD_MARKING_WIDTH` are omitted
  to avoid micro-slivers created at lattice boundaries. This affects markings
  only and never changes positive-area asphalt geometry.

The canonical Clipper2 pavement, source network, `SNAP_GRID`, compiler
coverage fields, triangulation, input, selection, preview, history and editor
controls were not changed.

### M3.1 Regression Coverage

- `src/scene/roadMarkingGeometry.test.ts` now checks the full width-bearing
  footprint against other compiled corridors rather than checking only marking
  center points.
- Fixtures cover offset orthogonal overlap without a centerline junction,
  mixed-width 15/10/5 degree crossings, a wide-to-narrow T-junction, an
  unconnected source road, endpoint reversal and record order, profile refresh,
  deletion, and rendered strip length/width geometry.
- The exact M2.1 Region 01 upgrade candidate and M2.2 crossing candidate are
  compiled and checked for marking overlap regressions.
- `src/state/roadEditorStore.test.ts` verifies that a rejected duplicate
  candidate preserves the accepted network, compiled geometry, and markings.
- The screenshot network was not available as `getSnapshot()` data, so no
  byte-identical screenshot fixture is claimed.

### M3.1 Manual Browser Acceptance

- [ ] Region 01 loads without stray lines crossing accepted asphalt.
- [ ] Recreate angled, long and wide-road crossings similar to the report and
      verify no diagonal white strokes cross another corridor.
- [ ] Inspect a dense multi-arm cluster for clean edge and lane-stripe ends.
- [ ] Inspect right-side crossings for no orphaned tiny segments or jitter.
- [ ] Check 90 degree, T, 15/10/5 degree and offset corridor crossings at
      different camera zoom and orbit positions.
- [ ] Repeat Local/Wide Upgrade, delete, Undo/Redo and new construction while
      checking marking refresh and unchanged physical widths.
- [ ] Confirm rejected construction preserves previous pavement and markings.
- [ ] Confirm the single canonical asphalt surface remains continuous.

The checklist remains unchecked because browser visual acceptance was not
performed. A narrow contact at the integer corridor boundary is tolerated within
the documented two-step lattice margin; positive-area stripe overlap is not.

## Migration M3.2: Editor Input And Undo Reliability

**Status:** Implemented - awaiting manual browser acceptance.

### Implemented Correction

- `src/scene/roadEditorCameraControls.ts` maps the LMB to the OrbitControls
  no-op state, preserves middle-button rotation, preserves right-button camera
  pan and context-menu cancellation, and leaves wheel zoom on its existing path.
- `src/scene/roadEditorPointerInput.ts` centralizes the stationary LMB click
  threshold; `src/scene/CityScene.tsx` starts the first road endpoint on
  pointer-down and uses pointer-up for the second endpoint. A drag does not
  publish an accepted road; the active construction remains available for
  preview or explicit Cancel/Escape/RMB cancellation instead of depending on
  the native R3F click lifecycle.
- `src/editor/roadEditorKeyboard.ts` owns keyboard listener registration and
  cleanup, dispatches Escape/Undo/Redo to the existing store actions, prevents
  browser history shortcuts, and keeps editable controls on native behavior.
- `src/scene/CityScene.tsx` uses these input boundaries without changing the
  accepted road, pavement, or M3.1 marking pipeline.

### M3.2 Regression Coverage

- Keyboard tests dispatch Ctrl+Z and Ctrl+Shift+Z through the registered window
  listener and verify the accepted source network changes and returns.
- Pointer tests cover a stationary first LMB click, the drag threshold, and
  right-button behavior.
- Camera mapping tests verify LMB no-op, MMB rotation, and existing RMB pan.
- Store tests verify Undo/Redo restoration of source network, compiled pavement
  geometry, and derived lane markings.

### M3.2 Manual Browser Acceptance

- [ ] First LMB ground click starts construction without moving the camera.
- [ ] LMB drag pans neither the camera nor the accepted editor state.
- [ ] Middle-button orbit and wheel zoom remain unchanged.
- [ ] Right-click cancels unfinished construction and right-button drag does not
      trigger construction cancellation or selection changes.
- [ ] Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y, and toolbar Undo/Redo restore road, pavement,
      and lane markings without stale previews or ghost geometry.
- [ ] Editable fields retain native Undo/Redo behavior.
- [ ] A rejected construction preserves accepted pavement and markings.

Browser visual acceptance remains pending; Playwright and full browser E2E are
excluded by the task.

## Work Rules

- Keep the legacy worktree read-only.
- Do not change `SNAP_GRID` or silently discard positive-area features.
- Do not use render ordering or z-offsets to hide geometry defects.
- Do not commit, push, merge, reset, clean, or stash without explicit
  authorization.
