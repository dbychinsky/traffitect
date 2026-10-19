# Traffitect — M3.1: Junction Lane Marking Cleanup

**Status:** Implementation task; browser visual regression reported, not yet fixed
**Current worktree:** `D:\projects\traffitect-clipper2`
**Branch:** `experiment/clipper2`
**Read-only legacy worktree:** `D:\projects\traffitect`
**Depends on:** M3 profiles/materials/markings
**Blocks:** M3 manual acceptance; M4 must not start during this task.

## User report and evidence

The user supplied a screenshot of the M3 browser scene (Region 01 plus multiple authored roads) showing a continuous, apparently correct black asphalt union but clearly incorrect visual road markings. Specific observable artifacts:

1. Lower-left road junction: white edge/marking strokes extend diagonally across an intersecting asphalt corridor.
2. Central cluster of angled and wide roads: markings continue through an intersection rather than terminating before the crossing footprint.
3. Right-side crossings: lane and edge markings terminate at inconsistent positions; inspect before assuming the same cause.
4. Some white strokes span across distinct corridor arms, visually suggesting an uncontrolled overlay even where pavement is continuous.

The screenshot does **not** provide the exact road network JSON, and therefore must not be claimed as a byte-identical input fixture. Ask the user for a `window.__TRAFFITECT_TEST__.getSnapshot()` network only if needed to precisely reproduce the final arrangement. Independently construct deterministic geometry fixtures that model the specific failures. Do not change the authoritative asphalt merely because the appearance is wrong.

## Existing implementation: inspect and test, do not blindly assume

The GitHub M3 `src/scene/roadMarkingGeometry.ts` currently:

- builds source-segment center/edge markings as planar thin rectangles;
- computes `calculateVisibleIntervals` from `compiledGeometry.junctions`, restricted by `junction.segmentIds.includes(segment.id)`;
- projects the junction center to the current source axis;
- computes symmetric clearance using `otherRoad.width / (2 * abs(sin(angle)))` plus a small constant;
- then emits **full-width marking rectangles** offset to road edges/lane dividers, without validating each stripe's footprint against *other accepted source corridor polygons* or actual junction boundary;
- uses deterministic canonical endpoint ordering and fixed dash lengths.

This is a **candidate explanation, not a proven root cause**. Confirm against the *latest local* implementation before changing code. Angle-distance trimming may account for the centerline but not an offset stripe's true crossing with a nearby road, nearby non-centerline corridor intersection, or overlapping cut zones. A `CompiledJunction` may also lack a relationship for a corridor-overlap that does not involve centerline crossing. Verify each case and report precise counterexamples.

## Objective

Produce readable, source/profile-consistent lane markings that NEVER traverse the interior of another road's junction area or draw longitudinal edge lines across cross traffic. The trim result must account for the entire visible marking strip (not just its center point). Markings are strictly visual-only over the single canonical, compiled Clipper2 union.

Restore M3 manual browser appearance without introducing routing, traffic, material-face partition, new road profiles, curves, new editors, or old B1–B5 Boolean geometry.

## Investigation

1. Read `AGENTS.md`, M3 task and latest locally implemented M3, parity audit, roadmap, `roadMarkingGeometry.ts`, `RoadLaneMarkings.tsx`, `compiledPavementGeometry.ts`, `CityScene.tsx`, `CompiledRoadGeometry` fields and actual Clipper2 corridor types.
2. Replicate and isolate failures in pure generator tests; measure emitted marking geometry endpoints, offsets, strip widths and their intersection with *other road corridor interiors*. Compare rendered 3D transform/orientation against pure generator data and check whether thin strips are rotated/translated correctly (a distinct possible source of diagonal lines).
3. Check source segment crossings vs **corridor footprint intersections** even without centerline crossing; shared endpoints, T, cross, offset, near-parallel, acute 15°/10°/5°, dense adjacent junction clusters and mixed width 1.2/2/2.4/4 m.
4. Distinguish genuine marking geometry overlap from screenshots of physically legitimate narrow non-road gaps. Avoid changing pavement topology to compensate for bad stripes.
5. Assess whether a simple corrected analytic clip for each offset stripe suffices or precise integer corridor/junction clipping is necessary. Choose a deterministic, testable method based on the current code; no speculative new geometry subsystem.

## Technical requirements

