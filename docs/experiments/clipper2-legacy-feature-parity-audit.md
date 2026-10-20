# Clipper2 Legacy Feature Parity Audit

## Scope

This document compares the read-only legacy worktree at
`D:\projects\traffitect` with the current Clipper2 worktree at
`D:\projects\traffitect-clipper2`.

The audit records existing product and architecture behavior together with the
accepted staged migration work. It does not alter the legacy worktree or
introduce traffic, routing, persistence, or the legacy Boolean stack.

The current baseline includes the completed local Phase 1 through Phase 4.2
implementation, the M3 profile/presentation layer, and the supported M4 planar
cubic geometry implementation.
Phase 4.2 has automated verification recorded in the roadmap, but its final
manual browser acceptance is still pending.

## Status Legend

- Present: the current worktree provides the capability with the same relevant
  user or domain behavior.
- Partial: a current capability exists, but its scope or contract is narrower.
- Missing: no current implementation provides the capability.
- Deferred: intentionally excluded from the current Clipper2 milestone.
- Not parity scope: not an implemented legacy capability or not required for
  the migration baseline.

## Feature Parity

| Capability                     | Legacy implementation                                                                                                                  | Current implementation                                                                                                                                                                                  | Status           | Migration note                                                                                             |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Authored region                | `core/region/regionDefinition.ts` defines bounds, camera framing, initial network, road metadata, and scenery.                         | `src/region/regionDefinition.ts` defines the source-grounded Region 01 bounds, camera frame, network, and scenery.                                                                                      | Present          | Region loading remains routed through the current store and compiler.                                      |
| Initial road layout            | `REGION_01` builds a deterministic six-road junction fixture.                                                                          | `initializeRegion` adapts and compiles the six-road fixture before publishing it to the editor store.                                                                                                   | Present          | The authored graph remains source data, not a renderer fixture.                                            |
| Scenery                        | `RegionSceneryLayer` renders deterministic low-poly houses and trees.                                                                  | `src/scene/RegionSceneryLayer.tsx` renders the authored placements with current scene primitives.                                                                                                       | Present          | Scenery is non-raycastable and independent of road geometry input.                                         |
| Road source graph              | Nodes and segments are connected by stable IDs. Segments can carry profile identity, legacy type, and geometry metadata.               | Nodes, backward-compatible straight segments, planar cubic controls, width-only profiles, and the M1 adapter are defined in `src/geometry/`.                                                            | Present          | Invalid/elevated controls remain typed rejection cases; lane and traffic metadata remain separate.         |
| Straight road construction     | Atomic insertion with endpoint and interior snapping, intersection splitting, and validation.                                          | Atomic candidate construction through `roadEditorTransaction.ts` and the Clipper2 compiler.                                                                                                             | Present          | Preserve current transaction and compiler boundaries.                                                      |
| Curved road construction       | Cubic Bezier authoring, validation, arc-length lookup, projection, splitting, and curve editing.                                       | Supported planar cubic source segments, three-click Build authoring, curve endpoint/interior snapping, tangent assistance, selection, profile upgrade, delete, and history.                             | Partial          | Analytic continuous-offset proof, control dragging, and traffic consumers remain deferred.                 |
| Road profiles                  | `local`, `wide`, and `highway` profiles include lane counts, lane width, pavement width, and material role.                            | Current editor exposes `local` and `wide`; `roadProfileSemantics.ts` resolves current and namespaced legacy metadata separately from width.                                                             | Present          | Highway remains preserved in Region 01 but is not a current selectable profile.                            |
| Legacy type compatibility      | `RoadType` values are resolved to stable profile IDs when reading older data.                                                          | `legacyRoadNetworkAdapter.ts` preserves explicit IDs and applies the source fallback rules for straight records.                                                                                        | Partial          | M1 rejects unknown and conflicting references.                                                             |
| Endpoint and interior snapping | Road nodes and nearest road projections are used for intentional snapping.                                                             | Nodes and straight/cubic centerlines are projected in the editor transaction and selection path. Explicit interior joins use deterministic candidates and reject near-endpoint targets.                 | Present          | Curve projection uses bounded adaptive samples and refinement.                                             |
| Topology splitting             | Crossed physical segments are atomically split and replacement IDs are reported.                                                       | Endpoint, crossing, and T-junction topology is compiled with deterministic split pieces.                                                                                                                | Present          | Current compiled topology is not yet a lane topology.                                                      |
| Road selection                 | Select mode identifies source segments and keeps source identity separate from derived pieces.                                         | Source centerline selection and deterministic nearest-hit selection work on straight and cubic centerlines.                                                                                             | Present          | Derived pieces and triangles remain outside source picking.                                                |
| Road deletion                  | Editor removes a segment and preserves shared nodes and valid topology.                                                                | Candidate deletion removes orphan nodes and recompiles atomically.                                                                                                                                      | Present          | Retain current source-network mutation semantics.                                                          |
| Profile editing                | Selected source roads can switch among all legacy profiles.                                                                            | Selected roads can switch among the bounded current profile catalog.                                                                                                                                    | Partial          | `highway` and lane/material fields are still absent.                                                       |
| Undo and redo                  | Legacy editor has no equivalent current parity requirement in the inspected feature set.                                               | Bounded immutable-by-value history supports construction, deletion, and profile edits.                                                                                                                  | Present          | Treat this as current infrastructure and keep domain history independent of rendering.                     |
| Road pavement                  | Legacy scene renders network roads through the road network layer.                                                                     | One authoritative compiled union mesh renders accepted pavement.                                                                                                                                        | Partial          | The current single-surface approach is authoritative and should not be replaced by legacy per-road meshes. |
| Lane markings                  | Legacy road rendering includes lane markings and related road visual layers.                                                           | `roadMarkingGeometry.ts` derives straight and cubic arc-following edge lines, center dividers, and separators clipped against accepted corridors.                                                       | Partial          | Markings remain visual presentation, not a lane graph; curved tessellation is bounded.                     |
| Road materials                 | Legacy profiles distinguish road and highway material roles.                                                                           | Typed semantics preserve roles; one canonical asphalt surface remains, with highway-colored derived markings.                                                                                           | Partial          | Exact per-face asphalt material attribution is deferred until source-to-face provenance exists.            |
| Junction visuals               | Legacy scene has junction-aware road rendering.                                                                                        | Accepted source corridor footprints drive marking suppression while the canonical union remains the junction surface.                                                                                   | Partial          | No second junction asphalt mesh or legacy Boolean surface was restored.                                    |
| Road preview                   | Legacy editor previews straight and curved construction states.                                                                        | Current editor previews straight and cubic finite-width construction states without publishing source geometry.                                                                                         | Present          | Preview is derived and non-authoritative; accepted pavement still comes from the compiler.                 |
| Camera and input               | Region-specific camera framing, input coordination, and separate interaction layers exist.                                             | Region framing, ground input, click filtering, middle-button orbit, wheel zoom, and Escape cancellation exist.                                                                                          | Present          | Legacy traffic and lane interaction modes remain deferred.                                                 |
| Route search                   | Deterministic shortest paths, waypoints, unavailable segments, and typed failures exist in `core/routing/roadRouter.ts`.               | `src/routing/roadRouter.ts` routes the accepted source graph with cubic arc-length costs, stable tie breaks, waypoints, closures, typed outcomes, M5.1 map-first selection, and M5.2a source junctions. | Present          | M5.2a interior connectivity is explicit; no visual crossing is implicitly routable.                        |
| Traffic flow demand            | Up to four origin-destination flows support waypoints, enablement, and spawn intervals.                                                | `src/traffic/trafficFlows.ts` assigns deterministic requested demand in vehicles per hour over M6 lane routes.                                                                                          | Partial          | Manual/sample OD demand exists; vehicles, queues, service, and simulation remain deferred.                 |
| Lane network                   | Directed lanes are derived from profile lane counts for straight and cubic roads.                                                      | `src/routing/laneGraph.ts` and `laneRouter.ts` derive directed lanes from accepted source topology without changing M5 source routing.                                                                  | Partial          | Fixed one-lane-per-direction baseline; lane counts, lane changing, and simulation remain deferred.         |
| Route trajectory               | Legacy creates lane-aware route trajectories and speed profiles.                                                                       | No route trajectory or speed profile exists.                                                                                                                                                            | Missing          | Depends on lane graph and curve geometry policy.                                                           |
| Intersection control           | Reservation and conflict-space controller handles connected-junction movements.                                                        | `src/traffic/junctionSignals.ts` provides deterministic fixed-time movement permissions with conservative exclusive conflict validation.                                                                | Partial          | No queue, throughput, adaptive signal, or traffic-physics simulation exists.                               |
| Traffic simulation             | Fixed-step simulation supports spawning, car following, curvature limits, intersection control, closures, and deterministic snapshots. | No simulation exists.                                                                                                                                                                                   | Missing          | Must remain pure and independent of React and Three.js.                                                    |
| Vehicle rendering              | Legacy renders simulated vehicles and exposes vehicle diagnostics.                                                                     | No vehicle layer exists.                                                                                                                                                                                | Missing          | Add only after simulation snapshots and render frequency are defined.                                      |
| Traffic controls               | Legacy UI provides start, pause, reset, speed, target count, route editing, and flow controls.                                         | Current UI provides road tools, source-junction traffic inspection, requested flow overlay, signal inspection time, and Undo/Redo.                                                                      | Partial          | Simulation controls, vehicle controls, analytics, and persistence remain deferred.                         |
| Traffic analytics              | Legacy UI displays active cars, speeds, completed trips, travel time, waiting time, flow breakdown, and congestion toggle.             | No traffic analytics exist.                                                                                                                                                                             | Missing          | Depends on simulation aggregate snapshots.                                                                 |
| Closures                       | Legacy routing and simulation can exclude unavailable segment IDs.                                                                     | The editor stores reconciled unavailable source segment IDs separately from geometry and recomputes routes after toggles and accepted edits. Route tool Close roads provides map picking.               | Present          | Closure toggles are not road history commands; deleted IDs are pruned and reintroduced IDs reopen.         |
| Diagnostics bridge             | Legacy has browser diagnostics for projected positions and traffic state.                                                              | Current dev bridge exposes read-only road editor, history, route, and closure snapshots.                                                                                                                | Present          | Traffic diagnostics remain deferred.                                                                       |
| Persistence                    | No implemented save/cloud persistence capability is part of the inspected legacy parity baseline.                                      | No persistence exists.                                                                                                                                                                                  | Not parity scope | Remains outside this migration.                                                                            |
| Legacy B1-B5 Boolean stack     | Historical Boolean helpers and browser candidates exist in the legacy history and evidence.                                            | Current compiler uses the isolated `clipper2Adapter.ts`.                                                                                                                                                | Deferred         | M1 does not port, wrap, or restore the legacy stack.                                                       |

