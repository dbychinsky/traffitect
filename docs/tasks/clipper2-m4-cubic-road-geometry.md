# Traffitect — M4: Restore Cubic Bézier Roads in the Clipper2 Road Editor

**Status:** Implementation task; awaiting Codex execution and user browser acceptance
**Current worktree:** `D:\projects\traffitect-clipper2`
**Branch:** `experiment/clipper2`
**Read-only legacy worktree:** `D:\projects\traffitect`
**Scope:** M4 only — **real source curves, topology, compiled asphalt, editor interaction, markings**. M5 routing, lane graph, flows, simulation and traffic presentation are excluded.

## 1. Purpose and migration boundary

Restore the pre-existing Traffitect **cubic Bézier road** feature by adapting its source model and intended interaction to the current Clipper2 architecture. No renderer-only cosmetic curved roads or straight-line substitutes. A user-created curved road must be one stable source segment with two endpoint node identities plus validated curve controls, compile to correct physical pavement, intersect other straight/curved roads, and participate in Build, Select, Upgrade, Delete and Undo/Redo.

M1–M3.3, in particular M2.1/M2.2 exact lattice triangulation, M3.1 source-corridor-aware lane marking clipping, and M3.3 reliable keyboard history/camera, are accepted dependencies. Do not sacrifice those features or create second overlapping asphalt geometry.

The parity audit specifies M4 after road profile/junction presentation and before routing: explicit cubic metadata, validation, projection, intersections, splitting, length, and full coverage verification preserving atomic publish. The exact existing legacy authoring workflow and control conventions MUST be discovered by reading the **actual local legacy source** before deciding final UI behavior. Keep the current simplified Build / Upgrade / Edit panel; expose a straightforward Straight/Curve choice within Build only if appropriate to that source-grounded behavior.

## 2. Source audit required before coding

1. Read `AGENTS.md`; current local roadmap `docs/experiments/clipper2-road-editor-roadmap.md`; parity audit; M1 adapter contract; M2, M2.1, M2.2, M3, M3.1, M3.2 and M3.3 tasks and tests; current implementation. Local sources may be ahead of or differ from the remote; do NOT discard local work.
2. Read actual **read-only legacy worktree**: `src/core/road-network/roadNetwork.ts`, `src/core/road-network/roadProfiles.ts`, `src/presentation/scene/RoadEditorScene.tsx`, `src/presentation/scene/CityScene.tsx` and real curve/Bezier/intersection helpers found by source search. Locate exact control points, tangent conventions, samples, source IDs and editor gestures. No guesses about legacy UX or numeric tolerances.
3. Examine current `src/geometry/roadGeometryTypes.ts` (`RoadSegment` currently straight between nodes), `src/geometry/legacyRoadNetworkAdapter.ts` (legacy `geometry.kind:'cubic-bezier'` with `startControl/endControl` currently rejected), `src/geometry/roadGeometryCompiler.ts`, `src/geometry/clipper2Adapter.ts`, triangulation and fixtures, `src/editor/roadEditorTransaction.ts`, store/history and debug bridge, `src/scene/roadMarkingGeometry.ts`, `src/scene/RoadLaneMarkings.tsx`, `src/scene/CityScene.tsx` and `src/components/RoadToolPanel/RoadToolPanel.tsx`.
4. Before implementing, add a concise **curve contract and parity mapping** to a local design note: source kind and control conventions; elevation policy; widths/normal offsets; sampling/approximation guarantee; intersections and splitting; stable IDs; editor creation UX; compatibility with M1 and future M5. Clearly distinguish what actually existed in old code from new engineering needed for Clipper2.
5. Keep original Region 01's 7-node/6-straight-road authored state, namespaced legacy widths 1.2/2.4/1.2 and current Local 2/Wide 4 profiles intact.

## 3. Pure source geometry contract

