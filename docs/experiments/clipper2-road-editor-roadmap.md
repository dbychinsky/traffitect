# Traffitect Clipper2 Road Editor Roadmap

**Status:** M4-A/B/C and M4.1 supported planar implementation complete - awaiting manual browser acceptance
**Target branch:** `experiment/clipper2`
**Target worktree:** `D:\projects\traffitect-clipper2`
**Reference worktree:** `D:\projects\traffitect` (read-only)
**Last reviewed:** 2026-10-19
**Tested revision:** local working tree; M4 task `821a3af`; M4.1 task `501c74b`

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
- Valid planar cubic records preserve absolute controls and stable IDs; invalid
  or elevated cubic records fail atomically with typed diagnostics and retained
  control-point metadata.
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
  elevation, and invalid cubic records are rejected without partial output.
- The current editor profile catalog and compiler contracts were not changed.
- Region loading, scenery, camera framing, routing, lanes, traffic, and the
  legacy B1-B5 Boolean stack remain outside M1. M4 later consumes the valid
  planar cubic records preserved by this boundary.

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

## Migration M3.3: Undo And Keyboard Camera Pan

**Status:** Implemented - awaiting manual browser acceptance.

### Browser Undo Diagnosis

The existing window listener, store history, compiler restoration and derived
markings were present and passed the previous integration tests. The browser
failure had a separate input-boundary cause: `getRoadEditorHistoryShortcut()`
matched only `event.key` values `z` and `y`. On a Russian keyboard layout the
physical Z/Y keys report text keys `я`/`н` while retaining stable `code` values
`KeyZ`/`KeyY`, so Ctrl+Z and Ctrl+Y were rejected before the store actions.

The classifier now uses `event.code` for physical shortcut identity with a key
fallback for synthetic or older events. A DEV-only `getKeyboardTrace()` was
added to `window.__TRAFFITECT_TEST__`; it records only the latest shortcut key,
code, command, target category, handling result, and default-prevention state.
It does not record general text input.

### Keyboard Camera Pan

- `src/scene/roadEditorCameraKeyboard.ts` classifies Arrow keys and WASD
  aliases, including Russian-layout fallback characters, without intercepting
  Ctrl/Meta/Alt shortcuts or editable/UI controls.
- Held keys are tracked in a scene-local Set and cleared on keyup, window blur,
  document visibility changes, editable/UI focus and component cleanup.
- `useFrame(delta)` moves camera position and `OrbitControls.target` together.
  Movement uses the camera-relative ground-plane right/forward basis, normalizes
  diagonals, smoothly accelerates/decelerates held-key velocity and clamps frame
  delta and target travel to Region 01 bounds.
- Orbit distance, camera height, viewing direction, MMB orbit, wheel zoom, LMB
  editor input and RMB cancellation/pan remain outside the keyboard pan state.

### M3.3 Regression Coverage

- Physical-code keyboard tests reproduce Russian-layout Ctrl+Z/Ctrl+Y events and
  dispatch them through the registered window listener into the actual store.
- Store tests verify accepted construction, deletion and profile Undo/Redo with
  source network, compiled pavement and derived markings.
- Camera tests cover Arrow/WASD aliases, duplicate alias normalization,
  camera-relative movement after azimuth rotation, frame-rate equivalence,
  bounds, modifiers, editable controls and held-key cleanup.
- Existing M2.1/M2.2 geometry and M3.1 marking suites remain unchanged and are
  included in the full verification run.

### M3.3 Verification

- `npm test -- --run`: 23 test files and 148 tests passed.
- Targeted keyboard/camera/store suite: 3 test files and 51 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- Targeted Prettier check: passed.
- `git diff --check`: passed.
- Playwright and full browser E2E were not run by task requirement.

### M3.3 Manual Browser Acceptance

- [ ] Build, Delete and Upgrade each work with Ctrl+Z and Redo in the actual
      browser, including asphalt and markings.
- [ ] Ctrl+Z works with both Latin and Russian keyboard layouts and after scene
      or panel focus changes.
- [ ] Hold Arrow keys and WASD for smooth camera-relative ground movement;
      W+D remains normalized and duplicate aliases do not double speed.
- [ ] Orbit with MMB, zoom with wheel, build with LMB and cancel with RMB after
      keyboard panning.
- [ ] Release keys, switch tabs and return; camera movement stops immediately.
- [ ] Existing M3.1 intersections and Region 01 remain visually unchanged.

Manual browser acceptance remains pending. Playwright and full browser E2E were
not run by task requirement.

## Migration M4: Cubic Road Geometry

**Status:** Implemented for supported planar cubic geometry - awaiting manual
browser acceptance.

### Source-Grounded Contract

- The read-only legacy implementation stores one cubic source segment with
  absolute `P0=start`, `P1=startControl`, `P2=endControl`, and `P3=end` points.
- The legacy curved-road authoring gesture is three clicks: start, bend control
  point, and end. The current Build tool preserves Straight as the default and
  exposes Curve as an explicit Build-only shape choice.