## Current Architectural Boundaries

The current application data flow is:

```text
React input
  -> Zustand road editor store
  -> road editor transaction
  -> RoadNetwork source graph
  -> compileRoadGeometry
  -> CompiledRoadGeometry
  -> compiled pavement scene mesh
```

The current authoritative source contract is in
`src/geometry/roadGeometryTypes.ts`.
The current authoritative geometry boundary is
`src/geometry/roadGeometryCompiler.ts`.
The current compiler accepts straight centerline segments with positive-width
profiles, derives topology events and split pieces, validates coverage, and
emits triangulated pavement.

The legacy domain flow is:

```text
RegionDefinition
  -> RoadNetwork and RoadProfiles
  -> road geometry and topology
  -> RoadRouter
  -> LaneNetwork and route trajectories
  -> TrafficFlow
  -> fixed-step TrafficSimulation
  -> presentation stores and scene layers
```

Important legacy module groups are:

- `src/core/region/regionDefinition.ts` owns the authored test ground.
- `src/core/road-network/roadNetwork.ts` owns the mutable physical graph,
  straight and cubic segment geometry, snapping, and topology transactions.
- `src/core/road-network/roadProfiles.ts` owns width, lane, and material
  semantics.
- `src/core/routing/roadRouter.ts` owns graph routes and unavailable segments.
- `src/core/traffic/laneNetwork.ts` derives directed lane paths from physical
  segments and profiles.