- Extend `RoadSegment` with a clear **backward-compatible** discriminated straight-or-cubic geometry representation. Old records without curve geometry remain straight without migrations across fixtures. Cubics store two **absolute-world-space X/Z** control points if consistent with validated legacy convention; do not mix relative and absolute controls. Use correct `P0=startNode`, `P1=startControl`, `P2=endControl`, `P3=endNode` cubic evaluation.
- Adapt legacy source `cubic-bezier` records via M1 adapter with stable original node/segment IDs and profile identity, no silent straightening. Respect existing typed rejection for **nonzero legacy Y elevation** while new compiler is planar; reject invalid/nonfinite controls and unsafe lattice conversion with typed diagnostics. Do not silently project elevated curves to ground.
- Pure deterministic evaluate(t), tangent/normal, projection of cursor to curve, adaptive flattening, arc length/path distance, bounding boxes and nearest road picking. Define handling of cusp/zero tangent, coincident endpoints, self-intersecting curves, very tight curvature and near-parallel overlaps; accept safely with verified physical coverage or **explicitly reject with typed geometric reason**. Avoid infinite loops and unbounded adaptive recursion.
- Sampling should be **adaptive to curvature and current SNAP_GRID=1e-5/geometry guarantee**, not just a hardcoded tiny or giant number of uniform segments. Document explicit max error, maximum segment count/depth, and the relationship to integer lattice snap and safe area. Identical input must produce identical canonical polygon output irrespective of record insertion order; reversed endpoint/control order must represent the same physical curve (reverse control points correctly).
- Provide strict accepted input validation with stable source-ID diagnostics and deterministic numerical limits. Do not add a tolerance fudge to silence coverage failures.

## 4. Curve pavement corridor and Clipper2 physical union

- Compile a curved segment into a **finite-width curved corridor**, including joins and endcaps based on original semantics or a documented source-grounded/current-policy choice. Curves must not be approximated as one straight rectangle; corners, sharp turn transitions and caps must be deterministic, self-intersection safe and lattice-safe.
- Reuse the **existing** authoritative Clipper2 Boolean union for the pavement. `REQUIRED` = actual positive-area road union; `PRODUCED` = compiled pavement; `PARTITIONED` = triangulated physical surface. Independently check all three, area and both-direction spatial differences. Zero phantom overlaps, holes, missing positive-area slivers, spikes or invisible loss. No per-segment/asphalt overlay, no legacy B1–B5, no disabling exact checks or increasing SNAP_GRID.
- Support straight-straight existing cases identically; straight-curve, curve-curve, T/end-join, crossing, close and acute intersections. Intersection detection must use the **actual curve path** with deterministic refinement/split representation and stable piece source parameters (t ranges); never derive topology by assuming the flattened rendering triangles are graph edges.
- Preserve `CompiledJunction`, `CompiledSegmentPiece`, `sourceToCompiled` mapping for future routing and lane work. Piece IDs deterministic across permutations and after undo/redo; model real intersections separately from merely visually close corridors. For approximate curve intersections specify how errors are bounded and ambiguous tangency handled. Explicit typed rejection is acceptable for demonstrably unsupported degeneracies.
- Existing constrained Clipper2 triangulator may return invalid triangles despite success: retain M2.1 ear clipping, M2.2 with-holes fallback, exact triangulation validation and fail-closed atomic behavior. Existing thin triangle `POSITIVE_AREA_LOST` contract stays intact.
- Do not change Region 01 source or highway/local width semantics. Preserve material/marking presentation and no-duplicate-physical-surface requirements.

## 5. M4 editor UX and state/history

