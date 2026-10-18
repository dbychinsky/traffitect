# Traffitect — Migration M2: Authored Region, Scenery, and Camera Framing

**Status:** Implementation task; not yet executed
**Worktree:** `D:\projects\traffitect-clipper2`
**Branch:** `experiment/clipper2`
**Legacy reference (strictly read-only):** `D:\projects\traffitect`
**Parent audit:** `docs/experiments/clipper2-legacy-feature-parity-audit.md`
**Prerequisite:** Locally implemented M1 pure `legacyRoadNetworkAdapter.ts`.

## 0. Critical preparation and preservation

1. Read `AGENTS.md`, this task, the latest **local** audit/roadmap and `docs/experiments/clipper2-legacy-source-adapter-contract.md`. Read `src/geometry/legacyRoadNetworkAdapter.ts` and tests.
2. Inspect both local worktrees read-only before changes with `git status -sb`. The current GitHub branch **may not contain M1 source or the latest docs**. M1 and earlier work are reported uncommitted. **Never overwrite or discard local changes** to sync task files.
3. Run `git fetch origin` if needed, then read the task with `git show origin/experiment/clipper2:docs/tasks/clipper2-m2-region-scenery-camera.md`. No pull, merge, reset, clean, stash, branch switch or forced checkout.
4. Inspect old `src/core/region/regionDefinition.ts` and `src/presentation/scene/RegionSceneryLayer.tsx` plus camera/scene and any associated types/tests from the legacy worktree. Use actual source data, not manually invented decorative substitutes.
5. Do not modify the old worktree. No commit/push without user permission. Repo code/docs in English, report in Russian.

## 1. Outcome: restore recognizable legacy region in the browser

Bring the existing legacy authored **Region 01** into the new Clipper2 project as data with:
- grounded region bounds and ground size;
- existing straight source roads as an initial network;
- existing scenery placements/assets or appropriate mappings to available assets;
- camera initial position, target and bounds/framing from inspected legacy rules;
- unchanged working Road/Select tools, profile switching, deletion and compiler geometry;
- one authoritative Clipper2 pavement surface, no legacy mesh/Boolean migration.

The result should visibly resemble the old authored region while retaining the new geometry. Avoid creating a new region design or unrelated visual features.

## 2. Region data model and provenance

Create a narrowly scoped region definition module with explicit typed:
- region ID/name;
- bounds/extent/ground dimensions;
- legacy source road network input or current converted network;
- authored scenery records (kinds, positions, rotations, scales and asset references as supported);
- camera spawn, target and useful framing parameters.

Keep region data separate from React/R3F and source geometry. Preserve legacy coordinates and stable IDs; document coordinate conventions (world X/Y/Z; current X/Z plane; existing nonzero elevation unsupported). When copying only a supported subset, name it honestly.

Review which of the authored region's roads are straight and which, if any, are cubic. Never silently omit a cubic segment or flatten it into a chord while claiming exact full Region 01 migration. **If cubic roads exist**, choose one explicitly documented safe M2 presentation policy:
- fail the full-region conversion with typed `UNSUPPORTED_CUBIC_GEOMETRY` and expose diagnostics; or
- load a clearly labeled source-grounded straight-only subset for this milestone, while separately reporting excluded cubic IDs/quantities and preserving original legacy region data for the later cubic milestone.

Do not allow the adapter to return a successful partial network without explicit M2 filtering/selection and provenance.

## 3. Initialization through M1 + compiler

- Call the accepted **M1 adapter**, then `compileRoadGeometry` against the resulting current `RoadNetwork`.
- Use the existing editor/store atomic candidate→compile→publish path; do not create a second authoritative road network or bypass validation.
- Define a one-time region initialization lifecycle: initial empty state → compiled authored network; initialization must be idempotent under React StrictMode and component re-renders.
- Do not accidentally overwrite user-edited roads when the scene remounts, tool mode changes, or the region view rerenders.
- Region load should not be treated as dozens of user edit/history steps; adopt one documented history/reset convention compatible with existing Undo/Redo state, without new history feature work.
- If region compilation fails, retain previous accepted network/geometry and show a source-specific diagnostic. Never render a partial or unvalidated pavement mesh.
- After successfully loading, all existing source roads remain editable by selection, deletion and profile change where supported.
- Handle adapter legacy width/profile semantics: preserve IDs and legacy 1.2/2.4 widths without changing previously user-created current profiles (2/4 etc). Avoid global profile collisions or silent width mutation; test that the editor can still create and edit roads after load.

## 4. Scene, camera, scenery and interactions