- `src/core/traffic/trafficFlow.ts` owns origin-destination demand and route
  status.
- `src/core/traffic/intersectionControl.ts` owns movement conflicts and
  reservations.
- `src/core/traffic/trafficSimulation.ts` owns fixed-step vehicle state,
  spawning, car following, intersection interaction, and analytics.
- `src/presentation/state/roadEditorStore.ts` and the traffic stores connect
  domain state to the legacy UI.
- `src/presentation/scene/RoadEditorScene.tsx` composes input, roads, preview,
  scenery-adjacent scene behavior, and traffic rendering.

The legacy dependency direction is compatible with a staged migration only if
the domain modules remain independent of React and Three.js.
The current compiler must remain a pure geometry service rather than becoming a
traffic or UI service.

## Contract Gaps

### Source graph identity

Both versions use stable node and segment IDs.
The current model now has backward-compatible planar cubic metadata and the M1
adapter preserves valid controls without straightening them.
Invalid, elevated, self-intersecting, overlapping, and unsafe curve cases still
require explicit typed rejection.
It must not silently approximate a cubic road as a straight segment.

### Profile semantics

The current compiler needs only a positive width.
The legacy traffic system needs directional lane count, total lane count, lane
width, and material role.
These values should be added to a profile/domain model without coupling the
compiler to lane creation or scene materials.

