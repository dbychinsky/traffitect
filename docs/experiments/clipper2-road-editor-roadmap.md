# Traffitect Clipper2 Road Editor Roadmap

**Status:** Phase 3 implementation complete - awaiting manual browser acceptance
**Target branch:** `experiment/clipper2`
**Target worktree:** `D:\projects\traffitect-clipper2`
**Reference worktree:** `D:\projects\traffitect` (read-only)
**Last reviewed:** 2026-10-18
**Tested revision:** local working tree; task specification `6b40322`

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

**Status:** Implementation complete - awaiting manual browser acceptance.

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
- [ ] Trigger invalid construction and verify accepted geometry is unchanged
      while rejection diagnostics remain visible.
- [ ] Inspect for cracks, overlaps, missing fill, and incorrect winding.
- [ ] Capture a screenshot and development snapshot for any discrepancy.

## Phase 3: Geometry Robustness

**Status:** Implementation complete - awaiting manual browser acceptance.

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

Phase 3 is not finally accepted until these visual and failure-recovery checks
are confirmed by the user. Phase 4 has not been started.

## Work Rules

- Keep the legacy worktree read-only.
- Do not change `SNAP_GRID` or silently discard positive-area features.
- Do not use render ordering or z-offsets to hide geometry defects.
- Do not commit, push, merge, reset, clean, or stash without explicit
  authorization.