- Render region ground/bounds using the **actual authored data**, not a hardcoded 40×40 plane when bounds differ.
- Reuse/adapt original scenery placements and lightweight scene rendering, decoupled from old store/geometry/routing/traffic modules. Do not import old road asphalt meshes or its legacy triangulation.
- Set initial camera from region framing; keep user orbit/zoom and avoid resetting camera each edit or render. Make pointer world X/Z picking and raycasting function across entire enlarged region.
- Keep scenery noninteractive for road editing unless there is an explicit scoped input rule; avoid scenery objects intercepting ground clicks.
- Keep one compiled authoritative asphalt mesh, avoid z-fighting, missing intersection surfaces and per-road overlays.
- Provide simple, visible loading and rejection diagnostics for region initialization, plus dev-only snapshot fields for region ID, loaded count, excluded unsupported segments, region bounds and camera frame.
- Preserve mobile/desktop Road tool and existing controls; do not add simulation panels or unrelated functionality.

## 4A. Camera controls — full 360-degree orbit with mouse wheel button

User-requested correction to the current camera behavior:

- Scrolling the mouse wheel **only zooms** in/out; it must not rotate the camera or switch tools.
- **Press and hold the middle mouse button (the scroll wheel), then drag the mouse** to orbit the camera around the current target. Horizontal drag must support a full continuous **360° yaw rotation**, not stop at a half-circle or a restricted azimuth. Vertical drag may adjust pitch within safe above-ground limits; do not flip below terrain.
- Keep existing useful orbit/pan gestures where they do not conflict, and document right-button behavior based on actual current controls. Mousewheel-click/drag must not start or finish roads, select roads, upgrade roads or change history.
- Camera target and controls must work across the authored Region 01 bounds and must not reset after selection, road edits, or rerenders.
- Verify in browser with multiple full middle-button drag rotations, zoom with wheel scroll, and build a road immediately after rotating. Do not claim full 360° rotation from HTTP 200 or unit tests alone.

## 4B. Road upgrade workflow — Cities: Skylines-style interaction

User-requested UX correction: **merely selecting a road must NEVER change its width**. Replace any implicit "select road → becomes wider" behavior with an intentional road **Upgrade** action.

- Keep `Select` mode strictly read-only: clicking a source road highlights it and shows its profile/width; no automatic geometry or history mutation.
- Add a simple, explicit `Upgrade` mode in the existing Road tool panel (do not redesign the whole UI). The user **chooses the target road profile/type first** (e.g. existing `local`/`wide`; `highway` only if integrated and validated) and then clicks an existing source road to apply that profile. This is the interaction principle inspired by Cities: Skylines; it is not a requirement to copy its entire UI.
- Upgrade a source road segment, never an arbitrary compiled split piece or asphalt triangle. Hit-testing must be deterministic at intersections, work at different zoom levels and not intercept camera drags.
- Show hovered road/upgrade target preview or highlight clearly without mutating the accepted network before click. If same profile is already applied, do nothing (no history step/no compile).
- An upgrade click uses the **existing atomic profile-change transaction**: candidate `RoadNetwork` → `compileRoadGeometry` → publish network+surface together on valid, or preserve previous accepted state and show typed rejection on failure.
- Preserve segment ID, neighboring roads, junction connectivity and source-to-compiled mapping. Do not mutate legacy adapter profile catalog globally just to upgrade one road. Make it possible to switch road type/profile again by choosing another target profile.
- After a successful upgrade, keep Upgrade mode active to allow upgrading multiple roads, unless explicit user choice exits it. `Escape` cancels hover/upgrade targeting or returns to Select/Road mode in a documented manner, without undoing accepted road changes.
- Reuse existing `changeProfile`/history boundary, if present. Do not create a second profile-mutation implementation, and do not add new Undo/Redo features in this task.
- The existing Phase 4.1 explicit property-edit controls may remain only if clearly intentional. Remove/disable any profile change triggered as a side effect of selection, and make the primary interaction "choose profile → click road".
- Do not draw a second accepted asphalt mesh to highlight an upgrade; reuse non-interactive outline/centerline indicators.

## 5. Unit tests and acceptance evidence

Add focused Vitest tests grounded in legacy region data for:

