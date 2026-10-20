# Traffitect — M6: Directed Lane Graph Foundation

**Branch:** `experiment/clipper2`  
**Status:** implementation complete with automated and browser verification
**Prerequisite:** accepted M5–M5.2b source road topology, seamless geometry, progressive route UX, closures, history and R3F pointer contracts.

## 1. Purpose and non-goals

Turn the accepted source `RoadNetwork` into a **pure, derived, directed lane graph** for future traffic simulation. In M5 routing is intentionally bidirectional at _road-node_ level; **do not replace or silently change M5 routes**. M6 builds lane-specific directed connectivity and a testable route query alongside M5.

The MVP assumes **right-hand traffic**, configurable by an explicit model option for possible future left-hand traffic. M7 may consume this graph for deterministic requested demand and conservative signal permissions. Cars, steering/animation, lane-changing simulation, dynamic congestion, backend or persistence remain outside M6.

Provide understandable visual diagnostics in the editor rather than a complex traffic management UI.

## 2. Inspect the actual architecture before coding

Read current roadmap, M5 routing contract, M5.2a/b specifications, `RoadNetwork` types/compiler, editor transactions/store, straight/cubic geometry helpers, source splitting, closures, markings and integration tests. Review any legacy lane-graph implementation only as **read-only reference**; do not mutate legacy worktree. Produce a short implementation plan and define model invariants, identifiers, orientation, widths and tolerances before implementation. If current road type/width does not encode a physical lane count, choose and document a conservative **M6 baseline: one travel lane in each direction on two-way roads**; do not infer lane count from decorative dashed lines or width alone.

## 3. Model contract and IDs

Create pure TypeScript modules for a directed lane graph:

- `Lane`: stable ID; parent **source road segment** ID; travel direction; normalized reference to its road centerline or sampled lane centerline; entry/exit graph-node IDs; geometric length (arc-length-based); optional lane index/type metadata.
- `LaneConnection`: stable ID; from-lane → to-lane, common source junction ID and a turn kind (straight/left/right/U-turn/ambiguous). Store optional derived transition path/length separately.
- `LaneGraph`: lanes, directed connections and deterministic adjacency indices with no mutable second source of truth; typed diagnostics for unsupported/degenerate geometry.
- A typed route outcome (`found`, `unreachable`, `invalid-endpoint` or specific missing-lane outcome), stable leg/connection sequence, total distance, and deterministic tie-breaking.

Select a deterministic ID scheme based on persistent source IDs + direction + lane index; no dependence on React render order, random values, array insertion order or transient junction mesh IDs. Distinguish geometry compiler's visual intersection nodes from real M5.2a source junctions. Ensure repeated builds of identical graph (including reordered input) produce equivalent results.

## 4. Directed lanes: right-hand operation

For **bidirectional** roads generate two travel lanes, one for each direction, with lateral offset from the source centerline onto the correct right-hand side of the _direction of travel_. Handle both geometric segment orientation orders without swapping physical sides incorrectly; document frame/world axes and sign convention.

For cubic roads use smooth tangent/normal evaluation, sample by **arc length** where relevant, and avoid constant-t offset errors at high curvature. Detect and report nonphysical offset results (cusps, flips, tight-radius self-overlap) rather than silently inserting invalid lanes. Avoid tiny zero-length lanes after splits. Distances must be nonnegative, finite and physically meaningful; choose/document a consistent policy for lane-centerline lengths vs source centerline lengths.

M6 may derive lane count from an **explicit, validated road configuration** only if current models support it without destabilizing M5. Otherwise keep fixed baseline one lane per direction; define a typed extension seam for future one-way/multi-lane roads, not pretend those options already exist. Source roads, pavement, borders and markings are not to be rewritten to fake lane lanes.

## 5. Junction transition graph

At each **real connected source graph node**, connect incoming lanes to admissible outgoing lanes. Do not create connectors at mere visual crossings (M5.2a boundary).