- `docs/experiments/clipper2-m4-curve-contract.md` records the parity mapping,
  planar elevation policy, numerical strategy, topology boundary, and known
  limitations.

### M4-A Source Geometry

- `src/geometry/cubicBezier.ts` provides deterministic evaluation, tangent and
  projection, adaptive flattening, arc-length sampling, reversal, splitting,
  validation, and the legacy two-thirds bend-point construction.
- `RoadSegment.geometry` is optional for backward compatibility; missing or
  straight geometry remains the existing straight source path.
- `legacyRoadNetworkAdapter.ts` now preserves valid planar cubic controls and
  stable IDs. Non-finite or elevated controls fail atomically with typed
  diagnostics instead of being projected or straightened.
- Curve validation rejects zero endpoint length and unusable endpoint tangents.

### M4-B Compiled Geometry And Topology

- Cubic centerlines use adaptive samples tied to the existing `SNAP_GRID`:
  flattening error `4 * SNAP_GRID` and maximum subdivision depth `14`.
- Curved corridors are finite-width sampled centerline corridors with
  deterministic end caps and joins, normalized through the existing Clipper2
  union boundary. Straight rectangle construction is unchanged.
- Curve intersections use the source curve samples plus bounded parameter
  refinement and retain source parameters in `CompiledSegmentPiece`.
- Self-intersection and positive-length collinear overlap are rejected fail
  closed. The current topology approximation is bounded and deterministic; it
  is not a claim of analytic curve/Minkowski exactness.
- `REQUIRED`, `PRODUCED`, `PARTITIONED`, symmetric differences, triangle area,
  and positive winding remain checked for the canonical sampled corridor.

### M4-C Editor And Markings

- `src/state/roadEditorStore.ts` supports the source-grounded three-click Curve
  gesture without adding a second history stack or publishing incomplete
  gestures.
- Cancel, Escape, and right-click cancellation clear curve controls, preview,
  source records, and history state consistently.
- Selection projects onto the actual cubic centerline rather than the endpoint
  chord. Upgrade, Delete, and Undo/Redo operate on the preserved source curve.
- `src/scene/curveRoadPreviewGeometry.ts` renders derived finite-width preview
  geometry; accepted pavement still comes only from the canonical compiled
  union.
- Curve markings follow arc-length samples with a `0.45` world-unit solid
  tessellation budget and deterministic dash spacing. Each visual strip is
  clipped against its own corridor and all other accepted corridors.
- Curve marking geometry is visual-only and does not define a traffic lane graph.

### M4 Verification

- Focused M4 geometry/editor/marking checks: 5 test files and 70 tests passed.
- Full Vitest: 27 test files and 173 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- Targeted Prettier checks for M4 files: passed.
- `git diff --check`: passed with existing line-ending normalization warnings.
- Playwright and full browser E2E were not run.

### M4 Known Limitations

- Coverage proof is exact for the canonical integer sampled corridor, not an
  analytic proof against the continuous cubic offset region.
- Tangential or near-parallel curve contacts that cannot be represented as a
  stable positive-area topology event remain fail-closed or are not promoted to
  a graph event.
- Post-commit control-point dragging is not exposed; Curve authoring is the
  supported editing gesture in this milestone.

### M4 Manual Browser Acceptance

- [ ] Build the default Straight/Local 2 m road and verify unchanged behavior.
- [ ] Build a simple Curve, an S curve, and straight/curve and curve/curve
      crossings without gaps, spikes, double asphalt, or compiler diagnostics.
- [ ] Verify curve markings follow the arc, preserve dash spacing, and stop at
      mixed corridor intersections.
- [ ] Select a curve away from its endpoint chord, Upgrade it, Delete it, and
      restore it with Undo/Redo including the Russian-layout shortcuts.
- [ ] Cancel the second-click and third-click Curve states with right click and
      Escape; verify no source or history residue remains.
- [ ] Recheck Region 01, M2.1/M2.2 geometry, M3.1 markings, and M3.3 camera/input
      behavior.

Manual browser acceptance remains unchecked until the user performs these
scenarios. M5 routing, lanes, flows, simulation, and traffic presentation were
not started.

## M4.1: Endpoint Snapping And Cubic Crossing Diagnosis

**Status:** Implemented with automated verification; manual browser acceptance
remains pending.

### Editor Input Contract

- The Build panel exposes `Magnetic snapping`, enabled by default and retained
  across tool, shape, and profile changes during the session.
- Snapping uses a 14 CSS-pixel screen radius and deterministic node-ID tie
  breaking. Candidates are only nodes referenced by accepted segment endpoints.
- A snapped start or end reuses the actual source `nodeId`. Mid-segment
  centerline snapping and automatic graph splitting are not part of M4.1.
- Straight endpoints and the final cubic endpoint can snap. The cubic bend
  control point remains an unsnapped world point.
- The preview receives the same resolved endpoint as the construction
  transaction. Snap markers are non-raycastable and are hidden during the cubic
  bend-control stage.