1. Authored Region 01 bounds/positions and scene semantics match the read-only source.
2. Straight network successfully adapts through M1 and compiles with the current compiler, preserving exact source IDs, profile widths and relevant node positions.
3. Explicit unsupported cubic/elevation policy with segment IDs and no silent loss.
4. Region initialization publishes network+compiled geometry atomically, with idempotence under repeated initialization.
5. Failed initialization leaves accepted state untouched and diagnostic visible.
6. Region loading does not clobber existing edits on remount.
7. Undo/Redo initialization convention is defined and consistent without accidentally creating N history steps.
8. Pre-existing road tools, road selection, deletion, profile edits, snapping and connected crossings still work with region data.
9. Profile collision/reuse between legacy local/wide/highway and current catalog does not silently rewrite existing roads.
10. Scenery mapping, camera settings/target, ground picking and ground bounds are testable; no scenery raycast obstruction.
11. Deterministic region load and compiled geometry given source record order permutations.
12. Existing M1 and Phase 1–4.2 regression tests remain green.
13. Select mode clicking a road never changes profile, area or history; Upgrade mode changes only clicked source segment's profile after preselecting target profile.
14. Upgrade success/rejection and same-profile no-op use the existing atomic edit/history logic and preserve unrelated roads and IDs.
15. Upgrade road picking works near intersections and under different zoom levels; camera middle-button drag never upgrades or builds roads.
16. Middle-button drag changes camera yaw through 360° without changing road state; wheel scroll changes zoom only. Validate event/control configuration and supplement with manual browser review.

Track unconverted features precisely; this M2 is not full legacy parity.

## 6. Browser acceptance — user must verify

Run the new project Vite server (typically `http://127.0.0.1:5180/`, never confuse with legacy on 5173). Do not kill other dev servers. An HTTP 200 proves serving, not interaction.

Provide this manual checklist:

- [ ] Region 01 opens with recognizable authored ground, road layout and scenery.
- [ ] Camera initially frames the region; **hold and drag the middle mouse button (scroll wheel) to orbit horizontally through a full 360°**; **scroll the wheel to zoom only**. Camera movement must not edit roads.
- [ ] Existing straight roads are visible as one coherent pavement, including junctions without cracks/spikes.
- [ ] Selecting an existing road highlights it **without changing width/profile**.
- [ ] Choose Upgrade mode, select target profile (e.g. wide), then click a road to widen **that road only**; select local and click to switch it back. The target preview must not alter geometry before click.
- [ ] Upgrading a road does not affect nearby roads and preserves crossings; an invalid upgrade rejects atomically with visible diagnostics.
- [ ] Region road can also be deleted using existing management controls.
- [ ] New road can be added over region ground and joined to an existing road.
- [ ] Empty/new scene behavior (if exposed) does not wipe the region unexpectedly.
- [ ] Reload/remount semantics are documented and match user expectation; edits never disappear from incidental rerenders.
- [ ] Typed diagnostic is visible if the authored region contains unsupported cubic/nonzero elevation.
- [ ] Debug snapshot matches region ID, network counts, exclusions and compilation status.

Record an actual screenshot/user acceptance outcome; no claims of manual click testing from HTTP status alone. Mark M2 **implementation complete — awaiting manual browser acceptance** until the user confirms.

## 7. Out of scope

No cubic compiler, curved-road editing, lane topology, markings, materials parity, routing, traffic, vehicles, analytics, closures, persistence or bulk migration of legacy UI. The explicitly requested middle-button 360° camera orbit and intentional road Upgrade mode in §4A–4B are in scope. No copying old B1–B5 Boolean/triangulation stack. No silent fallback, tolerance weakening, clipping away thin positive-area features or bogus visual overlays.

Stop and report a genuine blocker if region data cannot be adapted without losing identities/coverage, if a profile name collision cannot be resolved without changing existing user roads, or if the initial network would bypass atomic geometry validation.

## 8. Verification, docs and report

Run targeted Vitest and applicable existing geometry/editor/adapter tests, `npm run typecheck`, `npm run lint`, `npm run build`, changed-files Prettier and `git diff --check`. Report `architecture:check` absence if unavailable; don't mass-format unrelated baseline files. No Playwright/full E2E.

Create/update a short English M2 region-migration record documenting provenance, included/excluded roads, region assets, exact data choices, camera settings, middle-button 360° orbit vs wheel zoom behavior, road selection vs Upgrade mode semantics, initialization semantics, test results and unsupported legacy capabilities. Update **local** roadmap preserving Phase 2/3/4.1 acceptance, deferred Phase 4.2, M1 status and local changes. Don't start M3.

Print a **complete final report in Russian** with files, exact feature coverage, ground/source coordinate mappings, road counts/IDs, camera/scenery behavior, tests/checks, actual browser URL/manual status and blockers. Confirm no commit/push, legacy worktree modification, Playwright or full E2E.

**Mandatory clipboard:** Copy the same complete report with Windows PowerShell `Set-Clipboard`, verify entire `Get-Clipboard -Raw` text including Cyrillic (accounting only for platform terminal newline normalization) and explicitly state whether comparison succeeded. Never copy only a summary.
