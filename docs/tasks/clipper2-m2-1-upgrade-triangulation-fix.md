# Traffitect — M2.1: Fix Region 01 Upgrade Triangulation Area Mismatch

**Status:** Focused regression/fix task, not implemented
**Current worktree:** `D:\projects\traffitect-clipper2`
**Branch:** `experiment/clipper2`
**Legacy worktree:** `D:\projects\traffitect` — strictly read-only
**Blocks:** M2 manual acceptance and M3 migration

## 0. Objective and observed user failure

The new Region 01 loads and renders correctly, but the **Upgrade** tool intermittently rejects an ordinary upgrade with `TRIANGULATION_FAILED`. Do not add more features until the precise defect is understood and fixed.

The user provided `window.__TRAFFITECT_TEST__.getSnapshot()` immediately after a failed attempt:

- `tool = upgrade`, `sourceProfileId = local`, `upgradeProfileId = wide`.
- Last attempt `operation = change-profile`, `status = rejected`.
- Candidate changes **source segment-3** (`node-2 → node-4`) to profile `wide` (width 4).
- Rejection code: `TRIANGULATION_FAILED`.
- **Exact diagnostic message:** `Triangulation area mismatch: expected 2160000000000, got 2994000000000.`
- Those values are *doubled lattice areas*, not world units. Discrepancy = **834000000000 doubled lattice units**, equivalent to **41.7 world square units** at `SNAP_GRID = 1e-5`.
- Last accepted geometry remains `valid`, area `93.20000000000002` world units, `14` triangles, `2` junctions, `7` nodes, `6` segments.
- Region `region-01` is `ready`, `excludedSegmentIds = []`, with bounds X=[-14,14], Z=[-13,13].
- `lastSuccessfulOperation = change-profile`, `history.pastDepth = 8`. **Do not infer the exact previous accepted profile of segment-3 from the rejected candidate alone.** Reconstruct the candidate independently as supplied.

A browser `copy(...)` returning `undefined` is normal and is NOT the failure; the typed compiler diagnostic is the actual evidence.

## 1. Exact rejected candidate fixture

Create a checked-in **test fixture** in the new worktree from the following user-supplied `lastAttempt.candidate` with no invented nodes/segments/profiles. Test must exercise the same `compileRoadGeometry` used by Upgrade. Preserve IDs, directions and widths exactly:

```json
{
  "nodes": {
    "node-1": {"id":"node-1","position":{"x":-11,"z":-6}},
    "node-2": {"id":"node-2","position":{"x":0,"z":-6}},
    "node-3": {"id":"node-3","position":{"x":11,"z":-6}},
    "node-4": {"id":"node-4","position":{"x":0,"z":3}},
    "node-5": {"id":"node-5","position":{"x":-9,"z":3}},
    "node-6": {"id":"node-6","position":{"x":9,"z":3}},
    "node-7": {"id":"node-7","position":{"x":0,"z":12}}
  },
  "segments": {
    "segment-1": {"id":"segment-1","startNodeId":"node-1","endNodeId":"node-2","profileId":"region-01:legacy:highway"},
    "segment-2": {"id":"segment-2","startNodeId":"node-2","endNodeId":"node-3","profileId":"region-01:legacy:highway"},
    "segment-3": {"id":"segment-3","startNodeId":"node-2","endNodeId":"node-4","profileId":"wide"},
    "segment-4": {"id":"segment-4","startNodeId":"node-5","endNodeId":"node-4","profileId":"local"},
    "segment-5": {"id":"segment-5","startNodeId":"node-4","endNodeId":"node-6","profileId":"local"},
    "segment-6": {"id":"segment-6","startNodeId":"node-4","endNodeId":"node-7","profileId":"local"}
  },
  "profiles": {
    "local": {"id":"local","width":2},
    "wide": {"id":"wide","width":4},
    "region-01:legacy:local": {"id":"region-01:legacy:local","width":1.2},
    "region-01:legacy:wide": {"id":"region-01:legacy:wide","width":2.4},
    "region-01:legacy:highway": {"id":"region-01:legacy:highway","width":1.2}
  },
  "identity": {"networkId":"region-01"}
}
```

The fixture is evidence of a rejected upgrade and must remain reproducible even if the implementation is later corrected.

## 2. Mandatory investigation before changing behavior

1. Read `AGENTS.md`, the latest local geometry contract and M2 source, compiler, `clipper2Adapter`, and `roadGeometryTriangulation`. Preserve all existing local changes; GitHub may be behind.
2. Create a **red regression test** from this exact candidate. If it does not reproduce a failure at the current local revision, record the precise source revision/state and determine why browser and tests differ before changing code.
3. Instrument the **test path only** (or gated dev diagnostics) to report:
   - source corridors and lattice frame;
   - Clipper2 union components, outer rings and holes;
   - exact `areaTwice` for physical surface and each polygon;
   - constrained-triangulation inputs and triangle count;
   - per-component triangle areas and any triangle extending outside or overlapping the required region;
   - output winding/orientation and component/hole association.
