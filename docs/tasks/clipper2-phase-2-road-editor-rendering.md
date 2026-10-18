# Traffitect — Phase 2: Road Editor and Compiled Pavement Rendering

**Status:** Approved implementation task; NOT yet completed  
**Repository:** `D:\projects\traffitect-clipper2`  
**Branch:** `experiment/clipper2`  
**Legacy reference (read-only):** `D:\projects\traffitect`  
**Roadmap:** `docs/experiments/clipper2-road-editor-roadmap.md`  
**Prerequisite:** Phase 1 minimal road geometry compiler is complete in the current branch.

## 0. Required preparation

1. Read `AGENTS.md`, this file in full, and the related project documentation:
   - `docs/experiments/clipper2-road-editor-roadmap.md`
   - `docs/experiments/clipper2-geometry-contract.md`
   - `docs/experiments/clipper2-isolated-geometry-spike.md`
   - `docs/experiments/clipper2-browser-milestone.md`
2. Inspect actual current implementation before designing an editor: `src/geometry/roadGeometryTypes.ts`, `roadGeometryCompiler.ts`, `roadGeometryTriangulation.ts`, `clipper2Adapter.ts`, `src/App.tsx`, and the current scene components and store.
3. Record `git status -sb` and preserve all pre-existing local modified/untracked files. `git fetch origin` is allowed; **do not pull/merge/reset/clean/stash or overwrite local edits**. If local HEAD is behind the task commit, read the task directly from `origin/experiment/clipper2`. Never checkout the old worktree.
4. The existing `clipper2-browser-milestone.md` describes an earlier **read-only diagnostic spike**, not the Phase 2 acceptance contract. This task and the updated roadmap authorize an interactive Road tool and renderer **for Phase 2 only**. Do not reinterpret the earlier spike's “no editor” statement as forbidding this phase; also do not rewrite the older experiment record to pretend it implemented an editor.
5. Do not commit/push without the user's explicit permission.

## 1. Goal — an actual playable browser vertical slice

In the current React/Three.js/React Three Fiber app, a person can:

- Select the Road tool.
- Left-click an unobstructed ground point to start a straight road.
- Move the mouse to see a clearly distinguished, lightweight preview.
- Left-click again to compile and place a road.
- Draw successive roads without reloading the scene.
- Cross an existing road with a new road to create a real compiled junction.
- Build a connected road and a T-junction.
- Press Escape to cancel an unfinished road, without deleting published roads.
- See a single correct compiled asphalt surface: no overlapping coplanar road/junction meshes, no visible holes, spikes or cracks in the supported scenarios.
- Get a clear diagnostic on a rejected operation, while the previous network and rendered surface remain unchanged.

Deliver working code **and** a verifiable manual browser test procedure; do not claim to have performed browser interaction if you did not actually perform it.

### Scope boundaries

No legacy B1–B5 migration, traffic simulation, routing, vehicles, lane graph, lane markings (B6), persistence, undo/redo, complex asset design, cloud services or full performance optimization. Keep the UI intentionally minimal. Do not fix unrelated pre-existing formatting or refactor the entire app.

## 2. Architecture — small and inspectable

Keep pure geometry independent of React, Three.js and pointer events. Prefer these responsibilities (adapt names to established conventions):

- **Road editor state / actions:** active tool, network, compiled geometry, construction start, pointer preview, last rejection.
- **Road input coordinator:** converts intentional ground clicks/movement/Escape to editor actions without coupling geometry to R3F.
- **Geometry transaction:** candidate RoadNetwork → `compileRoadGeometry(candidate)` → publish network and compiled geometry atomically on `valid`; on `rejected`, retain the previous published pair and record diagnostic with candidate network.
- **Compiled pavement mesh adapter:** converts accepted lattice triangles into `THREE.BufferGeometry` using the compiler's `LatticeFrame` and `SNAP_GRID`, with correct X/Z-to-3D mapping, indices/winding/normals and disposal.
- **Scene/UI:** canvas, ground interaction plane, camera controls, pavement mesh, preview, simple tool toggle and diagnostics overlay.

Zustand is available in the project's stack; use it or the existing state pattern, avoiding redundant competing states. Do not maintain an editable network separate from the network actually used to render accepted geometry.

### Road identity and intersection behavior