- Mouse-driven shape/profile changes return focus to the focusable scene canvas;
  keyboard-only select navigation remains native and editable targets remain
  excluded from camera movement.
- A native canvas pointer boundary handles one stationary RMB cancellation for
  ground, road, and preview hit paths. Pointer drags, pointer cancellation,
  window blur, and release outside the canvas reset ownership without editing.

### Cubic Intersection Regression

- The exact immutable 12-node/9-segment candidate is stored in
  `src/geometry/fixtures/clipper2M41IntersectionFixture.ts`.
- The reported false `AMBIGUOUS_INTERSECTION` rejection came from Newton
  refinement using normalized cubic tangents as parameter derivatives. The
  resulting steps clamped to cubic endpoints `(1, 0)` and `(0, 1)` instead of
  converging to the interior crossings.
- Refinement now uses unnormalized straight/cubic parameter derivatives. The
  exact candidate compiles with nine source segments, six deterministic
  junctions, `area=101.7389695773`, equal required/produced/partitioned area,
  zero symmetric difference, and 1369 canonical triangles.
- The accepted eight-segment state remains valid with four junctions,
  `area=87.94632368275`, and 859 canonical triangles.
- The two proven interior crossings are `(0.0000000000000002,
0.22802669797065372)` at parameters `(0.6920029664411838,
0.7018301227326592)` for `segment-3`/`segment-9` and
  `(2.6693803574660024, 3)` at parameters `(0.2965978174962225,
0.22870797695613432)` for `segment-5`/`segment-9`.
- Endpoint conflicts remain typed `AMBIGUOUS_INTERSECTION` errors. The Build
  panel now includes the diagnostic code and implicated source segment IDs.

### M4.1 Automated Verification

- Endpoint snapping, exact endpoint ID reuse, toggle persistence, control-point
  non-snapping, focus registration, and canvas RMB cancellation have focused
  tests.
- The exact M4.1 fixture has compiler, intersection-parameter, area, and
  symmetric-difference regression tests.
- Full Vitest currently passes 27 test files and 178 tests.
- Browser visual acceptance remains unchecked. Playwright and full browser E2E
  were not run.

## M4.2: Canvas Context Menu Boundary

**Status:** Implemented with automated verification; manual browser acceptance
remains pending.

- The R3F `onContextMenu` callback receives a wrapper whose callable browser
  method is `event.nativeEvent.preventDefault()`, not
  `event.preventDefault()`. `preventContextMenu` now exposes this contract
  explicitly and prevents the actual native event.
- The canvas-wide native listener remains responsible for cancellation and
  pointer ownership. It handles ground, accepted road, nonraycastable
  markings, preview, and selection/highlight paths without relying on R3F
  bubbling. The JSX context-menu boundary only suppresses the native menu and
  does not dispatch cancellation.
- Stationary RMB cancellation remains one-shot across pointer-up and
  contextmenu delivery. Pointer drags, pointercancel, blur, and release outside
  the canvas reset state without cancelling construction.
- Straight construction after its first point and Curve construction after its
  first or second point retain accepted network, compiled geometry, markings,
  selection, and history unchanged after RMB cancellation.
- RMB outside the canvas is not intercepted by this boundary. Escape, LMB,
  MMB orbit, wheel zoom, WASD, magnetic snapping, and Ctrl+Z/Y remain outside
  the context-menu fix.
- The unrelated THREE.Clock deprecation warning remains out of scope.

### M4.2 Verification

- Regression coverage includes the red-before-green R3F wrapper mismatch, native
  canvas default prevention, unrelated panel isolation, one-shot Straight/Curve
  cancellation, drag rejection, and store/history preservation.
- Browser manual acceptance remains unchecked. Playwright and full browser E2E
  were not run.

## M5: Source-Graph Routing, Waypoints, And Unavailable Segments

**Status:** Implementation complete with automated and browser verification.

### Source Routing Contract

- `docs/experiments/clipper2-m5-routing-contract.md` records the legacy parity
  mapping, source-topology policy, cubic length policy, closure/history policy,
  and current M5 limits.
- `src/routing/roadRouter.ts` is pure TypeScript and depends on the accepted
  source `RoadNetwork`, not compiled triangles, Clipper2 boundaries, or scene
  markings.
- Accepted source segments are bidirectional in M5. Stable node and segment ID
  sequences provide deterministic tie-breaking independent of record order.
- Straight edges use Euclidean centerline length. Cubic edges use the existing
  deterministic `calculateCenterlineLength` arc-length helper, not endpoint
  chord distance.
- Unknown origin, destination, waypoint, invalid closures, malformed source
  networks, and unreachable legs have typed route results. Ordered waypoints
  concatenate complete legs without repeated boundary nodes.
- Physical crossings without a shared source node remain disconnected. M5 does
  not promote compiled crossings or coincident coordinates into graph edges.

### Closure And Presentation Integration

- `roadEditorStore.ts` owns unavailable source segment IDs separately from the
  accepted network and recomputes the route after availability and source graph
  changes.
