# Traffitect — Phase 1: Geometry Foundation

**Status:** Ready for implementation; NOT completed  
**Target repository:** `D:\projects\traffitect-clipper2`  
**Target branch:** `experiment/clipper2`  
**Reference repository (read-only):** `D:\projects\traffitect`  
**Parent plan:** `docs/experiments/clipper2-road-editor-roadmap.md`

## 0. Mandatory preparation and worktree safety

1. Read `AGENTS.md` and relevant project instructions.
2. Read these project documents before planning implementation:
   - `docs/experiments/clipper2-road-editor-roadmap.md`
   - `docs/experiments/clipper2-geometry-contract.md`
   - `docs/experiments/clipper2-browser-milestone.md`
   - `docs/experiments/clipper2-isolated-geometry-spike.md`
3. Inspect `git status --short --branch` and record existing tracked and untracked changes. Preserve all of them.
4. Fetch `origin` when necessary and read this task file from `origin/experiment/clipper2` without overwriting or resetting local changes. The remote branch may be ahead of the local worktree; do not assume a fast-forward merge is safe.
5. Do not switch branches or write anything under `D:\projects\traffitect`. The legacy project is reference-only. No checkout, reset, clean, stash, merge or pull that can overwrite either worktree.
6. The initial `main` prototype does not contain legacy B1–B5. Do not mechanically migrate their implementations.

## 1. Objective and deliverable

Implement a small, deterministic, testable road geometry compiler based on the existing experimental `clipper2Adapter`.

Required supported cases:
- One straight road segment.
- Two road segments meeting at an endpoint.
- Orthogonal two-road crossing.
- Diagonal crossing at a nonzero angle.
- T-junction (road ending in the middle of another road).
- Reversing a segment's endpoint order without changing physical road coverage.

**Deliverable:** Typed compiled road geometry, including canonical physical pavement polygons, safe triangulation, source topology/identity metadata, and structured success/rejection diagnostics. This phase does **not** implement browser Road tool, pointer events, UI, React components or an R3F road mesh.

Do not claim Phase 1 complete merely because new modules compile or tests are green; demonstrate all required configurations and independent geometry invariants.

## 2. Minimal domain model

Define and document only needed types:

- `RoadNode`: stable ID; finite planar position.
- `RoadSegment`: stable ID; endpoint node IDs; road profile ID.
- `RoadProfile`: ID and pavement width (initially `local` only).
- `RoadNetwork`: nodes, segments, optional stable ID/identity metadata.
- `CompiledRoadGeometry`: authoritative canonical pavement regions, triangles suitable for later `THREE.BufferGeometry`, and source-to-compiled mapping.
- `GeometryDiagnostic`: typed code, severity, message, subject (node/segment/region IDs as relevant), and useful measurements.
- `GeometryCompilationResult`: discriminated `valid | rejected` result; never silently substitute partial geometry on rejection.

Stable source IDs, deterministic junction IDs and road-segment splitting semantics must be specified. Do not use array position or input insertion order as persistent identity.

## 3. Geometry representation and correctness

- Preserve the spike's `SNAP_GRID = 1e-5` and its documented canonical integer-lattice semantics.
- Use one explicit shared coordinate frame across relevant operations; never compare lattice values from different frames as though they are world coordinates.
- Validate finite coordinates, safe JS integer conversions, ranges, orientations, valid rings, holes and disconnected components.
- Use BigInt for exact lattice-area calculations where appropriate; do not overstate floating-point world-area precision.
- Avoid independently rounding opposite sides of a shared boundary.
- Every positive-area physical feature must be preserved, not removed by area threshold.
- The proven thin triangle (doubled lattice area `193341`) currently vanishes through `clipper2-ts@2.0.1-18`. Retain `POSITIVE_AREA_LOST` as a typed, fail-closed outcome; never report dropped area as a successful union.
- If normal junction cases cannot work without losing thin positive-area features, stop, isolate the fixture, and report the limitation rather than distorting geometry.

## 4. Source road and junction construction

1. Generate canonical full-width corridor polygons from centerline and profile width, with explicitly defined end caps and source IDs.
2. Detect actual centerline intersections (including T-junctions), respecting endpoint and near-coincident cases; reject degenerate or unsafe configurations explicitly.
3. Split roads at intersections using deterministic junction node IDs, preserving traceability to source segment IDs. Document coincident/crossing and node reuse semantics.
4. Use canonical corridor/junction primitives with shared boundaries. Generate the authoritative pavement surface through validated Boolean union, not overlapping independent road/junction meshes.
5. Support perpendicular and diagonal crossings, connected roads, T-junctions, reverse directions and disconnected networks.
6. Avoid importing legacy B1–B5 whole; small, inspectable modules and pure compiler functions are preferred.
7. Represent unsupported near-parallel, zero-length or geometrically ambiguous inputs with typed errors rather than fallback.

## 5. Clipper2 integration

Use existing `src/geometry/clipper2Adapter.ts` as an isolated Boolean backend. Extend it only for operations required by this phase, with narrowly scoped tests.