- Use existing Phase 1 RoadNetwork and compilation contracts; no second geometry model.
- Source node/segment IDs remain stable and deterministic. New IDs must not depend on unrelated input record iteration.
- Crossing/T-junction split topology comes from the Phase 1 compiler; do not mutate an accepted published network merely to visualize derived split pieces unless the documented compiler/editor identity contract requires it.
- A click near an existing node or segment uses intentional, documented snapping rather than an arbitrary screen-space/world-space guess. Define a small interaction contract for nodes, segments, and free ground points.
- Handle new segment endpoints on existing road centerlines so T-junctions and crossings are intentional. Avoid creating accidental zero-length or duplicate segments; reject with typed diagnostics when unsupported.
- Ground picking must work over asphalt and previews: pickable objects must not swallow finishing clicks. Where relevant make non-interactive meshes non-raycastable, or use an explicit priority/input interaction strategy. Keep camera orbit controls usable and ensure orbit drag does not place roads.

## 3. Input behavior and preview

- Road tool click 1 sets `constructionStart`; click 2 creates candidate segment, compiles, and publishes on success.
- Pointer movement updates **preview only**. It must not modify published network or compiled geometry.
- Preview is visually distinguishable from the accepted asphalt; it must not use the same overlapping coplanar compiled surface.
- After success, the editor returns to a documented ready-to-start state (or deliberate chain-building behavior, if explicitly documented); it must never silently remain trapped in preview.
- Escape cancels the current unfinished construction.
- Ignore non-primary mouse buttons, pointer events for UI controls, and click-like events resulting from orbit gestures.
- Failed clicks must not disappear silently. Show the compiler's actual diagnostic code/message, retain the last rejected candidate and preserve diagnostic across pointermove until a new construction attempt, cancel, reset or another documented explicit action.
- Do not use synthetic pointer-to-ground coordinates in production logic; the input bridge must be exercised in scene-level tests where feasible.

## 4. Rendering contract

- Draw **one authoritative compiled pavement mesh** (multiple disconnected subregions may share one BufferGeometry, as supported by the compiled triangles).
- Never draw per-segment and per-junction asphalt together beneath the union mesh.
- Convert exact lattice positions back to world X/Z using the compiler's frame and grid; do not silently assume frame origin zero.
- Check triangle orientation for top-facing rendering. Normals and UVs may be minimal; keep correct 3D winding and stable mesh cleanup on replacement/unmount.
- Render preview as an ephemeral overlay/outline with separate semantics, not as a second accepted mesh.
- Keep the ground visually distinguishable; no z-offsets/depth tricks to hide overlapping road surfaces. A small documented height above ground is permissible to avoid coincident road-vs-ground surfaces, but **not** to cover road-vs-road overlaps.
- Never render rejected or partial compiled geometry.

## 5. Atomic transaction and diagnostics

At minimum expose, in development only, a read-only snapshot or `window.__TRAFFITECT_TEST__` helper containing:

- current tool and source profile;
- accepted node/segment counts and optionally IDs;
- accepted compiled status, pavement area, triangle count and topological junction count;
- construction start and preview end;
- last attempted result (`valid | rejected`) and rejection code, message, full candidate network and diagnostics.

Do not expose mutating test APIs to production or let the debug bridge interfere with runtime interactions.

Present a small browser UI status with concise diagnosis (no large design work). Importantly, distinguish **last accepted geometry** from **most recent rejected candidate**, so the user can inspect compiler failures after pointer movement.

A failure must be fail-closed:
- published `network` unchanged;
- published `compiledGeometry` unchanged;
- no new rendered mesh;
- error visible;
- current interaction remains recoverable (cancel/retry).

## 6. Tests

Use focused Vitest/component/state tests. Add meaningful coverage for:

1. First click starts and second click commits a valid straight road.
2. Pointermove preview never publishes geometry.
3. Repeated construction creates multiple roads.
4. Endpoint-connected road.
5. Perpendicular crossing forms proper split mapping/junction from Phase 1.
6. Diagonal crossing.
7. T-junction with snapping to centerline.
8. Escape cancellation.
9. Invalid/unsupported geometry rejects atomically with exact diagnostic/candidate and preserves last accepted rendering.
10. Rejection persists after pointermove; next explicitly defined editor action clears/replaces it.
11. Pointer/ground hit rules (UI clicks, non-primary clicks, camera drag, pavement/preview raycast) under the available test environment.
12. Mesh construction from a nonzero `LatticeFrame`: position, topology, orientation, triangle area, and resource disposal.
13. No duplicate coplanar asphalt surfaces; no degenerate triangles or missing/added surface for Phase 1-supported configurations.
14. Stable IDs/compilation under reordered network records, where relevant.