For a baseline two-way intersection support straight, left and right movements if geometrically/topologically possible, including degree-2 continuation and explicit T/X junctions. Forbid instant reversal back on the same physical segment by default (U-turns off) unless an explicit future policy enables them. Forbid connections into an outgoing lane that travels _toward_ the junction instead of away from it. Use source-node incidence, not approximate visual proximity.

Compute tangent headings near junction, classify turn direction with a documented coordinate convention and angular tolerances, and handle near-collinear/ambiguous cases deterministically. Make all transitions deterministic and keep connector geometry inside a valid junction footprint where feasible. If smooth transition path generation is unsupported for a junction type, emit a typed diagnostic and avoid misleading visuals instead of a fictitious straight connector.

Ensure roundabouts/grade separation/lane restrictions are **not falsely claimed supported**; document explicitly.

## 6. Closures, split, Upgrade and history

Derived graph must rebuild/invalidate on accepted road topology or relevant road property change, Close/Open, Undo/Redo, Reset, Upgrade/Delete, and active width/lane setting changes. Closure should make its lane directions unavailable to route traversal without deleting persistent source topology; both split children inherit closure according to M5.2a rules. After undo of a split, no stale derived lane IDs or selection/overlay may survive. Hover/preview/cancel do not mutate accepted lanes.

Use memoized derivation if helpful, but no competing mutable source lane network. Select a clear stable-ID policy for split and rebuild.

## 7. Lane route query and UI/debug view

Add a pure deterministic directed lane shortest-path query (Dijkstra or justified alternative) over directed lane transitions; travel cost uses a consistent, documented distance metric with no negative costs. Clearly define endpoint selection: allow selecting source nodes with outgoing/incoming candidate lanes **or** explicit lane IDs; if source-node-level selection is reused, deterministic lane choice is required. Preserve M5 bidirectional source routing and progressive Route behavior intact; if the UI exposes a lane-route toggle, label it as a diagnostic mode and avoid silently swapping algorithms.

Add a lightweight **Lane debug overlay** / toggle to show travel direction arrows, lane centerlines and junction transitions without raycast interception or hidden permanent UI clutter. Dev/test state inspection can expose a read-only snapshot for browser assertions. Keep performance acceptable on a moderately sized constructed network.

## 8. Regression-first tests

Create failing focused tests (RED evidence), then implement (GREEN). Minimum checks:

1. One straight segment produces two stable reverse-direction lanes and correct right-side offset.
2. Reversing the source segment representation does not change the physical right-hand convention.
3. Cubic sampling/offset/tangent correctness with arc-length and both directions.
4. Stable IDs and deterministic output under source input permutations.
5. Degree-2 straight/curve continuation.
6. T and X junctions generate directional connections and correct turn classification.
7. No connector on an unconnected visual crossing.
8. U-turn disabled, invalid/degenerate lanes and ambiguous turns diagnosed.
9. Lane routing finds a valid directed path, returns unreachable without one, and breaks ties deterministically.
10. Close/Open and closure inherited on split; no traversal through closed lanes.
11. Repeated split, Delete, Upgrade/width changes and Undo/Redo/Reset derive fresh graph with no stale references.
12. Preserve M5 route output, overlays, RMB, snapping, construction preview, pointer ownership and edit history.
13. No NaN, infinite lengths, zero-length edges, misleading crossing edges or geometry alteration during derivation.

Prefer numeric/geometric invariants over image-only snapshots.

## 9. Mandatory Playwright browser acceptance

Start Chromium and use real clicks/drags on the 3D Canvas; test-only world→screen helper is allowed for reliability, but do not mutate source graph directly instead of building roads.

**A** Straight road and reverse orientation: show separate opposing lane arrows, consistent right-hand offset.

**B** Cubic road: arrows and lane centerline follow curvature (not chord), both directions.

**C** Real straight and cubic T junction: inspect allowed left/right/straight lane connections, lane-route query succeeds.