- Source-grounded, simple curve-building workflow with **preview** of proposed path and real corridor width. Prefer start/end plus curvature control gesture(s) consistent with legacy input; if legacy workflow differs, explain and implement a minimally usable editor variant rather than secretly using straight segments.
- A new curve must be an accepted stable source segment after the atomic compile transaction. Any incomplete gesture can be canceled using existing **right click and Escape**; cancellation must not leave nodes, phantom markings, history entries or preview geometry.
- Build Straight remains the **default** using Local 2 m. Switching modes/profiles must not unexpectedly change existing roads. Upgrade applies selected profile to either straight or cubic source segment; Select/Delete works along curve (pick closest curve, not chord), highlighting follows actual curve not a diagonal line. Undo/Redo restore curve endpoints/controls/source geometry, asphalt and markings. Use current history stack, do not create another.
- Keep verified M3.3 input semantics: left click only editor actions, left drag no camera movement; middle hold+drag orbit, wheel zoom; right click cancels unfinished construction; WASD/arrow keys pan relative to camera; Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z on Russian and Latin keyboard layouts. Curve control dragging if necessary must be deliberately distinguished from ordinary orbit/drag and should be testable.
- Render preview as derived, non-authoritative geometry and avoid expensive full Clipper2 recompilation on every cursor move if not necessary. No renderer-only false acceptance; when committed, always use the real compiler.
- Add focused UI indication for Straight vs Curve without restoring large/debug toolbars. Do not start a new editor architecture.

## 6. M3/M3.1 curved lane markings

- Derive markings from **accepted cubic centerlines and their actual lane/profile semantics**, not a chord between endpoints. Legacy 2/4-lane center dividers, dashed separators and edge lines follow the curve via stable arc-length sampling; preserve width-relative offsets and material roles.
- Extend M3.1 corridor-aware **full strip** clipping at straight/curve and curve/curve junctions: trim visible marking footprints against other accepted corridors and holes, including sharp crossings, so lines do not run through other roads.
- Preserve deterministic dash spacing along arc length, reversed direction invariance, delete/upgrade/undo refresh, nonraycastable presentation and one physical union asphalt. Explicitly document accuracy/budget for curved stripe tessellation.
- Avoid calling render-layer markers part of the traffic lane graph; M6 will implement that later.

## 7. Required automated regressions (red before green where applicable)

**Source and geometry**
- Straight implicit backward compatibility, exact legacy cubic adapter support with node/segment/profile IDs, nonzero Y rejection, unknown/invalid controls, unsafe numeric range and near-degenerate cases.
- Cubic evaluate/tangent/projection/arc length at known analytically tractable cases; endpoint reversal with reversed controls, canonical determinism under input record order.
- Curved corridor width and connectedness: simple quarter turn, S curve, shallow turn, tight turn, near-straight, and optional self-crossing rejected explicitly.
- Straight↔curve, curve↔curve intersections, T and endpoint joins, near-parallel/no-intersection, acute crossings, close multi-junctions and disconnected curved islands; deterministic source-piece IDs and parameter ordering.
- Physical union exact `REQUIRED`/`PRODUCED`/`PARTITIONED`, holes, point-only touch, doubled lattice area, triangle union, missing/added symmetric differences and preserved thin positive-area features.
- Existing M2.1 Region 01 upgrade and M2.2 exact 11-node/8-road with-holes candidate; Phase 3 grid/loops/crossings, source permutation and restart stability.

**State/editor**
- Build Straight default; Curve creation with correct preview, accepted controls/ID, typed failures and cancel/escape; no partial edits to network/history.
- Selection/picking/highlighting along curved centerline; Delete; profile Upgrade Local↔Wide; repeated Undo/Redo and stable M3.1 marking update for both straight and cubic records; rejected edit leaves state and history intact.
- Interaction with LMB/PKM/MMB/WASD + Russian-keyboard Ctrl+Z fix without regression.

**Visual and markings**
- Dash spacing measured along actual curve arc length, edges and four-lane separation; junction clip against full stripe area at mixed curved intersections; no marking drawn outside physical pavement, through holes or across another corridor.
- Finite vertices, no flipped normals/missing top faces/spikes in stress curves, stable geometry during pan/orbit and after upgrading.

Use Vitest for pure geometry and focused R3F/store tests; no Playwright/full browser E2E. Do not misrepresent coarse tests as exact curve coverage proof.