Retain and run relevant Phase 1 geometry tests and Clipper2 adapter tests. Historical complex browser fixtures and thin-feature scenario remain regression evidence; **Phase 2 is not required to accept the previously unsupported 17-node candidate**, but must never silently accept wrong geometry. Preserve `POSITIVE_AREA_LOST` semantics.

## 7. Manual browser acceptance — mandatory handoff

At the end, run the app if feasible (without killing existing development processes), ensure it serves and provide the exact local URL. Do **not** claim manual click testing you could not perform.

Provide this specific manual acceptance checklist for the user:

- [ ] Road tool is visible and selected.
- [ ] Draw one straight segment with two clicks.
- [ ] Draw another road across it and verify the intersection, no triangular spikes.
- [ ] Draw a diagonal crossing and a T-junction.
- [ ] Build three or more consecutive segments and verify consistent completion.
- [ ] Orbit/drag camera without placing a road.
- [ ] Press Escape during preview; accepted roads stay.
- [ ] Trigger an invalid construction and verify the previous geometry is unchanged and rejection diagnostics remain visible.
- [ ] Inspect the resulting pavement visually for cracks, overlaps, missing fill and incorrect winding.
- [ ] Capture screenshot and development diagnostics if there is any discrepancy.

**Phase 2 cannot be marked fully accepted based on automated tests alone.** Mark implementation complete but `awaiting manual browser acceptance` until user confirms the visual/input scenarios. This distinction is mandatory.

## 8. Verification and no-go conditions

Run:
- focused Vitest tests and existing relevant Phase 1 tests;
- `npm run typecheck`;
- `npm run lint`;
- `npm run build`;
- Prettier check on changed files;
- `git diff --check`.

Run `architecture:check` only if it exists. The `main`-derived baseline previously contained unrelated formatting failures; do not mass-format it as part of Phase 2.

Do not run Playwright or full E2E.

Stop and report a blocker instead of silently degrading any of the following:
- A regular crossing or T-junction cannot be rendered accurately from Phase 1 accepted geometry.
- Clipper2 or triangulation loses a positive-area polygon.
- Clicks are lost because UI/mesh interaction intercepts them.
- Atomically preserving accepted `network` and `compiledGeometry` cannot be guaranteed.
- A new feature demands importing the legacy B1–B5 architecture wholesale.

Do not relax `SNAP_GRID` or geometry tolerances or add fallback rendering.

## 9. Documentation and final report

Update `docs/experiments/clipper2-road-editor-roadmap.md` truthfully with:

- implemented Phase 2 modules and tests;
- browser URL and whether the app actually launched;
- Phase 2 status: `implementation complete — awaiting manual browser acceptance` or `blocked` until manual confirmation;
- known limitations and the next phase, without starting Phase 3.

Preserve the prior diagnostic-spike `clipper2-browser-milestone.md` as historical experimental scope; optionally clarify via a short note in the roadmap, rather than rewriting its acceptance criteria retroactively.

**Final report must be fully in Russian**, listing:

1. Implemented files/modules, UI and actual interaction behavior.
2. Rendering pipeline and why there are no per-road overlapping asphalt meshes.
3. Transaction and diagnostic lifecycle.
4. Test/check results with exact counts and truthful failures.
5. Browser launch URL and manual test status.
6. Supported and unsupported cases.
7. Exact outstanding blockers and next required user browser checks.
8. Confirmation that no commit/push, legacy worktree modifications, Playwright or full E2E occurred.

**Mandatory clipboard contract:** Display the **entire** report in the Codex answer and copy the **identical full Russian report** to the Windows clipboard with PowerShell `Set-Clipboard`. Verify a `Get-Clipboard` round-trip with Cyrillic preserved, state success or the exact failure. Do not claim success without verification.

**No commit or push without explicit user permission.**