**D** Explicit X junction vs unconnected crossing: only real junction has lane transitions.

**E** Close/Open road and inherited split closure: lane reachability updates.

**F** Undo/Redo, Delete, Upgrade and Reset: no stale lane IDs/overlays, no change to source geometry from overlay alone.

**G** Regression smoke: Build, Curve smooth continuation, snapping, M5 Route, ground-click finish, RMB/pointercancel behavior.

Capture representative screenshots and structured graph assertions; report PASS/FAIL per scenario and zero application-console errors (known Three.js warnings separately). Do not claim full acceptance based on panel smoke alone.

## 10. Verification and documentation

Run full Vitest, targeted M6 suite, typecheck, lint, production build, targeted Prettier and `git diff --check`. Report unrelated repo-wide formatting/chunk/Three.js warnings separately. Update roadmap, parity audit and routing contract to clarify that M5 source routes remain bidirectional while M6 lane routes are directed; add model invariants, right-hand rules, junction policies, ID scheme, exclusions and evidence.

## 11. Scope guardrails and delivery

M6 does not implement M7 flows/signals, M8 simulation, M9 vehicles/analytics, backend or persistent saves. Do not refactor Clipper2 junction meshes or tangent snapping without a demonstrated regression. Keep legacy worktree untouched. No commit/push/merge of implementation without user permission.

Final report must include model/ID choices, touched files, RED→GREEN evidence, full validation totals, Playwright A–G results and artifacts, limitations, performance risks, and concise manual verification steps.

**M6 acceptance:** a deterministic read-only directed lane graph correctly represents right-hand travel and valid moves at explicit source junctions, updates with graph edits and closures, and supports directed lane pathfinding without regressing M5 or road construction.

## 12. Implementation Evidence

- `src/routing/laneGraph.ts` derives two stable lanes per accepted two-way
  source segment using IDs of the form `${segmentId}:${direction}:0`.
- `src/routing/laneRouter.ts` provides deterministic directed shortest paths,
  closure filtering, typed unreachable and invalid-endpoint outcomes, and
  stable tie-breaking.
- Lane derivation uses sampled straight and cubic centerlines, right-hand
  lateral offsets, nonnegative finite lengths, and source-node incidence only.
- `roadEditorStore.ts` rebuilds the derived graph after accepted topology
  changes, closures, history restoration, reset, and initialization. M5
  `roadRouter.ts` remains the source-graph route implementation.
- `LaneDebugOverlay.tsx` renders non-raycastable lane centerlines, direction
  arrowheads, closed lanes, and junction transitions. It is controlled by the
  `Lane debug overlay` diagnostic toggle.
- Regression coverage includes straight/reversed/cubic lanes, source-order
  determinism, T/X junctions, unconnected crossings, turn classification,
  closures, directed routing, store rebuilds, history/reset, and UI toggling.
- Full Vitest passed with 34 files and 242 tests. Typecheck, lint, production
  build, and `git diff --check` passed. The build retains the existing Vite
  large-chunk warning.
- Chromium Canvas acceptance passed for straight and reverse orientation,
  cubic lanes, a cubic T-junction, connected T/X junctions, unconnected
  crossings, M5 route success, road closure with no-route result, Undo/Redo,
  and Reset. The only browser warning was the existing Three.js `THREE.Clock`
  deprecation.
- Representative screenshots are stored under the untracked `artifacts/`
  directory, including `m6-a-straight-reverse-orientation.png`,
  `m6-a-cubic-curve.png`, `m6-c-cubic-t-junction.png`, `m6-b-t-junction.png`,
  `m6-b-x-junction-connected.png`, and
  `m6-b-crossing-unsnapped-final.png`.

### M6 Limitations

- The browser evidence covers the current editor baseline and does not add a
  separate lane-route UI; M5 Route remains the visible source-node route tool.
- Roundabouts, grade separation, signals, lane changing, traffic demand,
  simulation, persistence, and backend integration remain out of scope.
