# Traffitect — M5: Source-Graph Routing, Waypoints, and Unavailable Road Segments

**Status:** Implementation task; browser acceptance pending.
**Current worktree:** `D:\projects\traffitect-clipper2`
**Required branch:** `experiment/clipper2`
**Legacy worktree:** `D:\projects\traffitect` (strictly read-only)
**Prerequisites:** M4, M4.1 and M4.2 implemented in the local worktree; last user manual check passed curve construction → RMB cancellation → new curve → Undo/Redo, with contextmenu exception gone. Curved dash uniformity remains a *deferred presentation issue*, NOT part of M5.

## 1. Goal and migration boundary

Restore the **legacy M5 routing behavior**, not a traffic simulation: deterministic shortest-route search on **stable source node/segment IDs**, optional ordered waypoints, explicit unavailable/closed segment filtering, and typed unreachable/invalid outcomes. Connect it to the currently accepted editor source graph with small discoverable browser controls and a visible route overlay so the user can verify it. Do not implement M6 lane graphs, M7 flow demand or signals, M8 simulation, M9 cars/analytics, persistence, backend, or new geometry features.

Follow the roadmap `docs/experiments/clipper2-road-editor-roadmap.md` and parity audit `docs/experiments/clipper2-legacy-feature-parity-audit.md`, whose migration step 5 explicitly says to port pure shortest path, waypoints, typed unreachable results, and unavailable segments from the legacy `src/core/routing/roadRouter.ts`. Step 6 (lanes) follows separately.

**The route graph is the authored/accepted source RoadNetwork, NOT compiled asphalt triangles, Clipper union boundaries, or visual lane markings.** A physical surface intersection does not automatically imply a navigable traffic junction: clarify the source-topology policy explicitly, and never infer an edge connection merely from overlapping asphalt or coincident endpoint coordinates with different IDs.

## 2. Mandatory source audit before coding

Read `AGENTS.md`, current worktree M4.2 code, legacy `D:\projects\traffitect\src\core\routing\roadRouter.ts`, relevant old routing tests and route consumers, old `roadNetwork.ts` contract, plus current:
- `src/geometry/roadGeometryTypes.ts`, `src/geometry/cubicBezier.ts`, `src/geometry/roadCenterlineGeometry.ts`, compiler output/source-to-compiled mapping;
- `src/state/roadEditorStore.ts`, editor transaction/history/selection/profile definitions;
- `src/region/regionDefinition.ts`, `src/components/RoadToolPanel/RoadToolPanel.tsx`, `src/scene/CityScene.tsx`, marking render paths and `AGENTS.md`.

Write a concise local **M5 routing contract/parity note** before implementation. Identify precisely what legacy `RoadRouter` exposed (return shapes, failures, ties, waypoint handling, closure set, cost model) and which semantics can be reused. Use names and conventions compatible with legacy when appropriate, but adapt to current typed source graph; do NOT copy legacy Boolean road geometry or introduce a second mutable road graph. Describe any deliberate differences and tests.

**Important:** M4.1 snaps to existing endpoints and reuses node ID; snap OFF can create unconnected endpoints that look visually near each other. Routes must respect IDs. Old Region 01 shares authored nodes; source cubic intersections may produce *compiled junctions* without corresponding source nodes, so distinguish physical graph routing from eventual traffic intersection routing. Decide & document policy after inspecting exact current source model; the default for M5 is **only connected source endpoints**. Routing across mid-segment crossings requires source topological splitting/connection and is NOT silently added in M5.

## 3. Pure routing core (M5-A)

Implement a pure TypeScript module in an appropriate `src/core/routing/` or current-domain location; no React, Zustand, Three.js, R3F, DOM or Clipper2 calls in shortest path.