### Compiled topology versus traffic topology

Current compiled pieces describe intervals of a source segment and compiled
junctions describe endpoint, crossing, and T-junction identity.
Legacy routing uses source node and segment IDs.
Legacy traffic requires directed lane IDs and movement transitions.
The current `sourceToCompiled` mapping is useful evidence, but it is not yet a
lane graph contract.

### Curves

Legacy curves are first-class physical road geometry.
They affect intersection projection, splitting, length, lane offsets, route
trajectory, curvature speed limits, and rendering.
M4 introduces source-model, compiler-topology, selection, preview, and marking
support for bounded planar cubic curves.
Coverage is exact for the canonical sampled integer corridor, while analytic
continuous-offset proof and downstream traffic consumers remain gaps.

### Region ownership

Legacy region data owns the initial network and camera/scenery context.
Current `src/region/regionDefinition.ts` owns the authored data, while the
store loads it through `src/region/regionNetwork.ts` and the M1 adapter before
publishing it through the current compiler path. The scene consumes the region
definition for framing and scenery only; it does not create a second road graph.

## M3 Profile And Presentation Migration

M3 adds a typed presentation-semantic boundary without extending the pure
width-only compiler contract. `src/editor/roadProfileSemantics.ts` records the
following source-grounded values:

| Profile identity           | Width | Directional lanes | Total lanes | Lane width | Material role |
| -------------------------- | ----: | ----------------: | ----------: | ---------: | ------------- |
| Current `local`            |   `2` |               `1` |         `2` |        `1` | `road`        |
| Current `wide`             |   `4` |               `2` |         `4` |        `1` | `road`        |
| `region-01:legacy:local`   | `1.2` |               `1` |         `2` |      `0.6` | `road`        |
| `region-01:legacy:wide`    | `2.4` |               `2` |         `4` |      `0.6` | `road`        |
| `region-01:legacy:highway` | `1.2` |               `1` |         `2` |      `0.6` | `highway`     |

The current 2 m and 4 m lane policy is explicitly new-editor presentation
semantics. It is not substituted into the namespaced legacy records. Unknown
profile IDs return no presentation metadata and therefore receive no invented
markings.

`src/scene/roadMarkingGeometry.ts` derives edge markings, two-lane center
dividers, and four-lane separators from accepted source segments. It uses
compiled junction source membership and angle-aware clearance to stop markings
before endpoint, T, orthogonal, diagonal, and acute junction footprints.
The result is visual-only geometry and does not modify `RoadNetwork`, compiler
coverage, selection, or pointer picking.