- Closure toggles do not alter pavement, markings, compilation, or the existing
  road Undo/Redo stack. Successful edits, undo, redo, region load, reset, and
  deletion reconcile stale IDs. Undo can reintroduce a segment, but it returns
  available under the documented policy.
- `RoadToolPanel` exposes the Route tool's source-node route result,
  route length/count, and Close/Open routing controls for the selected source
  road. M5.1 defines the progressive control-point interaction in detail.
- `routeOverlayGeometry.ts` and `CityScene.tsx` render route and unavailable
  overlays from sampled source straight/cubic centerlines. The overlays are
  non-raycastable and preserve traversal direction.

### M5 Verification

- Pure router and overlay tests: 11 tests passed.
- Store and RoadToolPanel targeted suite after M5 integration: passed as part of
  the 4-file targeted run with 50 tests.
- Full Vitest: 30 test files and 202 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed with the existing Vite large-chunk warning.
- Targeted Prettier checks: passed.
- `git diff --check`: passed; Git reported only the repository's LF/CRLF
  normalization warnings.
- Browser acceptance was run with real Chromium canvas pointer events. Connected
  source-node routes, cubic route overlays, disconnected nodes, ordered
  waypoints, close/open rerouting, and the visual-crossing/no-source-node case
  were verified. The visual crossing correctly remained unreachable under the
  documented M5 source-topology policy.

### M5 Manual Browser Acceptance

- [x] Select connected source nodes and verify route overlay follows straight and
      cubic centerlines with plausible total length.
- [x] Select disconnected nodes and verify a typed no-route status with no stale
      route overlay.
- [x] Add ordered waypoints and verify each leg is visited in order.
- [x] Close a selected road, verify asphalt and markings remain visible, then
      reopen it and verify the route is restored.
- [x] Delete, undo, redo, and upgrade closed roads according to the documented
      closure policy without stale route state.
- [x] Recheck Build, Curve, magnetic snapping, RMB cancellation, camera input,
      Undo/Redo, and markings.

M5 browser acceptance is complete for the current source-graph routing scope.
M6 lane graphs, M7 flows/signals, M8 simulation, M9 vehicles/analytics,
persistence, and backend work remain out of scope.

## M5.1: Routing UX And Map Interaction

**Status:** Implementation complete with automated and map-interaction browser
verification.

### Implemented UX

- `Route` is a fourth editor tool. It clears route-specific selection when
  entered or left and never starts construction or changes road geometry.
- Route construction is progressive. The first valid graph-node click selects
  the start, the second builds the first route, and every later node click
  appends one user control point and routes the new leg.
- Existing source nodes are picked with a bounded world tolerance and stable
  node-ID tie-break. Coincident visual coordinates do not create new nodes.
- Green start, orange intermediate, red latest-point, and hover markers are
  shown on the map. Automatic intermediate graph nodes are not marked as user
  points.
- Empty-ground LMB completes construction without clearing the overlay. After
  completion, further node clicks are ignored until Clear route is used.
- A failed extension keeps the previous successful route and user points while
  showing No route available for the new leg.
- The Route panel provides only progressive status, route result, distance, road
  count, user control-point count, a hint, and Clear route.
- Route selection and Close roads are separate submodes. Close roads picks the
  nearest source centerline, toggles the existing closure state, and triggers
  the existing route recomputation without mixing with Edit or Upgrade.
- Existing M4.1 snapping and M4.2 RMB pointer ownership remain unchanged. Route
  clicks do not enter construction state. UI, overlay, and outside-canvas
  clicks are not treated as empty-ground completion clicks.

### M5.1 Verification

- Added sequential source-node, shortest-leg, ground-finish, failed-extension,
  clear/restart, and route-tool pointer regression tests.
- Full Vitest passed: 30 test files and 202 tests.
- Typecheck, lint, production build, targeted Prettier checks, and `git diff
--check` passed. The repository-wide format check still reports pre-existing
  formatting drift outside this change.
- Browser smoke passed for current-worktree startup, Route tool visibility,
  Route selection and Close roads submode switching, duplicate-hint cleanup,
  and clearing transient route UI when returning to Build. The browser emitted
  no application errors; Three.js emitted its existing `THREE.Clock`
  deprecation warning.
- Browser acceptance used real Chromium `page.mouse` events against built road
  networks. It verified source-node selection, successful multi-leg extension,
  failed extension preservation, empty-ground completion, Clear route restart,
  centerline close/open toggling with rerouting, and leaving Route without
  changing accepted roads. A visual crossing without a shared source node was
  also verified as intentionally unreachable.

### M5.1 Manual Browser Acceptance

- [x] Enter Route and select start and subsequent control points by clicking
      visible graph-node markers.
- [x] Verify each successful click extends the route through the existing pure
      router and automatic intermediate nodes are not marked as user points.
- [x] Click empty ground to finish, verify the overlay remains, and verify
      later node clicks do not change the route.
- [x] Attempt an unreachable extension, verify the previous route remains, then
      select a reachable replacement point.