## 8. Mandatory milestone gates — avoid enormous speculative rewrites

Work in ordered, testable internal checkpoints **within M4**:

1. **M4-A:** source/adapter curve contract, pure evaluation/validation/projection and regression fixtures; straight path identical.
2. **M4-B:** deterministic curved corridor + source topology intersections, parameterized splits, exact compiled union coverage and robust triangulation.
3. **M4-C:** usable Build/preview/Select/Upgrade/Delete/Undo/Redo curve editing; M3.1 compliant curved markings.

At each checkpoint run focused tests and document any unsupported geometry. If M4-B cannot satisfy exact coverage or topology for a class of curves, do **not** paper over it with renderer-only curves or disable verification to finish the UI; fail closed, report the limitation and stop dependent work rather than pretending the full M4 is done. These are internal development gates, not new roadmap feature detours.

## 9. User manual browser acceptance

New app ordinarily `http://127.0.0.1:5180/` (legacy app might be 5173).

- [ ] Build → default Straight/Local 2 m works exactly as before.
- [ ] Switch to Curve and build one simple curved road following the intended preview; confirm accepted asphalt is truly curved, coherent and correctly sized.
- [ ] Build an S-shaped road and an additional curved road crossing a straight road, then two curves crossing. No compiler rejection for supported ordinary geometry, holes, flashing/double asphalt, surface gaps or spikes.
- [ ] Markings follow arc and stop before crossings; dashed lines maintain consistent spacing and four-lane road renders its expected dividers.
- [ ] Select a curve by clicking in its middle far away from the straight endpoint-to-endpoint chord; Upgrade to Wide and back; Delete and Undo/Redo (with Russian layout) restore all geometry/markings correctly.
- [ ] Cancel incomplete curve using right click and Esc, ensure no ghost source or history changes.
- [ ] LMB click remains reliable; LMB drag does not pan; MMB rotates; wheel zooms; WASD/arrows pan relative to view.
- [ ] Confirm all original Region 01 streets/scenery/markings, previous M2.1/M2.2 diagonal intersections and M3.1 fixes still look correct.
- [ ] For any failure save `window.__TRAFFITECT_TEST__.getSnapshot()` and a screenshot; describe scenario and exact candidate. Manual browser acceptance must remain **unchecked** until the user performs it.

## 10. Safety, verification, documentation and full Russian report

- Work only in `D:\projects\traffitect-clipper2` on `experiment/clipper2`; legacy `D:\projects\traffitect` STRICT READ-ONLY. Preserve all local modified/untracked work. `git fetch origin` then read this full task via `git show origin/experiment/clipper2:docs/tasks/clipper2-m4-cubic-road-geometry.md`. Remote may contain task commits beyond local HEAD: **never** pull, merge, reset, clean, stash, change branches, commit or push.
- Run focused + full Vitest, `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier on all changed files and `git diff --check`; report actual results/counts and remaining warnings. No Playwright/full browser E2E.
- Update **local** roadmap and parity audit with verified curve capabilities, source-grounded legacy similarities/differences, explicit supported vs rejected geometry, coverage evidence, test results and manual checklist. Do not silently erase prior M3.1/M3.3 acceptance evidence.
- Produce entire report **in Russian**: legacy findings; M4-A/B/C progress; exact source/compiled curve contracts; thresholds and numeric strategy; geometry proofs/diagnostics; editor UX/marking scope; files; full checks; known limitations; manual browser instructions; git state. Print it in full.
- Copy the **identical full Russian report** to Windows clipboard using PowerShell `Set-Clipboard` and verify a complete equal `Get-Clipboard -Raw` round trip preserving Cyrillic and newlines; state success or exact failure. No abbreviated clipboard content.

**Definition of done:** source-grounded cubic segments are fully integrated into authoritative Clipper2 geometry and current road editor, with safe topology, accurate curve-following markings, stable history and preservation of every accepted straight-road invariant. Implementation success does NOT substitute for manual browser acceptance.
