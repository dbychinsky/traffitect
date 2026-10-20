# Traffitect — M5.2a: Smart Snapping & Road Connectivity

## Context

M4–M4.2 establish road construction, native Canvas pointer ownership and RMB cancellation. M5 provides a deterministic pure source-graph router (stable IDs, Dijkstra, cubic arc length, closures). M5.1 implements progressive map-click route construction; M5.1.1 confirms that geometric crossings without shared source nodes are intentionally disconnected and fixes Close/Open toggle. Last reported verification: 202 Vitest tests passed; typecheck, lint, build and browser acceptance passed.

**Problem:** magnetic snapping can make a road appear connected without creating navigable topology. We need explicit endpoint-to-interior joining rather than automatic connections at every visual crossing.

## Goal / acceptance

When the player snaps a new road endpoint to the interior of an existing straight or cubic road, show an honest connection preview; on commit, atomically create a shared graph node and split the target road. Routing must traverse the junction, closures and Undo/Redo must remain correct. Mere geometric crossings without an accepted snap remain disconnected. Agent must validate with real Playwright Canvas pointer interactions.

## Implementation plan first

Review `src/state/roadEditorStore.ts`, `src/routing/roadRouter.ts`, `src/scene/CityScene.tsx`, RoadToolPanel, geometry/snapping helpers, M4 pointer/RMB contracts, `docs/experiments/clipper2-m5-routing-contract.md`, roadmap, parity audit and tests. Identify data model invariants and publish a concise plan before code changes. Avoid broad refactoring.

## Snapping behavior

- **Endpoint → endpoint:** reuse existing source node and exact coordinates; no duplicate node.
- **Endpoint → road interior:** nearest valid centerline point within tolerance; straight uses segment projection, cubic uses curve-aware nearest point (not endpoint chord). Prefer existing endpoints within endpoint tolerance, reject degenerate near-endpoint splits.
- **Unsnapped crossing:** do not connect graph by proximity or visual intersection alone. A crossing is connected only when an explicit valid snap/join is confirmed.
- Stable deterministic target choice when several candidates are equivalent. Define tolerance/priority rules, including interaction with zoom and pointer hit-testing.
- Preview must distinguish endpoint snap, interior junction snap, invalid snap and free drawing. Show actual target and proposed junction. No misleading green confirmation of disconnected topology.
- Offer modest optional angle assistance for 90° and straight continuation (180°), with a small documented tolerance. Do not force all roads to orthogonal angles, and never shift a confirmed target off the graph to improve appearance. Use cubic endpoint tangents where relevant.

Curve construction uses the same endpoint and interior target priority as
straight construction. The Curve control-point click remains a free source
point, while optional angular assistance corrects its actual start tangent
without creating topology. The final Curve endpoint re-enters the shared
snapping path. A confirmed endpoint or interior target is passed unchanged to
the atomic transaction.

## Atomic topology and geometry mutation

For a confirmed endpoint-to-interior operation, atomically create junction **J**, replace A—B with A—J and J—B, and attach C—J. Preserve valid centerline shape and accurate length. Straight segments split by projection. Cubic Bézier segments split by de Casteljau; child curves together must reproduce the original curve within numerical tolerance. Disallow zero-length segments and duplicate junction nodes.

Define and document a deterministic stable-ID policy, including how the original segment ID and external references are handled after split. Keep road type, width and properties. A closed original segment must not accidentally become passable after split (prefer both children inherit closed state); verify Close/Open and Upgrade. Maintain consistency of source graph, geometry, routing, closures and overlays; no externally observable half-committed state. Invalid operations leave the graph untouched.

One road-construction confirmation should produce one Undo history step, restoring original topology, closure state and geometry; Redo re-creates the junction. Support repeat splits and undo/redo sequences. No mutations from hover/preview/cancellation. When topology changes, recompute or invalidate active routes and overlays according to the existing contract; never retain stale route visuals.

## Test-first requirements

Write targeted failing regression tests for the pre-fix limitation, observe RED, then implement fix and show GREEN. Cover:

1. Endpoint→endpoint and endpoint→interior, straight and cubic, including straight→cubic and cubic→straight.
2. T-junction, multiple branches, repeated splitting, near-endpoint snaps, invalid short segments and tie-breaking.
3. Curve preservation, curve-aware closest point and arc-length tolerance; no ID collisions or disconnected duplicate nodes.
4. Unsnapped crossing remains disconnected; new connected junction routes successfully.
5. Closure inheritance, Close/Open, Upgrade, routing after mutations, Undo/Redo atomicity.
6. RMB stationary cancellation vs drag, pointercancel, blur, tool switch, and Build/Route compatibility.

Do not alter the pure Dijkstra algorithm without clear evidence it is necessary.

## Mandatory Playwright acceptance (real Chromium)

Use dev server and real Canvas pointer events. If screen/world projections hinder tests, add test-only deterministic coordinate/camera helpers without replacing the user event path or injecting graph mutations. Save before/after screenshots and assertions on source graph **and** on-screen state.

- **A:** Construct straight A—B, snap a new road onto its interior, verify junction and routes from branch to both ends.
- **B:** Connect a straight to the interior of a cubic, verify geometry preserved and route through junction.
- **C:** Create visual crossing without confirmed snap; verify disconnected.
- **D:** Close/Open split road segments, verify route unavailable/rerouted/restored as appropriate.
- **E:** Create junction, Undo, Redo; check original and restored graph and routing.
- **F:** Attempt a join then cancel by RMB/pointercancel/blur; verify no partial graph mutation.

Also check progressive routing, ground-click finish, clear route, Build, preview behavior and zero browser application errors. Report each scenario PASS/FAIL. Do not call UI-only smoke tests full acceptance.

## Verification and documentation

Run full Vitest, typecheck, lint, production build, targeted Prettier and `git diff --check`, plus Playwright. Separately report known repository-wide format warnings, build chunk-size warning, or unrelated warnings rather than expanding scope.

Update `docs/experiments/clipper2-road-editor-roadmap.md`, `docs/experiments/clipper2-m5-routing-contract.md`, parity audit and a snapping/topology contract if useful. Document target priority, tolerance, split and ID policy, closure inheritance, history boundary, angle snap, and limitations.

## Exclusions / restrictions

M5.2a addresses source topology and minimal centerline rendering only. Do not implement full intersection meshes, seamless asphalt borders, road marking redesign (M5.2b), vehicles, traffic lights, traffic simulation, or M6–M9. Do not touch legacy worktree. Do not commit, push or merge without permission.

## Required final report

Give root cause, implementation and touched files, topology/ID/closure policies, RED→GREEN evidence, automated checks, Playwright scenario PASS/FAIL with artifact paths/screenshots, limitations and remaining work for M5.2b. Provide brief manual verification steps, but do not substitute them for independent browser testing.