The accepted physical pavement remains the one canonical Clipper2 union mesh.
Exact highway-vs-road face attribution is deferred because the current
`CompiledRoadGeometry` contract does not carry safe source-to-triangle material
provenance. Highway-colored derived markings provide a visible material-role
accent without creating per-road asphalt meshes or violating coverage checks.
This is presentation support, not a claim of exact legacy asphalt partition
parity.

## M5.2b Seamless Geometry Status

M5.2b adds optional cubic tangent assistance and a derived exterior-border
overlay while preserving the canonical Clipper2 pavement union. Smooth
continuation is editor assistance only: it does not create source graph edges,
change routing, or turn visual crossings into connected junctions. Split source
segments retain marking lineage and cumulative arc-length phase for dashed
continuity. Canvas acceptance for straight, curved, T, X, branch, upgrade,
history, and routing scenarios passed; screenshots are retained in
`artifacts/`. The existing Three.js deprecation and duplicate-instance
warnings remain non-blocking.

M3 automated coverage includes semantic mapping, unknown metadata, deterministic
endpoint reversal and record order, current and legacy profile marking layouts,
T-junction and orthogonal trimming, and 15/10/5 degree crossing clearance.
Manual browser acceptance was not performed; Playwright and full browser E2E
remain excluded by the task.

## M3.1 Junction Marking Cleanup

M3.1 confirmed that centerline junction identity is not sufficient as a visual
marking exclusion relationship. A source corridor can overlap another accepted
corridor without a centerline event, and an offset edge stripe has a different
longitudinal footprint from its centerline. The local implementation now clips
each width-bearing visual strip against its own compiled corridor and subtracts
positive intersections with every other compiled source corridor.

The correction is presentation-only. It does not modify the canonical Clipper2
union, source network, triangulation, coverage invariants or editor controls.
The exact screenshot network was not captured, so deterministic offset,
mixed-width, acute-angle, M2.1 and M2.2 fixtures provide the regression evidence.
The M3.1 browser checklist remains unchecked pending manual user acceptance.

## Excluded Boolean Migration

The legacy B1-B5 Boolean stack is explicitly excluded from parity migration.

The current Clipper2 experiment has already established these rules:

- `clipper2Adapter.ts` is the only Boolean backend boundary.
- `roadGeometryCompiler.ts` is the authoritative compiler.
- No fallback to legacy Boolean behavior is allowed.
- Historical legacy candidates remain regression evidence only.
- Exact area, coverage, partition, triangulation, and typed rejection checks
  remain current-model responsibilities.

Future feature migration must consume `CompiledRoadGeometry` and its typed
diagnostics.
It must not recreate per-road Boolean meshes or copy legacy Boolean helpers
into a compatibility layer.

## Recommended Migration Order

### 0. Freeze the contract boundary

Document the current source graph and compiled geometry contracts as the only
accepted inputs and outputs for the Clipper2 editor.
Define which data is source identity, which data is derived geometry, and which
data is downstream traffic metadata.

Prerequisite:

- Current Phase 4.2 browser acceptance should be completed separately from
  this audit.

Risk:

- If this boundary is not frozen, traffic and region work may depend on
  renderer implementation details or unstable compiled piece IDs.

### 1. Add a pure legacy-to-current source compatibility adapter

Status: implemented as M1.
See `src/geometry/legacyRoadNetworkAdapter.ts` and
`docs/experiments/clipper2-legacy-source-adapter-contract.md`.

Implement a small domain-only compatibility boundary for straight legacy road
records and profile identity.
It should map legacy node and segment records to the current `RoadNetwork`,
preserve stable IDs, map legacy profile/type values, and return typed rejection
for unsupported curve records.

This was the first recommended implementation task.
It remains smaller than migrating routing or traffic and exposes the real
contract gaps without changing the current editor or Boolean backend.

Prerequisites:

- Current source graph and profile contracts.
- Explicit policy for unsupported cubic geometry.

Risk:

- A permissive adapter could silently lose curves, lane metadata, or profile
  identity.

Acceptance evidence:

- Deterministic mapping of a representative legacy straight network.
- Stable IDs after repeated conversion.
- Typed rejection for elevated or invalid cubic records; valid planar cubic
  records are preserved for the M4 compiler.
- No dependency on React, Three.js, or the legacy Boolean stack.

### 2. Load the authored region as data

Status: implemented as M2. See `src/region/regionDefinition.ts`,
`src/region/regionNetwork.ts`, and `src/state/roadEditorStore.ts`.

Port the region bounds, camera framing, initial straight network, and scenery
placements through a current region definition.
Use the compatibility adapter for the initial network, then publish it through
the current store and compiler transaction path.

Prerequisites:

- Step 1 adapter.
- Current scene support for region bounds and camera framing.

Risk:

- Region fixtures can accidentally bypass atomic editing or introduce a second
  source graph.

### 3. Complete profile semantics and road presentation

Extend profiles with lane and material metadata while keeping width validation
and geometry compilation separate.
Add road material roles, lane markings, and junction presentation as derived
scene layers over accepted compiled geometry.

Prerequisites:

- Step 1 source/profile contract.
- Current compiled junction identity.

Risk:

- Rendering individual legacy road meshes could reintroduce cracks, overlaps,
  or stale geometry that the current union compiler intentionally avoids.

### 4. Add cubic source geometry and compiler support

Status: implemented for supported planar cubic geometry as M4-A/B/C.

See `src/geometry/cubicBezier.ts`, `src/geometry/roadCenterlineGeometry.ts`,
`src/geometry/roadGeometryCompiler.ts`, and
`docs/experiments/clipper2-m4-curve-contract.md`.

Extend source segments with explicit cubic metadata.
Add curve validation, projection, intersection, splitting, length, and
triangulation coverage while preserving the current atomic publish boundary.

Prerequisites:

- Current straight compiler invariants.
- Profile and source compatibility policy.

Risk:

- Curves affect every downstream consumer and must not be represented as a
  renderer-only approximation.

### 5. Add routing and unavailable-segment state

Port the pure route result contract, shortest path behavior, waypoints, typed
unreachable outcomes, and closure filtering.
Keep routing dependent on the source road graph, not on triangles.

Prerequisites:

- Stable source node and segment identity.
- Explicit closure ownership in current state.

Risk:

- Routing against compiled triangles would make route identity unstable and
  prevent lane-level traffic migration.

### 6. Add lane graph and route preparation

Derive directed lanes from profile metadata and source geometry.
Port lane paths, curve sampling, route trajectories, and speed-profile inputs.

Prerequisites:

- Steps 3 through 5.
- A defined policy for current compiled split pieces and source segment IDs.

Risk:

- Lane IDs and lane transitions must remain stable across topology edits and
  must not be inferred from render mesh triangle order.

### 7. Add flows and intersection control

Port origin-destination flows, waypoint editing, route preparation status,
movement generation, conflict detection, and deterministic reservations.

Prerequisites:

- Lane graph and route trajectory contracts.
- Connected junction identity.

Risk:

- Intersection control needs directed movement identity that current geometry
  alone does not provide.

### 8. Add fixed-step simulation and diagnostics

Port deterministic spawning, car following, curvature speed limits, closures,
intersection reservations, aggregate analytics, and read-only diagnostics.
Keep simulation independent of React and Three.js.

Prerequisites:

- Steps 5 through 7.
- Explicit fixed-step configuration and deterministic seed policy.

Risk:

- Per-frame UI state or renderer-owned vehicle movement would violate the
  current architecture and the performance target.

### 9. Add traffic presentation and controls

Add vehicle rendering, traffic controls, route editing UI, analytics, and
congestion presentation from detached simulation snapshots.

Prerequisites:

- Stable simulation snapshot and analytics contracts.

Risk:

- Rendering or React state must not become the simulation authority.

## M1 Result And Next Task

The first implementation task is complete.
The delivered adapter is:

> Define and implement a pure legacy-to-Clipper2 source-network compatibility
> adapter for straight and valid planar cubic segments and profile identity,
> with explicit typed rejection for invalid or elevated cubic geometry.