- Base output solely on **accepted** `RoadNetwork` + `CompiledRoadGeometry` and existing typed profile semantics. No preview/rejected candidate geometry in accepted marking layers.
- Trim the *actual width-bearing marking strip* against the appropriate junction/other-corridor exclusion regions, considering lateral offsets and dash endpoints. Do not rely exclusively on the source centerline junction position or global fixed clearance. Where a geometric cut can be made at a corridor boundary, prefer that to indiscriminately hiding long stretches.
- Edge lines **must not** continue through a road intersection; lateral lane separators/dashed center lines must end cleanly and deterministically. Preserve the intent of lane widths and material role.
- Markings must lie over valid accepted pavement; do not draw through actual holes, other disjoint terrain gaps, or outside the road corridor due to offsets/endpoints.
- Consistent deterministic behavior under source object iteration changes and reversal of segment endpoint IDs. Preserve stable dash phase policy or update it explicitly and test.
- Resolve dense overlapping intersection cutouts without producing micro-spikes, invisible broken dashes or solitary short slivers. If a minimum marking length is used, document why it affects only **visual markings**, never positive-area asphalt geometry.
- Favor pure functions for geometry. Reuse canonical integer/safe geometry primitives where practical; avoid per-frame Clipper Boolean recomputation and unnecessary high-frequency allocations. Layer remains non-raycastable.
- Maintain one physical Clipper2 asphalt mesh; no per-road asphalt overlays, no z-offset coverage hiding, no loosening `SNAP_GRID=1e-5`, no changing REQUIRED/PRODUCED/PARTITIONED, no changes to M2.1/M2.2 triangulation without independent evidence.
- Preserve simplified Build/Upgrade/Edit UX, default Build Local 2 m, region legacy dimensions and metadata, right-click cancel, middle mouse orbit and wheel zoom.

## Tests and regression fixtures

Add **before-fix** focused failing cases for:

1. A 90° junction where one source road's *edge marking* crosses an intersecting road, even though its center dash is trimmed.
2. Offset/intersecting source corridors whose **pavement footprints overlap** but whose **source centerlines do not cross within both source segment bounds**.
3. Mixed widths, wide-to-narrow T junctions, acute 15°/10°/5° crossings and diagonal corridor intersections.
4. Multi-arm / close-junction combinations similar to the user's screenshot, including parallel/nearby corridors where lines cross broad pavement at different offsets.
5. Full physical stripe rectangles, not only their centerlines: intersection with prohibited corridor/junction interiors should be empty (or any explicitly documented narrow contact policy).
6. Dash placement, endpoint reversal/order permutation, deletion, repeated Local↔Wide Upgrade and refresh after Undo/Redo.
7. Original Region 01 7-node/6-road state plus M2.1 segment-3 wide upgrade and M2.2 exact crossing regression network as available in existing fixtures. Neither physical geometry acceptance nor stripe rendering may regress.
8. A source segment unconnected to another road: normal edge, center and separator markings should remain visible rather than being globally suppressed.
9. Three.js overlay placement/rotation/strip full dimensions to catch a rendering-transform bug that pure interval tests might miss.
10. Rejection state does not publish markings for rejected geometry; previous accepted visuals remain.

Tests must exercise the actual production geometry functions, including area/strip overlap properties, not just snapshot approval. If the full screenshot network is later captured, add it as a separate exact fixture.

## Manual browser acceptance (NOT automated by Codex)

On the new app at `http://127.0.0.1:5180/` (old worktree typically 5173):

- [ ] Region 01 loads; no stray lines crossing asphalt in initial layout.
- [ ] Recreate angled, long and wide-road crossings similar to the screenshot; verify no diagonal white strokes cross the center of another road.
- [ ] Inspect the central multi-arm cluster: edge lines and dashed lane stripes stop outside intersection regions, with stable endpoints.
- [ ] Inspect right-side crossings: no orphaned tiny segments or jittering ends.
- [ ] 90°, T, 15°/10°/5° and offset corridor crossings are acceptable at varying zoom/orbit.
- [ ] Upgrade Local↔Wide, delete, Undo/Redo and new construction recompute markings and do not change original road widths unexpectedly.
- [ ] Physical asphalt remains continuous and correctly compiled; previous M2.1 and M2.2 cases still work.

Include a concise manual checklist and any identified known limitations in the roadmap; do not claim human visual acceptance without a user check.

## Work rules, checks and delivery

- Operate only in `D:\projects\traffitect-clipper2` on `experiment/clipper2`. Legacy `D:\projects\traffitect` is **read-only**. Preserve all local and untracked work. The branch can be updated remotely; `git fetch origin` and read this task with `git show origin/experiment/clipper2:docs/tasks/clipper2-m3-1-junction-marking-cleanup.md`. Do not pull, merge, reset, clean, stash, switch branches, commit or push.
- Keep the fix within M3.1 marking generation/presentation and its tests; document if evidence shows a deeper unrelated fault instead of silently broadening scope.
- Run focused regression tests **and full Vitest**, `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier check and `git diff --check`; record actual counts and existing warnings. No Playwright/full E2E.
- Update *local* `docs/experiments/clipper2-road-editor-roadmap.md` and if necessary the local parity audit with verified root cause, exact strategy, evidence, limitations and unchecked manual acceptance.
- Final response in Russian: reproduction and proven cause, before/after geometry evidence, exact changed files, test counts, risks, browser checklist and git state.
- Print the **entire** Russian report, copy the **identical** full text with PowerShell `Set-Clipboard`, verify the full `Get-Clipboard -Raw` equality including Cyrillic and newlines, and explicitly report clipboard success/failure. No abbreviated clipboard report.

**Done criterion:** true source-corridor-aware, width-aware markings in complex intersections, visually ready for user manual acceptance, with zero change to authoritative Clipper2 asphalt coverage and regression tests passing.
