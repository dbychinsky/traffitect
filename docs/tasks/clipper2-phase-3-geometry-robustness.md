# Traffitect — Phase 3: Road Geometry Robustness

**Status:** Implementation task approved; not implemented  
**Working directory:** `D:\projects\traffitect-clipper2`  
**Branch:** `experiment/clipper2`  
**Legacy reference:** `D:\projects\traffitect` (read-only)  
**Roadmap:** `docs/experiments/clipper2-road-editor-roadmap.md`

## 0. Baseline and safety

1. Read `AGENTS.md`, this full task, roadmap, geometry contract, isolated spike report, Phase 1 and Phase 2 task files, and existing test fixtures.
2. Inspect local `git status -sb`, current editor/compiler/adapter/renderer implementations and their tests. Keep all existing modified and untracked files.
3. `git fetch origin` is allowed. Read this task from `origin/experiment/clipper2` without overwriting local modifications. Do not automatically `pull`, `merge`, `reset`, `clean`, `stash`, or checkout another branch.
4. The remote roadmap may be behind local Phase 2 work. User reports successful manual browser checks on the **new editor served on port 5180**: straight road, orthogonal and diagonal crossing, T-junction, repeated construction, orbit drag, Escape cancel, and zero-length rejection/diagnostic. Preserve and reconcile these facts when updating the roadmap. Do not overwrite newer local roadmap text with stale remote content.
5. Preserve the old legacy worktree exactly; no writes, changes to running processes or branch changes there.
6. **No commit/push** unless separately authorized by the user.

## 1. Goal

Harden the working Clipper2 road editor against real-world geometry edge cases **without breaking the accepted Phase 2 interaction or replacing the architecture**.

Phase 3 is **not** a port of the legacy B1–B5 system. Prioritize consistent road coverage, repeatable diagnostics, atomic editor transactions and regression evidence for geometries users can plausibly construct.

The user already verified the Phase 2 T-junction and `ZERO_LENGTH_SEGMENT` behavior. Do not treat these as open defects or recreate them without fresh evidence.

## 2. Geometry regression baseline — preserve known facts

Retain these fixtures, including exact coordinates and provenance, in `src/geometry/fixtures/clipper2-spike-fixtures.json` or their current equivalent:

- Original `FORBIDDEN_SURFACE` browser candidate: 13 nodes, 14 segments.
- Original `MATERIAL_PARTITION_MISMATCH` browser candidate: 17 nodes, 21 segments, including `lastGeometryRejection.candidateNetwork`.
- Region 01 exact source corridors.
- Thin triangle with positive doubled lattice area `193341`, still known to yield `POSITIVE_AREA_LOST` from tested `clipper2-ts@2.0.1-18`.
- Legacy candidate `COVERAGE_MISSING = 0.4215177766000001`, split into:
  - `node-8-joint-fill-gap` ≈ `0.4215097753499961`;
  - `node-8-joint-fill-edge` ≈ `7.089500009271887e-7`;
  - `node-17-thin-corridor-gap` ≈ `0.000007292299999406282`.
- Legacy `REQUIRED ≈ 106.41471963300002`, `PRODUCED ≈ 107.64929780030002`, `PARTITIONED ≈ 110.86977329215003`; note that these belong to the **old geometry contract**, not direct pass/fail expectations for the new compiler.

Do **not** force the old 17-node network to pass via tolerance changes, deleting rings, removing road coverage or weakening constraints. Characterize it separately from supported new-model cases and report exact failing stage and operation. If legacy source profiles or semantic rules do not map 1:1 onto new `RoadNetwork`, create a documented adapter/test-only mapping and explicitly label any discrepancies.

## 3. Prioritized supported construction cases

Build named, deterministic geometry test fixtures and a compact reproduction catalog:

**A. Common and expected to support:**
- Short but positive-length roads; endpoints just outside and on a nearby existing segment.
- Orthogonal, diagonal and acute-angle crossings (within safe geometric limits).
- Connected chains with several close-together junctions.
- A small 2×2 road grid with multiple intersections.
- A closed road loop/rectangular block.
- Crossing followed by T-junction attached near that crossing.
- Roads sharing exact source endpoints; reversed directions and permuted insertion order.
- Disconnected road components with diverse directions.
- Repeated editor construction at a position near an existing node/segment (explicit snap semantics).

**B. Ambiguous or potentially unsupported, expected to reject explicitly unless safely representable:**
- Zero-length after snapping, duplicate segment attempts and exact collinear overlaps.
- Near-parallel contacts, near-coincident junctions and multiple crossings that collapse into one lattice coordinate.
- Very acute angles producing one-lattice-step slivers or degeneracies.
- Integer-coordinate overflow or unsafe non-finite inputs.

Document exact minimum supported constraints from current algorithms; do not invent an arbitrary minimum road length or angle just to pass tests. Fix construction when a routine case should work under the established contract. If a geometry is genuinely unsupported, return a typed error with subject/source IDs.

## 4. Investigate and fix root causes, not symptoms

For each newly failing scenario:

1. Save its canonical `RoadNetwork` fixture (IDs, nodes, profiles, segments), `LatticeFrame`, error code, and reproducible compiler output.
2. Identify **which stage** fails: snapping/topology, corridor generation, Boolean union, independent coverage validation, triangulation or rendering.
3. Compare `REQUIRED`, `PRODUCED`, `PARTITIONED`, both directions of set difference and symmetric difference. Record exact doubled lattice area and coordinates of missing/added polygons where available.
4. Verify stable junction and split-piece identity across input permutations and reverse direction.
5. Apply the **smallest architectural correction** (shared-boundary construction, deterministic topology, valid corridor operands, exact triangulation checks). Do not pile generic thresholds and “skip invalid polygon” fallbacks onto the Boolean engine.
6. Add a regression test for every actual fixed failure; maintain a small known-unsupported list for cases that remain rejected.

**Do not derive REQUIRED from a copy of PRODUCED**, use input-derived independent geometry as in the Phase 1 contract. An ownership union with zero added/missing surface does not prove required physical coverage.

## 5. Thin features and polygon integrity

- Preserve `SNAP_GRID = 1e-5`, canonical frames and safe-integer validation.
- Never silently delete an area-positive polygon, small hole or narrow corridor.
- Keep the original thin triangle (doubled area `193341`) as an exact regression fixture.
- If Clipper2 loses positive-area geometry, emit `POSITIVE_AREA_LOST` with useful operands/subject IDs and do not publish candidate geometry.
- Check input/output conservation beyond aggregate area: exact set differences, connectivity, hole counts and triangle area/winding. Avoid double-counting from overlapping source corridors.
- Where a regular crossing generates artificial slivers from inconsistent boundary rounding, fix their construction with shared canonical boundaries. Do **not** adjust tolerances or expand roads to mask the defect.
- Do not claim arbitrary one-lattice-unit positive features are supported unless proven by a test.

## 6. Editor robustness and UI integrity

Preserve accepted Phase 2 behavior and test:
- Road construction with two clicks, live preview, snapping to node/centerline and successive creation.
- Crossing/T-junction without duplicate pavement meshes.
- Pointer input over accepted asphalt, preview, and ground.
- Camera orbit/drag does not publish new roads.
- Escape cancellation and recoverability after rejection.
- Atomic candidate transaction: accepted network and compiled geometry retain the **same previous references/values** on rejection; no partial mesh update.
- Diagnostic `code`, `message`, subject IDs and rejected candidate remain inspectable via `window.__TRAFFITECT_TEST__.getSnapshot()` after pointermove.
- Zero-length error visibility was manually confirmed; regression-test it without redesigning the UI.

Only make UI tweaks needed for genuine robustness/diagnostic defects. Do not add lane markings, routes, traffic, advanced tools or new design systems.