- [x] Clear the route and verify a new progressive sequence can start.
- [x] Enter Close roads, close/open a road by clicking its centerline, and
      verify automatic rerouting or No route available.
- [x] Leave Route for Build, Upgrade, or Edit and verify route visuals and
      transient hover state are cleared without changing roads.
- [x] Verify Build, curve construction, snapping, RMB cancellation, camera
      input, Undo/Redo, and markings remain unchanged.

## M5.2a: Smart Snapping And Road Connectivity

**Status:** Implementation and verification complete.

### Implemented Behavior

- Existing endpoint targets have priority over interior candidates and reuse
  the existing source node without duplicate nodes.
- Straight and cubic centerlines support explicit endpoint-to-interior
  projection within a bounded screen-space tolerance.
- Interior targets near an existing endpoint are invalid rather than silently
  producing a duplicate or zero-length split.
- A valid interior join is committed as one atomic transaction. The target
  segment is split with stable IDs, cubic geometry uses De Casteljau splitting,
  the new branch shares the split node, and closed targets inherit closure to
  both replacement segments.
- Preview state distinguishes endpoint, interior, invalid, and free-drawing
  targets. Preview geometry is not accepted source geometry.
- 90-degree and straight-continuation angle assistance uses source tangents but
  never moves a confirmed snap target.
- Visual crossings without an accepted snap remain disconnected and unreachable
  by the source router.
- Undo, Redo, RMB cancellation, `pointercancel`, and window blur do not publish
  partial topology.

### M5.2a Verification

- Added unit and integration coverage for straight/cubic projection, endpoint
  priority, near-endpoint rejection, De Casteljau split geometry, stable IDs,
  branch routing, closure inheritance, angle assistance, history, and pointer
  cancellation.
- Targeted M5.2a tests passed: 4 test files and 70 tests.
- Full Vitest passed: 30 test files and 215 tests. Typecheck, lint, production
  build, targeted Prettier checks, and `git diff --check` also passed.
- Canvas acceptance passed for straight interior joins, straight-to-cubic
  joins, unsnapped crossings, closure inheritance, and Undo/Redo topology.
- Canvas cancellation acceptance passed after handling `pointercancel` and
  window `blur`; a fresh browser tab emitted zero application errors. The
  existing Three.js deprecation warning remains non-blocking.

### M5.2a Scope Boundary

At M5.2a completion, full intersection meshes, seamless pavement-border
redesign, road marking redesign, vehicles, traffic lights, traffic simulation,
and M5.2b remained out of scope.

## M5.2b: Seamless Junction Geometry And Curve Tangent Snapping

**Status:** Implementation and Canvas verification complete.

### Implemented Behavior

- Curve construction uses one cubic source-curve builder for preview and commit,
  so the displayed control geometry and accepted segment metadata share the
  same endpoint and control-point calculation.
- Optional smooth continuation aligns a new cubic endpoint handle to a single
  existing continuation tangent at degree-two source nodes. Degree-three and
  higher junctions remain explicit corners unless the user creates a separate
  branch with a deliberate join.
- Split source segments retain marking lineage and cumulative arc-length phase
  offsets, allowing dashed markings to continue across derived pieces without
  changing routing topology.
- Exterior border rendering is derived from the canonical compiled pavement
  components; source segment meshes are not used to create a second asphalt
  surface or internal junction seams.
- Selected cubic roads use their flattened source centerline for the selection
  overlay, and the Build panel exposes a `Smooth continuation` toggle with a
  tangent preview cue.
- Curve endpoints use the shared M5.2a screen-space endpoint and interior snap
  path. Interior Curve joins create the same atomic source split as Straight
  joins, while ordinary visual crossings remain disconnected.
- Curve angle assistance uses existing road tangents as the frame for cardinal
  correction and never moves a confirmed graph target. The control stage uses
  the cubic start tangent, and the endpoint stage uses the cubic endpoint
  tangent rather than the endpoint chord. The preview shows the attachment
  point, raw pointer direction, current tangent, corrected direction, and
  angle arc through the same non-raycastable cue used by Straight.
- Smooth continuation updates live Curve previews, aligns handles at eligible
  endpoint and interior continuations, and rejects automatic self-intersecting
  corrections by retaining the unsmoothed curve.
- Magnetic snapping OFF immediately restores the free Curve preview from the
  raw pointer position instead of leaving stale snap or angle assistance.

### M5.2b Verification

- RED regressions were added for cubic tangent assistance, degree-three corner
  preservation, split marking phase, exterior boundary derivation, preview and
  commit geometry agreement, and the smooth-continuation UI toggle.
- Targeted M5.2b angular-assistance tests passed: 3 test files and 79 tests.
- Full Vitest passed: 34 test files and 259 tests. Typecheck, lint, and
  production build passed.
- Repository-wide Prettier check still reports pre-existing formatting drift in
  unrelated files; only touched files were formatted.
