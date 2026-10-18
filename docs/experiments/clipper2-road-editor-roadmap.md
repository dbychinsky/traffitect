# Traffitect — Clipper2 Road Editor Roadmap

**Status:** Planning baseline — not an implementation completion report  
**Target branch:** `experiment/clipper2` (created from `origin/main`)  
**Target worktree:** `D:\projects\traffitect-clipper2`  
**Reference worktree:** `D:\projects\traffitect` (`experiment/traffic-mvp`, read-only for this effort)  
**Last reviewed:** 2026-10-18

## 1. Goal and scope

Build a reliable, usable road-building experience in the browser before transferring traffic simulation or other features from the previous prototype. A user must be able to create a straight road with two clicks, create a real crossing and T-junction, and see one geometrically correct pavement surface. A failed construction must leave the previously published road network and geometry unchanged, with an actionable diagnostic.

This document is the **execution order and acceptance checklist**. It does not authorize a full B1–B5 migration or assert that the new road editor is implemented.

## 2. Project baselines

### Legacy experimental implementation — reference only

- `experiment/traffic-mvp`, `D:\projects\traffitect`.
- Contains prior B1–B5 implementation, browser diagnostics, geometry regression tests and uncommitted work.
- **Do not modify, reset, clean, stash, merge or change branches in this worktree** for the new effort.
- Its two captured browser candidates are useful regression evidence, not a production architecture to copy wholesale.

### New implementation — active

- `experiment/clipper2`, `D:\projects\traffitect-clipper2`, created from `origin/main`.
- `main` is a minimal React/R3F prototype; it does not contain the legacy road network, editor or B1–B5 system.
- An isolated geometry spike has already been implemented. **No B1–B5 migration or road editor implementation is reported as complete.**
- Current experimental package: `clipper2-ts@2.0.1-18`, Boost Software License 1.0. Confirm final license notices and dependency compliance before distribution.
- Relevant existing files:
  - `src/geometry/clipper2Adapter.ts`
  - `src/geometry/clipper2Adapter.test.ts`
  - `src/geometry/fixtures/clipper2-spike-fixtures.json`
  - `docs/experiments/clipper2-isolated-geometry-spike.md`
  - `docs/experiments/clipper2-geometry-contract.md`
  - `docs/experiments/clipper2-browser-milestone.md`

## 3. Verified findings and known limitations

The figures below are taken from Codex investigation reports and should remain test assertions only where the original fixtures and test logic prove them.

| Finding | Current evidence | Implication |
| --- | --- | --- |
| Isolated ordinary Boolean operations | Union, intersection, difference, XOR, holes and disconnected components passed spike checks | Clipper2 is promising, not universally validated |
| Deterministic owner partition | Equal canonical output under reversed owner input order in spike | Preserve this contract in the new compiler |
| Partition-area conservation | Added and missing area both zero for tested owner partition inputs | Does **not** establish complete road coverage |
| Legacy second candidate | `COVERAGE_MISSING = 0.4215177766000001` reproduced | Upstream coverage/geometry contract requires work |
| Location of missing coverage | Two components near `node-8` required joint fill; one corridor component near `node-17` involving `segment-20` / `segment-21` | Retain exact component coordinates and measurements in `coverageDiagnosis` |
| Thin-feature limitation | Positive doubled lattice area `193341` thin triangle is lost by `clipper2-ts` | Must return `POSITIVE_AREA_LOST`, never silently accept loss |
| Benchmark | 250 Region 01 unions: ~2.56× faster than legacy in one local run | Not an overall performance guarantee |
| New browser editor | Specification only | First real user-facing milestone still pending |

**Technical distinction:** A partition may perfectly preserve its own input union while the input geometry itself fails to cover required road or junction regions. Verify `REQUIRED`, `PRODUCED` and `PARTITIONED` independently.

## 4. Non-negotiable geometry contracts

1. **Canonical coordinates:** Use one documented integer-lattice contract (`SNAP_GRID = 1e-5` in the spike) and explicit coordinate frames. Reject non-safe-integer conversions; use exact integer/BigInt area accounting where appropriate.
2. **Source identity:** Keep stable node/segment IDs and document split/crossing identity semantics. Compilation must be deterministic regardless of input ordering.
3. **Authoritative pavement:** Derive one physical road surface from documented corridor and junction primitives. Do not render separate overlapping asphalt meshes at intersections.
4. **Independent verification:** Compute `REQUIRED`, `PRODUCED`, and `PARTITIONED`, checking added and missing regions, symmetric difference, owner overlap, and coordinates — not just total area.
5. **Thin-feature policy:** Prevent artificial slivers caused by independently rounded shared boundaries. Never drop positive-area geometry based on size. If the backend loses a required thin feature, reject with a typed diagnostic and preserve the previous published state.
6. **Atomic editing:** Build candidate network → compile → validate → publish both network and geometry only on success. On failure, retain both previous values and the full rejected candidate diagnostic. Pointer movement must not erase rejection evidence.
7. **Correct triangulation:** Verify polygon area vs triangle area, winding, nondegenerate triangles, and material coverage. No coplanar owner overlaps, hidden legacy fallback, renderer depth tricks, or tolerance increases.
8. **Fail closed, but usable:** Unsupported geometry returns a clear reason. The target experience must still support ordinary straight, crossing, diagonal and T-junction operations; rejecting all complex roads is not a solution.