The adapter should reuse:

- the current `RoadNetwork` and `RoadProfile` source contracts;
- the current `compileRoadGeometry` transaction boundary;
- the legacy stable node, segment, and profile identities as input data;
- the existing typed diagnostic style for rejected input.

The adapter should not reuse:

- legacy React stores or scene components;
- legacy Boolean helpers or browser candidates;
- compiled triangles as a routing or lane graph;
- silent straight-line approximations of cubic records.

The adapter is the smallest useful bridge between the two architectures.
It enables authored-region migration while making unsupported legacy behavior
visible before routing, lanes, or traffic are attempted.

M2 is now implemented through the authored region definition, current store,
scene scenery layer, camera framing, and separate Upgrade tool. M3 profile and
presentation work and M4 supported planar cubic geometry are also implemented;
routing, lanes, traffic, persistence, and the legacy B1-B5 Boolean stack remain
excluded.

## Audit Evidence

Primary legacy sources inspected:

- `src/core/region/regionDefinition.ts`
- `src/core/road-network/roadNetwork.ts`
- `src/core/road-network/roadProfiles.ts`
- `src/core/routing/roadRouter.ts`
- `src/core/traffic/laneNetwork.ts`
- `src/core/traffic/trafficFlow.ts`
- `src/core/traffic/intersectionControl.ts`
- `src/core/traffic/trafficSimulation.ts`
- `src/presentation/components/RoadToolbar/RoadToolbar.tsx`
- `src/presentation/components/TrafficControls/TrafficControls.tsx`
- `src/presentation/components/TrafficControls/TrafficAnalytics.tsx`
- `src/presentation/scene/CityScene.tsx`
- `src/presentation/scene/RoadEditorScene.tsx`
- `src/presentation/scene/RegionSceneryLayer.tsx`

Primary current sources inspected:

- `src/geometry/roadGeometryTypes.ts`
- `src/geometry/cubicBezier.ts`
- `src/geometry/roadCenterlineGeometry.ts`
- `src/geometry/roadGeometryCompiler.ts`
- `src/editor/roadEditorTransaction.ts`
- `src/editor/roadSelection.ts`
- `src/editor/roadEditorHistory.ts`
- `src/state/roadEditorStore.ts`
- `src/state/roadEditorDebug.ts`
- `src/components/RoadToolPanel/RoadToolPanel.tsx`
- `src/scene/CityScene.tsx`
- `src/scene/roadMarkingGeometry.ts`
- `src/scene/curveRoadPreviewGeometry.ts`
- `docs/experiments/clipper2-m4-curve-contract.md`
- `docs/experiments/clipper2-road-editor-roadmap.md`

The audit was performed without modifying the legacy worktree.

## M4.1 Audit Note

The current editor now provides an explicit `Magnetic snapping` toggle. When
enabled, accepted road endpoints are selected in screen space within a
14 CSS-pixel radius and the existing source `nodeId` is reused. Construction no
longer performs automatic mid-segment centerline snapping; centerline
projection remains available for selection and curve geometry operations.

Mouse-driven shape and profile changes return focus to the scene canvas without
interfering with keyboard-only select navigation. A native canvas pointer
boundary handles stationary RMB cancellation and preserves right-button camera
drag behavior.

The exact M4.1 cubic candidate is now accepted after replacing normalized
tangent Newton steps with unnormalized source derivatives. The regression
fixture and typed intersection evidence are recorded in the roadmap.

## M7 Traffic Audit Note

The current worktree now provides the first bounded traffic parity layer over
the M6 directed lane graph. It supports deterministic requested origin-
destination demand, lane/connector/junction flow aggregation, conservative
fixed-time junction signal plans, manual signal inspection, and explicit
invalid/closed/unreachable diagnostics. It intentionally does not reproduce
legacy vehicle movement, queues, throughput, congestion, adaptive signals, or
analytics; those remain M8/M9 scope.

The implementation reuses the current M6 lane router and road-editor store as
the source of topology truth. Flow and signal state are derived data and are
rebuilt after topology, closure, Delete, Upgrade, Reset, and history changes.