- Browser checks confirmed the application loads with no application console
  errors and exposes the new control. Playwright acceptance passed 8/8: A
  straight continuation, B straight-to-curve, C curve-to-curve, D sharp
  corner, E straight and cubic T-junctions, F explicit X and unsnapped
  crossings with source-route separation, G repeated split/Upgrade/Delete/
  Undo/Redo, and H joined routing, Close/Open road results, snap-off, and RMB
  cancellation.
  Preview/commit comparison and close-up visual review found no gaps, internal
  border seams, z-fighting, marking discontinuities, or false route joins.
  Artifacts are in `artifacts/`.
- Real Canvas angular-assistance acceptance passed Straight reference behavior,
  Curve control-point and endpoint tangent capture from intentionally offset
  pointers, corrected geometry, preview/commit equality, Magnetic snapping OFF,
  Smooth continuation ON/OFF, and confirmed source-node immutability. The
  committed endpoint tangent measured `-48.5763` degrees in the reference
  scenario. Representative screenshots are in `artifacts/`.

### M5.2b Scope Boundary

This stage does not change the source routing model, add lane simulation,
vehicles, traffic lights, or introduce a second physical asphalt pipeline.

## M6: Directed Lane Graph Foundation

**Status:** Implementation complete with automated and Canvas verification.

### Implemented Behavior

- `src/routing/laneGraph.ts` derives a pure directed graph from the accepted
  `RoadNetwork`; M5 source routing remains a separate bidirectional system.
- The current baseline creates one lane per travel direction for each accepted
  two-way source segment. Lane IDs are stable `${segmentId}:${direction}:0`
  values and do not depend on render order or transient junction meshes.
- Straight and cubic source centerlines produce sampled lane centerlines with
  right-hand offsets, finite nonnegative lengths, and reverse-direction
  geometry that preserves physical side conventions.
- Lane connections are created only at shared source nodes. Straight, left,
  right, U-turn-disabled, and ambiguous movement policies are deterministic;
  visual crossings without a source connection remain disconnected.
- `src/routing/laneRouter.ts` provides deterministic directed shortest paths,
  typed invalid/unreachable outcomes, closure filtering, and stable tie breaks.
- The store rebuilds the derived graph after accepted construction, source
  topology changes, closure changes, Undo/Redo, Reset, and initialization.
- `LaneDebugOverlay.tsx` and the Road panel's `Lane debug overlay` toggle show
  non-raycastable lane centerlines, direction arrows, closed lanes, and
  junction transitions without changing source geometry or M5 Route behavior.

### M6 Verification

- RED-to-GREEN regression coverage was added for straight/reversed/cubic lanes,
  right-hand offsets, deterministic IDs and source-order output, T/X junctions,
  turn classification, unconnected crossings, closures, directed routing,
  history/reset rebuilds, and UI state.
- Full Vitest passed: 34 test files and 242 tests.
- `npm run typecheck`, `npm run lint`, `npm run build`, and `git diff --check`
  passed. The existing Vite large-chunk warning remains.
- Real Chromium Canvas acceptance passed for straight and reverse orientation,
  cubic roads, a cubic T-junction, connected T/X junctions, an unconnected
  crossing, M5 Route success, Close roads with a no-route result, Undo/Redo,
  and Reset. The only browser warning was the existing Three.js `THREE.Clock`
  deprecation.
- Representative M6 screenshots are under the untracked `artifacts/`
  directory. The application emitted zero console errors during acceptance.

### M6 Scope Boundary

This stage does not add a lane-route UI, multi-lane profile configuration,
one-way roads, lane changing, traffic simulation, vehicles, persistence, or
backend integration. M7 consumes the graph through a separate pure demand and
signal layer.

## M7: Traffic Flows & Junction Signals

**Status:** Implementation complete with automated verification and Canvas
acceptance.

### Implemented Behavior

- `src/traffic/trafficFlows.ts` accepts serializable origin-destination demand
  with stable M6 node or lane endpoints and rates in vehicles per hour.
- Demand assignment uses the existing directed M6 router, deterministic demand
  ordering, typed assigned/invalid/zero/unreachable/closed outcomes, and
  requested flow aggregation per lane, connector, and source junction.
- Requested demand is explicitly separate from permitted service. M7 does not
  claim throughput, queues, delays, congestion, or moving vehicles.
- `src/traffic/junctionSignals.ts` validates stable junction, phase, and M6
  connector IDs, positive bounded durations, cycle totals, clearance phases,
  exact half-open boundaries, modular negative time, and uncontrolled junctions.
- M6 connectors do not carry proven transition geometry, so M7 uses a
  conservative exclusive conflict policy. A phase with multiple distinct
  movements is rejected instead of inferring safety from turn labels.
- `RoadEditorStore` derives flow and signal state from the current accepted M6
  graph. Closures, topology edits, Delete, Upgrade, Undo/Redo and Reset rebuild
  assignments and remove stale junction plans without changing M5/M6 source
  ownership.
- Traffic inspection exposes a deterministic sample OD, manual inspection time,
  requested flow arrows, source-junction selection, and permitted/blocked signal
  movement overlays. These overlays are non-raycastable and do not render cars.

### M7 Verification