## 5. Implementation sequence

### Phase 0 — Freeze the baseline and create a measurable backlog

**Work:** Record the new worktree status; retain spike fixtures and exact `coverageDiagnosis`. Document the known `clipper2-ts` thin-feature failure. Convert investigation outcomes into reproducible tests. Distinguish accepted functionality, expected rejection, and known defect.

**Exit:** Baseline tests, typecheck, lint and build can run; fixture provenance and three missing coverage components are documented. Existing 26 unrelated format-check failures (reported on the clean `main` baseline) are tracked separately, not hidden by unrelated bulk formatting.

### Phase 1 — Minimal geometry primitives and compiler

**Work:** Define small `RoadNode`, `RoadSegment`, `RoadProfile`, `RoadNetwork`, `CompiledRoadGeometry`, diagnostics and typed compilation result. Implement canonical straight corridors, consistent junction/intersection construction, a single pavement union, safe triangulation and validation. Reuse the isolated Clipper2 adapter behind a narrow API. Do not copy the legacy B1–B5 implementation.

**Coverage:** One segment; two connected segments; orthogonal and diagonal crossing; T-junction; reversed direction; deterministic IDs; invalid/unsupported inputs.

**Exit:** Relevant geometry fixtures produce valid coverage and triangulation without owner overlap or added/missing pavement. Unsupported thin features fail explicitly with `POSITIVE_AREA_LOST` while previous state remains intact.

### Phase 2 — First playable browser vertical slice

**Work:** Add a basic Road tool to the existing React/R3F scene. First click starts, mouse move previews, second click commits; support successive construction, snap to existing geometry, crossing/splitting, and `Escape` cancellation. Display one compiled asphalt mesh and a small diagnostics overlay. Expose read-only development diagnostics.

**Exit — manual browser acceptance is mandatory:**

- [ ] Scene starts without blocking runtime errors.
- [ ] A straight road is created with two clicks.
- [ ] A second road can cross the first and form a real junction.
- [ ] A diagonal crossing and T-junction produce visible continuous pavement.
- [ ] Repeated construction does not lose clicks or trap preview.
- [ ] No duplicate coplanar asphalt, triangular spikes, cracks or missing junction fill are visible in tested cases.
- [ ] Invalid construction preserves the existing network and mesh and displays its diagnostic.
- [ ] A screenshot or short capture, together with compiler status and tested scenarios, is recorded as review evidence.

### Phase 3 — Geometry robustness before feature expansion

**Work:** Add targeted adverse inputs: short links, near-parallel roads, dense node neighborhoods, multiple junctions, closed loops and boundary-aligned thin regions. Incorporate the two historical browser candidates and three diagnosed missing-coverage components as contract/regression fixtures. Use independent exact coverage measurements, deterministic permutations and focused property-based tests.

**Exit:** Supported configurations compile reliably and pass coverage/triangulation checks. Remaining unsupported classes are named and diagnosed; normal common intersections must not be classified as unsupported due solely to internal Boolean collapse.

### Phase 4 — Selective migration and commercial readiness

**Work:** Transfer only proven-needed functionality (profiles, selection, undo/redo, road graph, then traffic systems). Add road markings, lane/routing and performance optimizations **after** geometry/editor acceptance. Review production licenses, include required third-party notices, benchmark browser workloads and consider bundle size.

**Exit:** Each transferred feature has a browser acceptance scenario and regression tests. Legacy branch can be archived only after required functionality is recovered and independently verified.

## 6. Work rules and reporting

- Work only in `D:\projects\traffitect-clipper2`; legacy worktree is read-only.
- Never perform commit or push unless the user explicitly requests it.
- No full E2E or Playwright unless newly authorized; use focused Vitest/typecheck/lint/build and a manual browser review at milestones.
- Do not change `SNAP_GRID`, relax validation tolerances, discard positive-area rings, conceal errors with render order or silently fall back to a different geometry implementation.
- Do not label a phase **complete** based only on green unit tests; include exact geometry measurements and, for UI phases, browser evidence.
- After each execution step, report in Russian: completed scope, tests, known unsupported cases, exact blockers and next action. Display the full report and copy the full text to the Windows clipboard via PowerShell `Set-Clipboard`, verifying UTF-8 round-trip and reporting whether copying succeeded.

## 7. Immediate next task

**Implement Phase 1, followed by the smallest Phase 2 browser slice.** Before writing the new editor, verify the Phase 1 compiler on a single straight corridor and two-road crossing. Do not spend another cycle attempting to make all legacy browser candidates valid before the simplest browser interaction works. At the first playable checkpoint, pause feature work and obtain a manual screenshot and concise browser diagnostics.

**Progress tracking:** Update this file at the end of each phase with date, tested revision, accepted checks, actual browser outcome, open defects and the next approved phase. Do not silently change acceptance criteria.