4. Diagnose whether the fault arises from Boolean polygon structure, hole representation, constrained triangulation output, unexpected overlaps, ring orientation, bad frame conversion, or erroneous area accounting. **Do not declare a cause before proving it from actual rings/triangles.**
5. Distinguish total area mismatch from exact spatial coverage error. Check `required - triangulated`, `triangulated - required`, and the symmetric difference using independent canonical polygons/triangles where possible.
6. Compare the exact failure with changing just segment-3 on fresh Region 01 and with subsequent upgrades after other successful edits. Identify minimal reproducer if possible **without replacing the original fixture**.

## 3. Fix criteria

- Implement the smallest technically sound fix in geometry compilation/triangulation boundaries that makes the **exact user fixture** valid and correctly triangulated **if its physical polygon is a supported valid shape**.
- If the physical input is actually invalid or unsupported, return a precise typed reason identifying the segment/component and prove why; do not inaccurately call it a renderer problem.
- Preserve all positive-area features. Retain explicit fail-closed `POSITIVE_AREA_LOST` handling for the known thin triangle (`areaTwice = 193341`) when unsupported by the Boolean backend.
- Keep `SNAP_GRID=1e-5`, exact doubled lattice area accounting and source identity. Never increase tolerances, discard rings/holes, smooth away positive-area regions, introduce legacy B1–B5 fallback, or hide mesh defects with z-offsets/depth order.
- The resulting pavement must have one authoritative mesh and no triangles outside union or across an interior hole.
- Do not change the camera, authored Region 01 coordinates, Upgrade UX, selection semantics or profile IDs for this regression.
- All attempts remain atomic: rejected candidate leaves accepted network, compiled geometry, visual mesh, history and selection consistent; pointermove does not erase rejection diagnostics.
- No synthetic runtime try/catch that suppresses errors or substitutes previous polygon output as a successful compile.

## 4. Targeted tests

At least:
1. The exact 7-node/6-segment fixture above compiles as a validated pavement if supported; its `REQUIRED`, `PRODUCED`, `PARTITIONED`, triangle areas and spatial differences agree.
2. A `segment-3` Upgrade transaction from valid Region 01 to `wide` succeeds atomically and preserves unrelated segment IDs, profiles and junctions, if the fixture is geometrically valid.
3. Change back to `local`, upgrade neighboring/crossing segments, repeat upgrade after multiple edits; ensure no random or order-sensitive success/failure.
4. Input record order, segment direction variations, frame offset and determinism.
5. Closed loop with a hole, 2x2 grid, acute angle, close crossings, disconnected surfaces, existing Phase 3 triangulation robustness.
6. No positive-area duplicate triangles, no triangles outside union, no hole filling, no area mismatch.
7. Existing thin triangle `POSITIVE_AREA_LOST` test unchanged and passing.
8. If a genuinely invalid upgrade is rejected, atomic network/mesh/history/selection preservation with visible typed rejection.

Do not weaken tests by only asserting `status = valid`. Record exact area, difference and triangle count for the user fixture and relevant regression cases.

## 5. Manual browser acceptance

Start/use the actual new worktree Vite app (usually `http://127.0.0.1:5180/`) without stopping other processes. Provide a concrete checklist:

- [ ] Open Region 01, enter Upgrade, choose `wide / 4 m`.
- [ ] Click `segment-3` (the center vertical road from node-2 to node-4); upgrade should reliably complete without `TRIANGULATION_FAILED`.
- [ ] Upgrade and downgrade it repeatedly; area/triangles update consistently, no spikes, holes or overlaps.
- [ ] Upgrade other roads near junctions; no intermittent failures.
- [ ] Rejected invalid operation still retains all existing roads and shows diagnostics.
- [ ] Orbit with middle mouse / zoom with wheel still works; Select does not change widths.
- [ ] Capture `window.__TRAFFITECT_TEST__.getSnapshot()` and screenshot if there is a discrepancy.

**M2 remains pending manual acceptance until the user confirms**. HTTP 200 or green unit tests are not enough.

## 6. Constraints and worktree safety

Do not edit `D:\projects\traffitect`. The new worktree already contains earlier uncommitted M1, M2 and editor work — preserve all of it. `git fetch origin` is allowed solely to read this task using `git show origin/experiment/clipper2:docs/tasks/clipper2-m2-1-upgrade-triangulation-fix.md`. Do not pull/merge/reset/clean/stash/switch branches; no commit/push.

Do not implement M3, traffic, lanes, markings, curved roads or unrelated UI enhancements. No Playwright/full browser E2E.

Verify with targeted Vitest plus relevant existing geometry/editor tests, `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier and `git diff --check`. Disclose baseline formatting issues honestly.

Update local M2 documentation/roadmap only with the proven regression fix and current acceptance status; preserve old notes and audit.

## 7. Full report and Windows clipboard

Provide a **complete Russian report** including:
- exact reproduction outcome and proven root cause;
- file-level changes;
- exact input and triangulation measurements before/after;
- evidence of successful/rejected Upgrade transaction and atomicity;
- test counts and command outcomes;
- browser URL and unverified manual checks;
- remaining unsupported cases, particularly thin positive-area triangle;
- confirmation no legacy worktree mutation, commit/push, Playwright/full E2E.

Print the **complete report** as answer and copy the **identical complete report** via PowerShell `Set-Clipboard`. Verify `Get-Clipboard -Raw` round-trip for full text and Cyrillic; report precise success/failure. Do not copy an abbreviated report.