## 7. Renderer and coverage verification

- Ensure one authoritative compiled pavement mesh from accepted triangles, not per-segment/junction overlapping asphalt.
- Check nonzero coordinate frames, top-facing winding, no degenerate or duplicate coplanar triangles, accurate triangle area (including disconnected regions and holes), and BufferGeometry cleanup/disposal when replacing geometry.
- Compare geometry before and after failed transactions, including screenshot/manual review where available.
- Never use increased z-offset, renderOrder, depthTest disablement or material masking to hide geometric defects.
- No silent fallback to legacy B1.

## 8. Tests and performance guardrails

- Add focused Vitest tests for each accepted fixture, regression, deterministic permutation, and typed rejection.
- Keep Phase 1 and Phase 2 tests passing.
- Add a reproducible **local, bounded** benchmark comparing compilation time for a straight road, crossing, grid and worst supported new fixture. Record environment, warmup, sample count and results. **No fixed speed target, premature optimization or broad benchmark claim.**
- If coverage tests rely on the same Boolean backend as compilation, explicitly document this independence limit; use exact analytic area/topological invariants where possible.
- Do not use Playwright or full E2E.
- Run `npm test -- --run`, `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier on changed files, and `git diff --check`; report exact outcomes. Run architecture checks only if the script exists; avoid unrelated baseline mass-formatting.

## 9. Stop conditions and acceptance

Stop and provide evidence rather than hiding defects if:
- Any previously accepted basic Road tool case regresses.
- A common short road/crossing/grid/loop produces incorrect published geometry.
- The only way to pass requires deleting positive area, changing `SNAP_GRID`, silent fallback or hiding mesh overlap.
- A complex legacy fixture cannot be mapped faithfully into the new road model — state the gap explicitly; do not fabricate equivalence.

Phase 3 is ready for user browser acceptance only when:
1. Basic Phase 2 interactions still pass.
2. Named expected-supported geometry scenarios compile deterministically with correct topology and triangulation.
3. All accepted cases have zero measured unintended missing/added pavement.
4. Failed candidates preserve previously accepted editor state and render.
5. Thin-feature and invalid cases reject reliably with diagnostics.
6. Automated checks pass, or any exceptions are explicitly reported as blockers.
7. A concise manual browser checklist can be executed without special scripts.

Do **not** mark Phase 3 fully accepted without the user's manual browser review of close junctions, a grid/loop and failure recovery. Mark `implementation complete — awaiting manual browser acceptance` when applicable.

## 10. Documentation and reporting

Update `docs/experiments/clipper2-road-editor-roadmap.md` without overwriting newer local edits:
- Phase 2: record actual manual acceptance from the user (including confirmed T-junction and `ZERO_LENGTH_SEGMENT`), subject to consistency with local code.
- Phase 3: cases implemented, exact fixture IDs, measured areas, benchmarks, tests, unsupported cases, and status.
- Do not change Phase 4 status or implement its systems.

Add or update a compact geometry regression catalog if needed (under `docs/experiments/`) with reproducible fixture references rather than screenshots as the only proof.

**Final agent report: write in Russian**, containing:
1. Existing state and preserved changes.
2. Implemented corrections with file paths.
3. Actual regression scenarios and results, differentiating passed/rejected/blocked.
4. Required/produced/partitioned area evidence and root causes.
5. Status of the two original browser fixtures and the thin triangle.
6. Benchmark results, environment and limitations.
7. Test/typecheck/lint/build/format/diff results.
8. Explicit Phase 3 status and browser checklist.
9. Confirmation that old worktree, commits/push and unrelated systems were untouched.

**Mandatory clipboard procedure:** print the **entire** final Russian report, then copy the *identical full report* using Windows PowerShell `Set-Clipboard`. Verify exact content through `Get-Clipboard` (including Cyrillic UTF-8 round-trip; compare full text or stable digest) and state whether verification succeeded. Do not copy only a summary or claim clipboard success without comparison.