- Union, intersection and difference must preserve documented canonical operands.
- Preserve holes/disconnected components and deterministic normalized ring output.
- Ensure every required positive-area thin region is either preserved or diagnosed as `POSITIVE_AREA_LOST`.
- Do not change `SNAP_GRID`, tolerance rules or silently route a failing case to the legacy engine.
- A single authoritative physical pavement region set is sufficient for this milestone; do not add a multi-owner surface partition without a concrete requirement.

## 6. Independent coverage and triangulation checks

Keep independent concepts:

- `REQUIRED`: road coverage implied by the source network's canonical physical corridor/junction contract.
- `PRODUCED`: union built by the compiler.
- `PARTITIONED`: regions handed to renderer/triangulation.

Do **not** implement `REQUIRED = PRODUCED` by assignment or copying the already compiled polygons; derive the two through genuinely independent contract-defined paths/checks.

Validate and report:
- `REQUIRED - PRODUCED` (missing).
- `PRODUCED - REQUIRED` (added/forbidden).
- `PRODUCED - PARTITIONED`, `PARTITIONED - PRODUCED`.
- Symmetric difference, including polygon coordinates where possible.
- Positive-area overlaps of different rendering owners, if separate owners exist.
- Triangles' winding, positive area, hole handling, disconnected components and summed triangle area against the canonical surface.
- Zero degenerate triangles and no duplicated coplanar material geometry.

Do not use matching aggregate area totals alone as proof that surfaces match.

If the chosen triangulator cannot respect valid holes or thin features, return a typed rejection; never silently drop geometry.

## 7. Tests and real regression evidence

Add focused Vitest cases for:

1. One straight segment.
2. Two endpoint-connected segments.
3. Perpendicular crossing.
4. Diagonal crossing.
5. T-junction.
6. Reversed endpoint order.
7. Reverse input ordering and deterministic canonical output.
8. Stable source/junction IDs and split mapping.
9. Disconnected components.
10. Hole handling (where applicable).
11. Independent zero added/missing pavement for accepted simple cases.
12. Correct triangulation area and winding.
13. No degenerate triangles.
14. Zero-length road typed rejection.
15. Unsafe integer conversion typed rejection.
16. Original thin triangle detects `POSITIVE_AREA_LOST`, not accepted empty geometry.

Retain the real legacy fixtures in regression data:
- `traffitect-forbidden-surface-candidate.json`
- `traffitect-material-partition-mismatch-candidate.json`, using `lastGeometryRejection.candidateNetwork`
- Exact `coverageDiagnosis` for the three known `COVERAGE_MISSING` regions (two near `node-8`, one near `node-17` / `segment-20` / `segment-21`).

**Scope note:** Phase 1 is not required to successfully compile all complex legacy browser networks. Record which known scenarios remain unsupported. Never weaken correctness checks just to pass those fixtures.

## 8. Boundaries and stop conditions

Do not:
- Modify the legacy worktree.
- Migrate the full legacy road editor, B1–B5, traffic simulation, routing, lane graph, markings, workers or animation.
- Implement Phase 2 Road UI, input handling, React components or R3F meshes.
- Change the lattice step, relax validation, discard positive-area components, add silent fallback or hide mesh defects via z-offset/render ordering.
- Run Playwright or full browser E2E.
- Commit or push. Explicit user approval is required for each commit/push.
- Mass-format unrelated files from the baseline.

Stop and provide reproducible evidence if an ordinary straight/crossing/T-junction requires a fundamentally unsupported geometry operation or if an independent validation contract cannot be implemented faithfully.

## 9. Verification

Run:
- Targeted Vitest tests relevant to the new geometry and existing Clipper2 adapter.
- `npm run typecheck`.
- `npm run lint`.
- `npm run build`.
- Prettier check limited to changed files.
- `git diff --check`.

Run `npm run architecture:check` only if the script exists; otherwise explicitly report that it is unavailable. Do not falsely claim baseline `npm run format:check` passed if unrelated pre-existing formatting issues remain.

## 10. Roadmap updates and acceptance

Update `docs/experiments/clipper2-road-editor-roadmap.md` truthfully with:
- Date and tested revision.
- Modules implemented.
- Real accepted cases and geometric measurements.
- Exact test/check results.
- Known unsupported cases/bugs and next task.
- `Phase 1: Complete` **only** if all listed acceptance requirements have actually been met.

Do not mark Phase 2 complete or start its implementation. Manual browser validation belongs to Phase 2, after Phase 1 acceptance.

## 11. Mandatory final report and Windows clipboard

Write a **complete report in Russian**, including:
1. Scope, architecture and changed files.
2. Models/compiler/Boolean/coverage/triangulation implementation choices.
3. Evidence for each required geometry scenario, IDs and determinism.
4. Added/missing/overlap and triangle-area measurements.
5. Exact test results and command outcomes.
6. Remaining unsupported geometries and known fixture status.
7. Whether Phase 1 was actually accepted or blocked, and the next action.
8. Confirmation that no commit/push, Playwright or full E2E occurred.

**Both actions are mandatory**:
- Print the **entire report** in the Codex response, not a shortened summary.
- Copy the **same entire report** to the Windows clipboard using PowerShell `Set-Clipboard`, with correct Cyrillic/UTF-8 handling. Verify a round-trip using `Get-Clipboard` and report copy success or exact failure. Do not claim clipboard success without verifying it.