- RED regressions covered demand conservation, input permutation determinism,
  invalid and closed demand, connected junction movement flow, conservative
  conflicts, clearance phases, time boundaries, cycle wrapping and
  uncontrolled state.
- Store and panel regression coverage verifies recomputation across closures,
  Undo/Redo and Reset, sample demand, traffic selection and overlay toggles.
- Targeted M7 tests: 3 suites and 75 tests.
- Full Vitest passed: 36 test files and 274 tests after M7.1 UX coverage.
- `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier, and
  `git diff --check` passed. Repository-wide Prettier still reports unrelated
  pre-existing formatting drift outside the touched M7 files. The existing
  Three.js deprecation and Vite large-chunk warnings remain non-blocking.
- Real Chromium Canvas acceptance passed for M7 scenarios A-G: straight and
  cubic flow assignment, T and four-arm junction signal inspection, exclusive
  signal phases and clearance boundaries, unsnapped crossing separation,
  close/open recovery, Delete/Upgrade/Reset, Undo/Redo, Curve, Route, Lane
  Debug, RMB cancellation, Escape cancellation, and zero application console
  errors. The browser emitted one known Three.js warning.
- Representative artifacts are under the untracked `artifacts/` directory,
  including `m7-a-flow-signal-chain.png`,
  `m7-b-signal-phase-boundary.png`,
  `m7-c-x-junction-exclusive-signal.png`, and
  `m7-g-regression-curve-route.png`.

### M7 Scope Boundary

M7 does not add time-stepped simulation, moving vehicles, queues, actual
throughput, waiting-time or congestion metrics, adaptive signals, pedestrian
phases, emergency preemption, lane changes, persistence, backend integration or
M9 analytics. Conservative exclusivity is not a claim of full traffic
engineering accuracy.

## M7.1: Editor UX Redesign

**Status:** Implemented in the local working tree; no commit, merge, or push.

### Audit And Information Architecture

The previous panel exposed Build, Upgrade, Edit, Route, Traffic, Lane Debug,
snapping, closure, and traffic controls at one priority level. The redesign
uses three primary tasks and maps them to the existing editor tools:

| Existing control          | Proposed presentation                                                   | State owner                                    |
| ------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------- |
| Build / Edit / Upgrade    | Build task with contextual Build, Edit roads, and Upgrade roads actions | `RoadEditorState.activeTool`                   |
| Route and Close roads     | Routes task with route selection and closure submodes                   | `routeSelection`, `routeInteractionMode`       |
| Traffic / Signals         | Traffic task with demand overview and signal details disclosure         | M7 fields in `RoadEditorState`                 |
| Lane Debug and source IDs | Diagnostics disclosure                                                  | `laneDebugVisible`, selected source IDs        |
| Reset editor              | Secondary action with confirmation                                      | existing `reset` action                        |
| Undo / Redo and shortcuts | Persistent compact toolbar                                              | existing history actions and keyboard contract |

Build remains the default task. Smooth continuation is visible only for Curve,
and technical lane/source details are not part of the default player flow.

### Implemented Behavior

- Primary navigation exposes only Build, Routes, and Traffic with selected-state
  semantics.
- Existing Select and Upgrade tools remain separate internally while appearing
  as Build contextual actions.
- Route failures distinguish disconnected source roads from a closure only when
  a counterfactual route over the same graph proves the closure cause.
- Unsnapped visual crossings explain that pavement overlap is not an explicit
  connection; endpoint snapping remains authoritative.
- Traffic demand and signal inspection use progressive disclosure and retain the
  M7 boundary: requested demand, permitted movements, and manual phase time only.
- Traffic junction selection is cleared when leaving the Traffic task.
- Lane Debug and source IDs are behind Diagnostics. Reset requires confirmation.
- Desktop and narrow layouts keep task labels visible and allow the panel to
  scroll within the viewport.

### M7.1 Verification

- Focused component and store tests cover task navigation, contextual actions,
  progressive controls, reset confirmation, route explanations, history buttons,
  and Traffic selection cleanup.
- Real Chromium Canvas acceptance passed A-G and H keyboard/narrow viewport
  checks. H contrast is covered by the existing token-based dark theme and
  visible focus borders; no automated contrast scanner was added.
- Screenshots are under the untracked `artifacts/` directory:
  `m7-1-build-mode.png`, `m7-1-routes-mode.png`,
  `m7-1-traffic-mode.png`, and `m7-1-mobile-keyboard.png`.
- A fresh browser reload produced zero application console errors. One known
  `THREE.Clock` deprecation warning remains.

### M7.1 Scope Boundary

This UX stage does not add automatic intersections, vehicles, simulation,
congestion metrics, persistence, backend integration, or new road/routing/lane
graph/signal algorithms. M7.2 and M8/M9 remain incomplete.

## M7.2a: Geometry Consistency & Junction Edge Alignment

**Status:** Implemented in the local working tree; no commit, merge, or push.

### Implemented Behavior

- `src/geometry/roadCorridorGeometry.ts` is the shared pure corridor policy for
  centerline samples, exact tangents, and finite-width left/right offsets.
- Cubic endpoint offsets use analytic Bezier tangents instead of secants from
  flattened points.
- Curve preview and committed cubic corridors use the same sampling accuracy and
  offset policy.
- Canonical Clipper2 union and exterior-border extraction remain authoritative;
  no renderer-only asphalt patch or topology inference was added.
- Equal-width degree-2 continuations can preserve tangent-aligned edges when
  smooth continuation is enabled. Sharp corners and degree-3/4 branches remain
  unsmoothed unless explicitly authored.
- Mixed-width joins intentionally use the union boundary and do not claim a
  continuous outer edge or implicit taper.
- Invalid near-endpoint snaps no longer begin, update, or commit construction as
  free endpoints. The invalid marker remains visible without an accepted preview.

### M7.2a Verification

- RED regression reproduced the cubic endpoint offset mismatch before the shared
  helper was implemented.
- GREEN coverage verifies exact cubic endpoint offsets, shared preview/compiled
  samples, smooth cubic exterior boundaries, and existing source graph behavior.
- Full Vitest passes: 38 test files and 279 tests.
- `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier, and
  `git diff --check` pass. Build retains the existing Vite large-chunk warning.
