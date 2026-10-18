# Traffitect Clipper2 Road Editor Roadmap

**Status:** Phase 1 complete; Phase 2 not started
**Target branch:** `experiment/clipper2`
**Target worktree:** `D:\projects\traffitect-clipper2`
**Reference worktree:** `D:\projects\traffitect` (read-only)
**Last reviewed:** 2026-10-18
**Tested revision:** local `55c42df`; task specification `c754ff5`

## Goal And Scope

Build a reliable road geometry foundation before implementing the browser Road
tool. The current work provides a pure compiler and does not add React, R3F,
pointer events, workers, routing, lanes, traffic simulation, or persistence.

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
- `npm run architecture:check` is unavailable because no such package script
  exists.
- Playwright and full browser E2E were not run.

## Phase 2: Browser Vertical Slice

**Status:** Not started and not authorized by this task.

The next separately approved phase may add the basic Road tool, pointer input,
preview, Escape cancellation, one compiled pavement mesh, and a diagnostics
overlay. Manual browser validation belongs to that phase. No Phase 2 code was
implemented here.

## Work Rules

- Keep the legacy worktree read-only.
- Do not change `SNAP_GRID` or silently discard positive-area features.
- Do not use render ordering or z-offsets to hide geometry defects.
- Do not commit, push, merge, reset, clean, stash, or start Phase 2 without
  explicit authorization.