- Inputs: immutable accepted `RoadNetwork`, origin source node ID, destination source node ID, optional ordered waypoint node IDs, set of unavailable/closed **source segment IDs**. Preserve exact IDs in outputs.
- Treat accepted road segments as **bidirectionally traversable for M5** unless existing supported source metadata explicitly requires a different policy; M6 will add direction/lane constraints. Closed segments cannot be used in either direction.
- Edge weight: physical source centerline length in world units: straight Euclidean length, cubic arc length computed using existing M4 deterministic arc-length helper or a documented bounded-precision method. Do not use endpoint chord for cubic cost; avoid incidental renderer tessellation and avoid `NaN`/Infinity.
- Deterministic Dijkstra (or equivalent) with stable node and segment ID tie-break and stable result order independent of input Map/insertion ordering. Support parallel roads if model permits, zero/degenerate lengths only under explicit safe policy. Handle routes with 0 edges when origin=destination, and repeated waypoints without cycles.
- Ordered waypoints are mandatory visits (including origin/destination as repeated entries if allowed by legacy). Concatenate leg results without repeated boundary node IDs; preserve correctly ordered segment IDs, leg boundaries and total cost. On a failed leg, give meaningful typed leg/endpoint diagnosis rather than output a partial route as complete.
- Explicit typed result contract covering `found`, `unreachable`, `unknown-origin`, `unknown-destination`, `unknown-waypoint`, invalid segment/closure identity (decide whether stale IDs are ignored or explicitly rejected, document decision), invalid network, and any legacy statuses actually supported. Avoid throwing for routine unreachable or stale user selection. Validate source node IDs and actual segment endpoint references before calculation.
- Empty network / disconnected components / all outgoing segments closed / ties / cycles / large length differences / parallel segments / snap-enabled shared IDs versus near endpoints with distinct IDs must have tests.
- Independent shortest-path cost reference for small test graphs; no dependence on polygon union, compiled `junctionCount` or appearance.
- Preserve stable source route IDs across profile upgrades, unrelated geometry rebuilding, and undo/redo restoring the same source identity. Route length should update if a rebuilt or upgraded source geometry legitimately changes its path length, but width-only Upgrade should not alter length.

## 4. Unavailable segments and editor state (M5-B)

Add explicit **source segment availability/closure state** to the current editor state, separate from road geometry. Closure means **not routable**, NOT a physical delete or disappearance of asphalt.

- A user can mark an accepted segment closed and reopen it; closed asphalt remains rendered; editor Build/Upgrade/Delete and Clipper compilation remain unchanged. Display a restrained overlay/status distinct from selected road or route highlight.
- Unavailable ID set must never refer to deleted or rejected segments. Reconcile on successful source mutations, region reset/load, delete, undo and redo; choose and document closure/history semantics clearly: whether closure toggles are history commands and how reintroduced segments restore availability. Prefer deterministic predictable history with tests; **do not silently alter the existing road Undo/Redo stack contract**. Failed geometry transactions do not mutate closures or route results.
- Query uses **current accepted** source network and current closure set. UI route/selection does not become a second source of truth. Recompute route after accepted graph or availability changes; stale origin/destination/waypoint choices must show clear typed status, not crash or draw out-of-date paths.
- Region 01 default all segments available. Source curves from M4 are routable by their actual arc lengths. Explicit crossing without shared source node remains disconnected.
- Avoid use of `sourceToCompiled` as route graph identity. Use it only if genuinely needed to render an overlay over source geometry.

## 5. Minimal visible route/closure UX (M5-C)

Make M5 demonstrable **in the running browser**, but keep the current Road editor Build / Upgrade / Edit usable and avoid a large new dashboard or traffic-control mockup.

- Provide a compact **Route** section/tool in an appropriate existing sidebar: source-node **From**, **To**, and zero or more ordered waypoint controls. Determine whether simple node-ID dropdowns or click-on-node selection best suits the actual existing scene. Prefer a discoverable working version with clear labels and selected node IDs rather than an unfinished interaction. If visually picking nodes, do not break existing Build/Upgrade/Edit gestures and clearly indicate the picking mode.
- Provide an actual **Close/Open road** affordance for selected accepted source segment, ideally near existing Edit selection; display unavailable segment IDs or visually distinct closed roads. The user must be able to reopen without reconstructing the segment. Make labels understandable ("Closed / unavailable for routing") and disallow toggles for nonexistent segments.
- On valid found result, render a clearly identifiable route polyline following each source straight/cubic centerline in the correct **traversal direction**, using existing cubic sampling/arc geometry helpers. Overlay slightly above asphalt, don't steal raycasts or block pointer input. Do not draw a straight chord over a curve; don't mistake the visual overlay for a directed lane.
- On unreachable/invalid endpoints or legs, show a concise typed explanation in the panel, not misleading old geometry. Display total route length (world units with explicit unit convention), route segment count and optionally ordered source IDs for verification.
- Closed road stays physical and is visually identifiable without masking markings completely; route reroutes if alternate source path exists. Node selections reflect current network identity.
- Keep existing debug snapshot working; expose useful DEV-only route/closure snapshot or hook for browser verification if consistent with project test bridge. No extra debug UI for general users.

## 6. Regression scenarios and milestone checkpoints

Implement in three stages to limit scope, with targeted tests after each:

**M5-A — pure router.** Tests:
1. Three-node chain, direct vs detour, equidistant tie by stable IDs, cycles, disconnected components.
2. Curved vs straight competing paths with equal chord but different arc length, verify curved cost.
3. Ordered 2+ waypoints, leg failure, duplicated waypoint/origin/destination.
4. Closure blocks one route, alternate detour wins, reopen restores original. Unknown IDs typed appropriately.
5. Source crossing without shared node cannot be navigated; shared `nodeId` endpoint snap can be navigated.
6. Output stable under segment/node key insertion permutations.

**M5-B — editor transactions/closure state.** Tests:
1. Availability toggle does not change accepted asphalt area, triangle count, source geometry, markings, compiler calls or other accepted fields.
2. Close/open reroutes immediately; deleted and undone/reintroduced IDs follow documented availability history policy; Region 01 reset clears/normalizes unavailable set.
3. Invalid or rejected construction does not change closures or route; upgrade doesn't accidentally clear closure; edits to route endpoint state produce typed status.

**M5-C — route display and UI.** Tests:
1. UI selects source node endpoints and ordered waypoints; found/unreachable/invalid status displayed.
2. Route overlay follows a cubic path, has stable direction through reverse-traversed segments and is pointer-transparent.
3. Close/reopen from selected segment updates route and visualization without altering underlying roads.
4. Editor hotkeys, magnetic snapping toggle, RMB cancel (M4.2), selection, undo/redo, region loading, road materials and clipped lane markings remain unchanged.

Run existing M2.1/M2.2 exact-coverage/positive-area-lost regressions, M3.1 marking clipping, M3.3 input/keyboard, M4/M4.1 cubics (including exact 12/9 candidate), and M4.2 contextmenu regression. Do not weaken `SNAP_GRID=1e-5`, independent `REQUIRED/PRODUCED/PARTITIONED` coverage, Clipper2 triangulation guard or typed fail-closed semantics.

## 7. Manual browser acceptance — leave unchecked until user tests

On `http://127.0.0.1:5180/`:

- [ ] Region 01 initial roads appear normally; new Route UI shows sensible node selections.
- [ ] Choose two nodes on a connected chain, route displayed **along asphalt**, length/segment count plausible.
- [ ] Choose two disconnected source-node components, typed "No route" and no old highlight.
- [ ] Build two roads joining with magnetic snapping ON, route crosses their genuinely shared source node; near-touching roads with snapping OFF remain disconnected.
- [ ] Create a curved road between source nodes and route follows bend, not straight chord; reverse direction also correct.
- [ ] Add a waypoint, route must visit it in order; unreachable waypoint leg returns meaningful error.
- [ ] Close one route segment. Asphalt stays visible and the route disappears or finds an available detour. Reopen restores route.
- [ ] Upgrade closed segment / delete / Undo / Redo and verify closure identity/state according to documented contract, without stale route or lost graph.
- [ ] Build/Curve with magnetic snapping, RMB cancel with no console exceptions, WASD and MMB camera, Undo/Redo and markings still function.

Do not mark the milestone as fully browser-accepted until checked by user. The remaining uneven curved dashed markings are a **separate planned visual polishing task** and must not be smuggled into M5.

## 8. Verification and safety

- Work only in `D:\projects\traffitect-clipper2` on `experiment/clipper2`. Old `D:\projects\traffitect` is READ ONLY: inspect its routing source and tests without changing anything.
- Current worktree contains **uncommitted M4/M4.1/M4.2 source**. Preserve tracked and untracked local changes. `git fetch origin` then read task using `git show origin/experiment/clipper2:docs/tasks/clipper2-m5-source-routing-closures.md`. Never pull, merge, reset, clean, stash, switch branches, commit or push without explicit authorization.
- Read `AGENTS.md`. Update **local** roadmap and parity audit, noting precise legacy parity and new limits; add a concise M5 contract/parity note if appropriate. Do not overwrite M4/M4.1/M4.2 manual results or mark unrelated acceptance items complete.
- Run targeted/full Vitest, `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier checks and `git diff --check`; report actual counts/warnings and any failing cases. No Playwright/full browser E2E.
- Finish with a **full detailed Russian report**: findings from legacy, core contract, closure/history policy, UI controls, tests and actual outputs, routing-vs-junction limitations, files changed, known gaps, user manual checks pending, and git state. Copy the **exact full report** into Windows clipboard with PowerShell `Set-Clipboard`; verify `Get-Clipboard -Raw` matches byte-for-byte/character-for-character including Cyrillic and newlines. Explicitly confirm comparison or explain failure.

**Definition of done:** deterministic routing against accepted source nodes/segments including cubics, waypoints, unavailable segments and typed errors, with browser-visible route and closure controls, atomic geometry untouched, regression suite green, and manual browser acceptance explicitly awaiting user.