- Real Chromium Canvas acceptance passed Straight->Curve, Curve->Straight,
  Curve->Curve, an intentional sharp corner, an acute mixed-width join, and an
  invalid near-endpoint snap. Preview and committed states were captured for
  each construction family. The browser reported zero application errors and
  one existing `THREE.Clock` deprecation warning.
- M7.2a artifacts are under the untracked `artifacts/` directory, including
  `m7-2a-straight-curve-preview.png`, `m7-2a-straight-curve-committed.png`,
  `m7-2a-curve-curve-preview-2.png`, `m7-2a-curve-curve-committed.png`,
  `m7-2a-curve-straight-preview.png`,
  `m7-2a-curve-straight-committed.png`,
  `m7-2a-sharp-corner-preview.png`,
  `m7-2a-sharp-corner-committed.png`,
  `m7-2a-mixed-width-acute-preview.png`,
  `m7-2a-mixed-width-acute-committed.png`, and `m7-2a-invalid-snap.png`.

### M7.2a Scope Boundary

This stage does not add automatic geometric intersections, implicit topology,
vehicles, traffic simulation, M8/M9 analytics, persistence, backend integration,
or changes to the legacy worktree.

## Planned M7.2: Automatic At-Grade Junctions & Connection Geometry

**Status:** planned, not implemented; requires explicit contract and acceptance before M8.

- Today a visual crossing of pavement/centerlines **does not imply source-graph connectivity**. M5 source routing and M6 directed lane routing read explicit source nodes/connections, not asphalt polygons. Existing `No route available` on unsnapped crossings is expected under the present contract.
- For the planned **at-grade** Build UX, crossing or joining compatible roads at the same physical level should create a real junction automatically, subject to geometric validation; update the canonical source graph with atomic centerline splitting, stable IDs, closures, lane connectors, flow/signal invalidation, routing and Undo/Redo. Do not merely overlay an asphalt patch or create router-only edges.
- Preserve a distinct graph-centerline junction node for connectivity and a derived visible pavement-edge/trim/join geometry for the actual road footprint. Do not move a source junction to the road edge to hide angular artifacts. Validate both road widths, intersection angle and cubic tangents; preview must match commit.
- **Vertical separation is future work, not supported by this planar stage:** bridges, tunnels, and grade-separated crossings must not auto-connect. Before introducing them, define an explicit elevation/level model and intersection classification rather than relying on 2D polygon overlap. Until then M7.2 must document a clear supported same-level scope and reject/avoid misleading unsupported configurations.
- M5/M6 routing algorithms need not be rewritten solely for this feature: they consume the corrected topology. Rebuild derived lanes, route/flow/signal states on topology mutation and eliminate stale references.
- Regression-first tests and genuine Playwright Canvas acceptance must cover straight/curve at-grade X and T joins, explicit snap, nonjoined/unsupported crossings, geometry boundaries, closures, Delete, Upgrade, Undo/Redo, routes and signals.
- M7.1 is the player UX redesign; M7.2 is a **separate topology/geometry stage**. M8 simulation begins only once the playable road network is consistent.

## Default Editor Startup

The editor now starts with an empty accepted source network and a clean ground
field. Region 01 roads and authored scenery are not rendered automatically.
Region 01 remains available as an explicit store initialization fixture and its
camera/ground bounds continue to define the current editor frame.

The Road editor panel exposes `Reset editor`, which restores this empty startup
state, default Build/Local/Straight settings, magnetic snapping, route state,
selection, closures, and road edit history.

## Work Rules

- Keep the legacy worktree read-only.
- Do not change `SNAP_GRID` or silently discard positive-area features.
- Do not use render ordering or z-offsets to hide geometry defects.
- Do not commit, push, merge, reset, clean, or stash without explicit
  authorization.
