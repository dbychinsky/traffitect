# Architecture Overview

## Current Scope

The current implementation is a browser prototype.
It renders a 3D scene with a ground plane, lighting, and map camera controls.
It includes a straight road editor with two-click construction, endpoint
snapping, a minimal explicit road network, a deterministic data-only lane graph,
vehicle routing, a fixed-step vehicle simulation for two route slots, and a
seeded automatic traffic generator with a fifty-vehicle demo fleet.
It includes same-path car following, intersection priorities, junction yielding,
and world-space physical vehicle-overlap checks.
It also supports semantic STOP and YIELD signs on junction approaches.
It supports semantic junction crosswalk overrides, segment-owned mid-block
crosswalk placements, STOP and YIELD marking overrides on incoming approaches,
and interval overrides of individual longitudinal marking lines.
It does not contain automatic saves.

## Application Flow

The application starts in `src/main.tsx`.

`main.tsx` validates the root element, enables React `StrictMode`, and renders
`App`.

`App` composes the scene and compact HUD:

- `CityScene` owns the React Three Fiber `Canvas` and its scene contents.
- `EditorHud` owns category selection, contextual catalogues, active-tool
  settings, history controls, and editor keyboard shortcuts.
- `HudLeftColumn` holds the title bar with the game mode menu and the docked
  `TrafficStatisticsPanel` and `ObjectStatisticsPanel`.
- `HudRightColumn` holds the status strip and the docked `ScenarioGoalsPanel`,
  `TrafficWindow`, and `TrafficDemandPanel`.
- `MobileHud` replaces these parts on small screens.

The scene reports its initial readiness through `useViewStore`.
This store holds only UI-relevant readiness state.
It does not contain camera transforms, per-frame object positions, road data, or
vehicle data.

## Module Responsibilities

### Application Setup

- `src/main.tsx` is the browser entry point.
- `src/AppRouter.tsx` shows the game or loads the asset gallery at `/assets`.
- `src/App.tsx` is the composition root of the game.
- `ErrorBoundary` wraps the application.
  After an unexpected failure it offers to save the map to a file and to reload.
- `src/App.module.css` provides the application-level layout.

### 3D Scene and Road Editor

- `src/scene/CityScene.tsx` creates the R3F canvas.
- `SceneErrorBoundary` wraps the road network and the vehicle layers.
  A geometry failure replaces only the failed part with a short message, and
  the part renders again when the road network changes, for example after Undo.
- `useResourceDisposal` releases memoized geometries that are passed to R3F
  through props, because R3F does not dispose them.
- `GroundSurface` renders the meadow, which is the only grass of the scene, and `SceneLighting` contains the sky light
  and the sun.
  Its shadow area follows the camera; `shadowView.ts` calculates it.
- `src/scene/models/modelParts.ts` provides the softened parts and the one matte
  material of all miniature models.
  See [Visual Style](../game-design/visual-style.md).
- `src/scene/lod/` selects the detail of models from their size on the screen and
  draws them as instanced meshes.
  See [Level of Detail](./level-of-detail.md).
- Camera movement is handled by the control component and is not stored in React
  state or Zustand.
- `src/scene/roads/RoadEditorInput.tsx` converts terrain pointer input into
  editor actions.
- `src/scene/roads/RoadNetwork.tsx` renders committed and preview road surfaces.
  `src/scene/roads/roadRenderGeometry.ts` owns Three.js mesh builders,
  keeping rendering geometry separate from React composition.
  `src/scene/roads/asphaltTexture.ts` loads the asphalt colour map from
  `public/textures/asphalt/` and defines their world-space tile size.
  `src/scene/roads/roadNetworkSceneHelpers.ts` owns pure preview, marking-group,
  and label-position helpers used by the R3F composition.
- `src/roads/model.ts` contains pure road-point and angle-snap logic.
- `src/roads/network.ts` contains pure road nodes, segments, endpoint lookup,
  connectivity, and atomic network mutations.
  `src/roads/roadNetworkPrimitives.ts` owns shared ground-plane projections,
  distances, vector and angle operations, path sampling, and progress
  tolerances.
  Road, marking, lane, and vehicle modules reuse these helpers instead of
  defining local copies.
  `src/roads/roadCurveIntersections.ts` owns quadratic-curve intersections,
  projections, overlap checks, and curve subdivision primitives.
  `src/roads/roadNetworkPathGeometry.ts` owns segment projection, tangent,
  path-length, and progress conversions.
  `src/roads/roadNetworkCrossings.ts` owns pure segment-intersection and
  collinear-overlap calculations used while inserting roads.
  Geometric crossing nodes within the existing road-node snap distance are
  normalized to one logical node, and duplicate same-node segment pieces are
  removed so a visually continuous crossing cannot create zero-capacity
  intermediate lanes.
- `src/roads/roadGeometry.ts` creates rounded visual paths and the shared
  `RoadRenderLayout` from stored road points.
  `src/roads/roadCurveGeometry.ts` owns the pure rounded-path, quadratic-curve,
  and curve-guide calculations.
  `src/roads/roadGeometryPrimitives.ts` owns polyline offset and polygon
  triangulation primitives.
  `src/roads/roadJunctionGeometry.ts` owns incident-road analysis, multi-road
  junction contours, and bounded junction trims.
  `src/roads/roadPavement.ts` owns vehicle footprint sampling and cached
  pavement containment checks.
  At nodes with three or more roads, it orders incident road-edge rays by
  angle and derives each section trim from adjacent edge intersections.
  `JunctionBoundarySegment` is the authoritative boundary model.
  It contains straight joins, circular corner returns, and constrained cubic
  Bezier returns when a circle cannot satisfy both existing section endpoints.
  A circular return uses the tangent directions of the two connected road
  edges.
  Its radius is based on the narrower road width, approach angle, and bounded
  available segment trim.
  When a circular return cannot satisfy curved section endpoints, the fallback
  uses the intersection of their tangent lines as the control point of a
  bounded quadratic-form cubic Bezier return.
  This control point must lie on the junction side of both road mouths.
  Edges of roads that continue each other with different widths meet far along
  one of the roads instead.
  Such edges are joined by a cubic Bezier transition that leaves both mouths
  towards the junction, so the contour never passes a mouth.
  A road that continues a wider road at an angle is trimmed until its mouth
  clears the extended edge of the wider road, when its trim cap allows this.
  Acute approaches cap their trim by road width to avoid unbounded miters and
  long pointed pavement wedges.
  The minimum trim of a road is half the width of the wider of its two
  angle-order neighbours, but not more than half its own width.
  A neighbour within 30 degrees of a straight continuation is ignored.
  So a wide road joined only by narrow roads keeps a short junction mouth.
  A narrow road next to a wide neighbour may trim up to half the neighbour
  width plus its own width, so one-way roads also get circular corner returns.
  At an acute crossing these caps can stop road mouths before their edges meet.
  The mouths then cross and the fallback contour has no road openings.
  The width cap is then raised in steps of 1.5, 2 and 3 times.
  If that is not enough, a road whose other end is a dead end may trim up to 80%
  of its length instead of 40%, because only this junction trims it.
  Corner candidates are accepted one at a time only when their sampled contour
  remains simple and has non-degenerate triangulation.
  The sampled contour remains the `RoadRenderLayout` polygon consumed by
  rendering, pavement containment, lane trajectory validation, and markings.
  A convex hull is now the last-resort fallback for malformed contours rather
  than the preferred junction shape.
- `src/roads/widening/roadTransition.ts` plans how two joined roads change their
  width.
  The `RoadTransition` of a junction polygon stores one taper for each pavement
  edge and one for the line between both directions.
  The reference path of every road is the middle of its pavement, except beside
  turn lanes, and `centerOffset` of a profile places that line.
  Rendering, pavement containment, markings, and
  `src/traffic/lanes/transitionTrajectory.ts` read it instead of deriving their own
  shapes.
  See [Width transitions](../features/road-editor.md#width-transitions).
- `src/roads/widening/turnLaneTransition.ts` describes the two steps in front of
  [turn lanes](../features/road-editor.md#turn-lanes).
  A road with turn lanes is an ordinary segment with a `TurnLaneRoadProfile`.
  Its speed limit and priority come from the base profile, and its `centerOffset`
  tells all readers where the line between both directions lies.
- `src/config/regions/regionConfig.ts` owns immutable map-level regional
  settings and runtime presets.
  New maps use right-hand driving and the implemented US region by default.
  `EU` is a reserved `RegionId`, not an active runtime preset.
  Resolving an unavailable region fails explicitly instead of falling back to
  US.
  Region identity is separate from road profiles and road connection context.
  A future urban intersection, merge, diverge, or roundabout is determined by
  road-network geometry and semantics, not by a geographic region or lane
  count.
  Future sign rendering resolves regional presentation from the map preset,
  while semantic sign meaning and traffic rules remain independent domain
  concerns.
  The implemented US preset selects the current sign presentation.
  Semantic sign meaning remains independent from regional rendering.
  The implemented US preset allows right-on-red by default.
  No EU sign presentation or EU traffic rules are implemented.
- `src/roads/markings/roadMarkings.ts` derives immutable, ordered road-marking
  layouts from `RoadRenderLayout` sections and curved-junction paths.
  Multi-road section markings are clipped against the shared junction's
  authoritative `JunctionBoundarySegment` geometry, including circular and
  Bezier corner returns, instead of using a centre-distance approximation.
  `src/roads/markings/roadMarkingStandards.ts` owns the typed implemented
  marking-standard registry and US profile presentation policy.
  The US standard is the current default.
  Adding a region requires both an immutable `RoadMarkingStandard` and an
  implemented `RegionPreset`.
  The preset then selects the standard for both committed roads and previews.
  No European road-marking values are registered until their standard is
  implemented.
  The model contains solid, dashed, double-solid, transition, and one-way arrow
  descriptions, including semantic white/yellow paint colours, without React,
  Three.js, Zustand, or WebGL dependencies.
  The `pavement-symbol` kind holds filled polygons for lane-use arrows, word
  messages, and island crosshatch; their builders are pure geometry modules,
  and the physical dimensions come from `usMarkingReference.ts`, see
  [Road Markings](../features/road-markings.md).
  `RoadNetwork` is the rendering adapter: it converts that model to mesh
  geometry while road geometry remains the single source of truth.
  `roadMarkingPathGeometry.ts` owns sampled marking paths, offsets, transition
  paths, and local path poses.
  Marking paths use the same sampled centre paths, offsets, and junction trims
  as road surfaces, so they rebuild with normal road network reconstruction.
  Section metadata identifies adjacent multi-road junctions so edge lines,
  dividers, centre lines, and one-way arrows stop at the actual shared
  pavement boundary.
  Edge lines use the boundary intersection of their own offset path.
  Paired centre lines use one conservative shared interval, so both strokes
  terminate together even when a curved offset has a different length.
  Junction-facing dashed intervals suppress a dash shorter than the standard
  dash length, while ordinary short roads retain their existing short dash.

- `src/roads/markings/crosswalkMarkings.ts` derives semantic pedestrian
  crossing areas from the same junction layout and directed lane endpoints,
  and creates perpendicular segment crossings from physical path distance.
  Junction identity is based on node and physical road approach; segment
  identity is owned by a segment placement record.
  Generated geometry is not stored in `RoadNetwork` and is independent from
  its US stripe presentation.
  Multi-road junction mouths use all physical lane endpoints to span the
  paved road, including outgoing-only one-way mouths.
  Crosswalk areas remain outside the shared junction boundary and reserve
  space from sign-controlled approach markings.
  Segment crossings clip longitudinal paint but are excluded from junction
  vehicle stops.
  `RoadNetwork` converts their continental-style bars to one batched white
  Three.js mesh.
- `src/roads/markings/trafficControlMarkings.ts` resolves the effective STOP
  and YIELD marking of every approach from traffic signs, crosswalks, and
  `RoadMarkingConfiguration.trafficControlMarkings`.
  The road renderer, lane-line termination, and vehicle stop positions
  (`createCrossingStops`) read this one result.
  `trafficControlMarkingPlacement.ts` selects the approach under the pointer
  and validates a manual placement without mutating the network.
  Markings never reach `JunctionCoordinator`, so they add no traffic rule.
- `src/roads/markings/longitudinalMarkingBoundaries.ts` derives the logical
  longitudinal lines of a profile: road edges, the two-way centre line, and
  same-direction dividers. `RoadMarkingConfiguration.longitudinalMarkings`
  stores intervals of these lines in segment distances.
  `longitudinalMarkingResolution.ts` converts them to section distances and
  drops patterns the regional standard does not permit, and `buildRoadMarkings`
  replaces the automatic pattern of each edited line within its existing
  clipping limits. `getLongitudinalCrossingIntervals` is the integration point
  for future lane changing; the simulation does not read it.
- `src/roads/pedestrianCrossingSigns.ts` derives US W11-2/W16-7P assemblies
  for segment crossings. These signs are rendered separately from manually
  configured STOP and YIELD signs and never enter vehicle sign control.
- `src/roads/laneUseControlSigns.ts` derives US R3-8 and eligible R3-7 sign
  assemblies from effective `LaneGraph.connections` and lane geometry. It
  produces presentation diagnostics for approaches that cannot be placed.
  `RoadMarkingConfiguration.laneUseControlSigns` stores only per-approach
  `hidden` overrides; absent entries mean Automatic. The renderer filters those
  derived assemblies without changing the lane graph, routing, or simulation.

### Roadside Treatments

- `src/roads/roadsideTreatment.ts` defines the independent roadside treatment
  type: `none`, `curb`, or `sidewalk`.
- `src/config/roadsideTreatmentConfig.ts` selects the current map treatment.
  Existing roads currently use `sidewalk`.
- `src/scene/roads/roadsideRenderGeometry.ts` builds one deterministic batched
  roadside mesh from the merged pavement of sections, junctions, and round
  dead-end caps.
  Shared internal edges cannot produce visible fragments.
  `curb` adds a thin raised strip outside the asphalt.
  `sidewalk` replaces the curb: a raised pedestrian band starts directly at the
  asphalt edge and has no separate curb strip.
  Bands are built around outer contours and enclosed pavement holes, such as the
  gap between two roads that split and merge again.
  Concave corners of the outer sidewalk outline, such as where a side road
  meets a main road, are rounded with a tangent arc
  (`ROAD_SIDEWALK_CORNER_RADIUS`).
  The radius shrinks where adjacent edges are too short.
  The sidewalk follows the asphalt edge, so sharp asphalt corners produced by
  junction geometry are not smoothed by this step.
  The geometry carries texture coordinates and two material groups: horizontal
  top surfaces and vertical side faces.
  Top surfaces are aligned to the asphalt boundary: each vertex is projected
  onto its nearest boundary point, the first coordinate is the distance along
  the boundary and the second is the distance from it, so texture joints cross
  the band at right angles and fan out around rounded corners.
  Triangles whose projected coordinates deviate from the exact projection at
  their centroid by more than `ROADSIDE_TOP_UV_TOLERANCE` are split across
  their longest edge, down to `ROADSIDE_TOP_MIN_TRIANGLE_EDGE`, so joints follow
  curves without bending.
  Triangles that cannot be projected consistently (different rings, ring start,
  concave corners) use the straight edge nearest to the triangle centroid.
  A spatial grid limits the nearest-edge search to nearby boundary edges.
  Side faces use the distance along the contour, so curb stone joints follow
  the road edge.
- `src/scene/roads/roadsideTexture.ts` generates the sidewalk paving and curb
  stone textures procedurally from fixed seeds and caches them for reuse.
  `src/scene/roads/RoadsideSurfaceMesh.tsx` renders the roadside geometry for
  both the game scene and the geometry fixture page.
  Sidewalk tops use long paving slabs; curb tops and all side faces use curb
  stones.
  The `roadSidewalk*` and `roadCurb*` colour tokens tint the textures.
- `src/roads/sidewalkTypes.ts` owns the sidewalk of each road segment: `none`,
  `urban`, or `residential`. A segment without the field is urban.
  The render layout passes the type on to each section.
- `src/scene/roads/sidewalkRegions.ts` assigns the land beside the asphalt to the
  sidewalk types, including corners and the places where two types meet.
  `roadsideRenderGeometry.ts` cuts the bands with these regions. Without a
  residential road, only the urban band is built.
  Residential streets add two material groups: curb tops and lawns. Lawns share
  the material and the texture coordinates of the meadow.
  `src/scene/roads/roadsidePolygons.ts` holds the polygon operations of both.
- `src/roads/roadsideClearance.ts` tells plants, depots, and the road validation
  how much land the sidewalk of the nearest road needs.
- Roadside geometry is rendering-only.
  It does not alter road topology, lane geometry, markings, pavement
  containment, routing, or vehicle simulation.
- The treatment configuration and the sidewalk type are intentionally independent
  of `RoadProfile` and region settings.
  A future shoulder treatment can reuse the same exterior pavement union
  without changing lane geometry.
  The one exception is the `highway` profile, whose sides have no curb or
  sidewalk.
  Region-dependent roadside rules are not implemented.
- `src/roads/speedLimits.ts` owns the limits of road segments in miles per hour.
  `src/roads/speedLimitSigns.ts` derives the signs from them, and the lane graph
  converts them to world units per second for the simulation.

### Lane Graph

- `src/traffic/lanes/laneGraph.ts` builds immutable directed lane data from a
  `RoadNetwork` snapshot.
  `createPhysicalSegmentLanes` generates the physical lanes of one segment from
  its profile definition and its full and trimmed reference paths; the network
  lane graph and the development geometry fixtures share it.
- `src/traffic/lanes/laneConnectivity.ts` resolves immutable permitted lane
  connections through shared road nodes.
- `resolvePhysicalLaneConnectivity` resolves candidate, automatic and effective
  connections and validated trajectories for physical lanes and a pavement
  layout; `buildLaneGraph` and the asymmetric development fixtures share it.
  `createLaneGraphFromConnectivity` builds the `LaneGraph` from the result, and
  `Lane.roadProfile` accepts any `RoadProfileDefinition`.
- `buildLaneGraph` caches the graph per `RoadNetwork` object in a `WeakMap`.
  Road networks are replaced on every edit and are never mutated, so UI, scene,
  and simulation code share one graph per network state.
- `src/traffic/routing/coverageRoutes.ts` builds a deterministic route plan that
  covers every effective connection and lane.
  `RoutePlanTrafficSession` runs it through `AutomaticTrafficGenerator` and
  `VehicleSimulation`; only the asymmetric development fixtures use it.
- `RoadProfile` includes the asymmetric profiles, so road networks, geometry,
  lane graphs and the JSON persistence handle them.
  `src/roads/roadProfileSupport.ts` reports geometry that asymmetric profiles
  cannot represent.
  See `docs/development/asymmetric-road-profiles-020-8-1.md`.
- `src/traffic/lanes/laneTrajectories.ts` creates immutable physical connection
  paths with cubic Bezier curves that match lane endpoint tangents.
- It reuses the road network and pure road geometry utilities without depending
  on React, Three.js, Zustand, or rendering components.
- Lane centerlines follow straight and curved road segments, and lane direction
  determines their node and point ordering.
  At curved junctions, their endpoints use the same trimmed boundaries as the
  rendered asphalt geometry.
- Each connection uses the incoming lane end tangent and outgoing lane start
  tangent to classify a straight, left, or right movement.
  The vehicle's right side is the positive XZ normal `(-z, x)` of its travel
  direction, which is also the side used for lane placement.
  `src/traffic/lanes/laneTangents.ts` provides the shared lane endpoint tangents
  for connectivity, trajectories, and priority rules.
- The mapping follows right-hand traffic: straight movements preserve the
  right-relative lane index, capped by the available target lanes.
  Right turns use source and target lane index `0`, the rightmost lane.
  Left turns use the leftmost source lane and end in the leftmost lane of the
  target road, next to the median, whatever the width of either road.
  A vehicle therefore keeps to the right edge in a right turn and to the left
  edge in a left turn.
  This is the default lane organization until a user changes the lane
  connections.
  A node of exactly two roads is a bend or joint, not a junction: every lane
  continues into the next road with the same right-relative index, whatever the
  angle, so no lane of a bent four-lane road ends at the node.
  At a junction, a lane that would get no movement turns beside its neighbour, for
  example the middle one of three lanes at the end of a T-junction.
  Where the road becomes wider, the lane next to the centre line also leads into
  the lanes that begin there.
- U-turns and lanes that enter a road against its travel direction are excluded.
- The graph contains logical node transitions only.
  It also includes local physical paths for each constructible connection.
  Coincident straight endpoints need no geometric bridge.
  Non-constructible paths are reported as explicit trajectory issues.
- Lane endpoints at every rendered junction use the corresponding trimmed
  `RoadRenderSection.pathPoints`, including multi-road junctions and curved
  sections.
  This keeps lane centerlines, asphalt, markings, and connector endpoints on the
  same boundary model.
- Connections touching curved sections use a bounded deterministic cubic-Bezier
  candidate search with independent entry and exit handle factors during lane
  graph compilation.
  Candidates are checked against the largest supported vehicle footprint when
  curved pavement is involved, and the first natural candidate in the stable
  bounded search order that satisfies the pavement constraint is selected.
- Pavement containment checks use pavement triangles that are built once per
  `RoadRenderLayout` and stored in a uniform grid index.
  Each sampled footprint corner is tested only against triangles of its cell,
  plus near-degenerate triangles that are always tested, instead of scanning
  every road section per corner.
  Cell bounds include the containment tolerance, so results match a full scan.
- A movement remains unavailable with an explicit `unsafe-vehicle-footprint`
  issue when no candidate proves safe for the supported Sedan dimensions.
  Vehicle-specific routing remains outside the current graph contract and is
  deferred to a future milestone.
- `src/scene/lanes/LaneOverlay.tsx` renders the current lane graph as a
  development-only, read-only overlay.
- `src/traffic/lanes/laneInspection.ts` selects the closest lane from the actual
  centerline geometry and resolves its graph-backed outgoing data.
- With the overlay enabled, hovering a lane highlights its direction, dims other
  lane centerlines, highlights destination lanes, and shows only the selected
  lane's generated junction trajectories.
  Without a hovered lane, all centerlines and direction arrows remain visible
  while junction trajectories stay hidden.
- The overlay uses a transparent pointer-move surface and does not stop click
  propagation, so road construction and camera controls remain available.

### Intersection Conflict Detection

- `src/traffic/intersections/intersectionConflicts.ts` derives a deterministic
  immutable conflict graph from the existing `LaneGraph` connections and
  trajectories.
- The conflict graph is cached per immutable `LaneGraph`, so signal and
  simulation code share it.
- It analyzes short incoming and outgoing lane sections together with each
  connection trajectory inside a fixed 2.5-unit junction context.
- The approach, trajectory, and departure form one continuous polyline per
  movement, and path intervals are distances along that polyline.
- Any contact between non-parallel path segments is a conflict.
  It is a crossing when one path passes to the other side of the other path,
  including at a shared polyline vertex, and shared space when the paths only
  touch.
- Lane-width clearance identifies shared-space conflicts when lane strips
  overlap: the centerlines are closer than the mean lane width minus a 0.05
  tolerance.
  Adjacent lanes, which are exactly one lane width apart, do not conflict.
  A pair that is in conflict only because of this strip proximity, without any
  contact between the paths, is no conflict when the vehicle bodies fit past
  each other: the body check below finds no overlapping poses.
  Opposing left turns that pass each other in front of the median are the
  typical case.
  Connections with the same destination lane are classified as merging.
- Same-source diverging movements and nearly parallel lane sections on the same
  road segment are not treated as intersection conflicts.
  Nearly parallel sections on different roads still use the clearance check.
  Collinear segments that only touch end to end do not share space.
- Movements without any of the conflicts above are also compared by vehicle
  body.
  The largest registered passenger car, enlarged by a 0.02 margin, is sampled
  every 0.1 along both paths.
  If two sampled bodies overlap, the pair is a shared-space conflict.
  This covers tight turns, where a body swings far beyond its centerline and
  blocks a movement that never meets the path geometrically.
  Without it, two vehicles could enter such movements together and block each
  other inside the junction forever.
  Each sampled body is converted once into a polygon with precomputed separating
  axes.
  Measured in a Vitest run on the development machine, the check adds about 5 ms
  to the conflict analysis of a cross of two four-lane roads (18 ms to 23 ms)
  and about 15 ms to a six-arm four-lane junction (90 ms to 105 ms).
  The analysis runs once when a vehicle simulation is created for a lane graph.
  Larger vehicle categories are not covered.
  Trucks and buses are planned to be kept off junctions this tight instead of
  widening the clearance for every car.
- Missing lanes, missing trajectories, trajectory issues, and degenerate paths
  are returned as unresolved movements rather than being classified as safe.
- This module performs no priority resolution, braking, reservation, traffic
  light, or simulation work.

### Intersection Priority Rules

- `src/traffic/intersections/intersectionPriority.ts` resolves priorities only
  for conflict pairs already produced by `intersectionConflicts.ts`.
  It validates each conflict and builds the decision graph.
- The right-of-way decision itself comes from the ordered rule list in
  `src/traffic/intersections/rightOfWayRules.ts`: road weight, then left turn on
  equal roads, then priority to the right.
  The weight of each road profile is in `roadPriorityWeight.ts`, and every
  `Lane` carries the `roadProfile` of the road that owns it.
  The rules are described in [Junction Right of
  Way](../features/junction-right-of-way.md).
- It reads the terminal tangent of each source lane centerline, which is the
  actual directed vehicle approach toward the junction.
  Connection IDs, road construction order, and screen orientation do not affect
  the result.
- Merges are ordered by the same rules as other conflicts.
  A merge that no rule can order, or whose approach data is invalid, stays
  `unresolved` with the reason `merging-without-context`.
  Same-direction, opposing, invalid, missing, and angularly ambiguous conflicts
  also remain explicit `unresolved` decisions when the available lane data
  cannot establish a legal priority.
- `priorityCycles.ts` groups pairwise yield edges into strongly connected
  components.
  Each cyclic component is exposed as one shortest cycle through its smallest
  connection ID, so dense junctions do not enumerate every simple cycle.
  Cycle detection does not schedule vehicles or resolve deadlocks.
- `priorityModel.ts` holds the shared decision, reason, cycle, and graph types.
- The module does not stop vehicles, apply braking, reserve intersection space,
  or implement signs or lights.

### Traffic Signal Programs

- `src/traffic/signals/trafficSignalProgram.ts` generates deterministic
  approach-based programs from effective lane connections and local incoming
  lane tangents.
  Compatible opposing approaches share green with protected straight and right
  movements and permissive left turns.
  A conventional two-phase cycle takes 44 seconds with default timings.
  Ambiguous approach pairing, inconsistent tangents, more than four approaches,
  or incompatible conflict geometry triggers protected conflict-free grouping.
  It validates enabled programs against the shared resolved trajectories and
  conflict graph.
  Unresolved movement geometry is never interpreted as a safe phase.
- Controllers may optionally store a typed permission (`protected`,
  `permissive`, or `prohibited`) for every lane connection. Permission remains
  separate from phase indication: legacy controllers without the field retain
  protected semantics, permissive permissions can be represented alongside
  green indications, and prohibited movements cannot be green. A separate
  right-on-red policy can be inherited from the US region, overridden per
  controller, or overridden for an individual right-turn movement. It does not
  change green permission. Validation rejects conflicts between protected
  movements while allowing permissive movements to share a phase with
  conflicting protected movements.
- `trafficSignalRuntime.ts` advances green, yellow, and all-red intervals only
  through the vehicle simulation's fixed step. `trafficSignalAdmission.ts`
  maps indication and permission to protected eligibility, permissive
  eligibility, right-on-red eligibility, or stopped status. A right turn on
  circular red requires a completed stop and is not admitted during all-red.
  Straight and left turns remain stopped on red. A simulation without a region
  default fails closed. Yellow retains the existing braking-distance rule.
- `JunctionCoordinator` remains the final entry authority. It uses the shared
  geometric conflict graph to keep permissive movements clear of occupants,
  committed approaches within the unsafe gap, active conflicting grants, and
  blocked receiving lanes. Permissive-green and right-on-red movements also
  yield when conflicting traffic is estimated to reach the coordination window
  before their clearance estimate plus a 0.5-second margin. The estimates use
  vehicle speed, distance, braking, movement clearance, and following gap. The
  existing six-second coordination horizon bounds distant-vehicle checks.
  Courtesy agreements do not waive signal restrictions or right-on-red gap
  yielding.
- The optional `RoadNetwork.trafficSignalControllers` field is backward
  compatible with older network JSON. Development JSON import validates enabled
  controllers against the imported LaneGraph. A road edit may leave an enabled
  controller stale; such a controller is retained for editing/recovery but is
  excluded from simulation admission, which falls back to existing approach
  priority. Export marks stale controllers disabled so the network can be
  imported safely. Controllers whose nodes are removed are pruned.
  The JSON parser accepts and preserves the optional typed movement permission
  entries, including the independent right-on-red policy; omission preserves
  the legacy controller format.
  Existing programs are not regenerated during import or simulation startup.
  Restore automatic preserves applicable red-turn policy overrides.
- `VehicleSimulation.reconcileLaneGraph` preserves vehicle state and unchanged
  signal timers. A changed program starts with all-red. `VehicleSystem` publishes
  coarse phase snapshots to a scene presentation store; per-frame vehicle and
  signal state is not placed in React or Zustand state.
- `TrafficSignalMeshes` renders heads and stop lines from lane placement data.
  `trafficSignalPlacement.ts` groups connections from the same lane only when
  their phase membership and indication restrictions agree.
  The resulting physical head IDs identify the controlled connection groups.
  Circular indications replace straight arrows.
  Independent turns retain directional indications, with circular red for an
  eligible right turn.
  `TrafficSignalMovementOverlay` derives the selected movement view from the same
  conflict graph. Signal presentation displays phase indications only and does
  not treat green as proof of movement permission. Neither renderer defines
  traffic behavior.
- The contextual `Traffic Lights` tool uses the existing Junctions selection,
  road-network history, and desktop/mobile settings panel. See
  [Traffic Lights](../features/traffic-lights.md).

### Vehicle Signals

- `src/traffic/vehicles/signals/` is the signal core.
  It defines the lights and signals of a vehicle and plans turn signals, without
  React or Three.js.
- `VehicleSimulation.getVehicleSignals()` derives the state from the route,
  position, and speed.
  `src/scene/vehicles/models/vehicleSignalLamps.ts` only selects the lit lamps
  from that state and the render clock.
- See [Vehicle Signals](../features/vehicle-signals.md).

### Vehicle Movement

- `planMandatoryTurnLane` resolves a next adjacent lane from a separate intended
  route and the effective LaneGraph.
  It rejects unavailable route connections without requesting maneuvers.
  The experimental `/dev/lane-change` simulation can attach an intended route,
  request adjacent changes at fixed-step boundaries, wait and retry when
  admission rejects, and preserve the destination through handoff.
  This opt-in path is not connected to normal gameplay.
- `VehicleSimulation` optionally supports explicit lane-change requests for
  isolated, single-vehicle experiments.
  The option snapshots the lane graph and road layout.
  Requests validate a continuation to the existing destination and use the
  actual route paths for both trajectory handoffs.
  The fixed-step simulation advances along the trajectory and preserves
  remaining travel distance when it transfers to the continuation.
  The requested turn indicator is active for a 0.5-second signaling phase
  before lateral movement.
  Signaling ends at a fixed-step boundary, so its duration is quantized up to
  at most one fixed step.
  The step in which the signal time elapses is planned, collision-checked,
  and executed entirely on the source lane.
  After every vehicle reaches that boundary, the maneuver is revalidated, its
  trajectory is rebuilt from the actual source-lane position and speed, and
  lateral movement begins on the next fixed step.
  Collision previews therefore always follow the same path as the executed
  movement.
  Lane-change duration targets approximately 1.8 simulated seconds, subject to
  vehicle dimensions and road geometry.
  A request can be canceled during signaling, but not after lateral movement
  begins.
  An automatic detour cannot replace the route of an executing maneuver; it is
  retried after the maneuver completes.
  A detour applied during signaling cancels the maneuver with the rejection
  reason `route-changed`.
  Additional spawns are rejected during a maneuver and experimental simulations
  cannot reconcile a changed graph.
  The optional `experimentalMultiVehicleLaneChanges` flag, which requires the
  layout option, allows requests with other vehicles present.
  Each active maneuver then holds a conservative reservation of its source and
  target lanes in `laneChangeReservations.ts`, derived from the vehicle's
  maneuver state so that it cannot outlive it.
  Requests that share a reserved lane are rejected with `lane-reserved`;
  ordinary vehicles are not restricted.
  Gap acceptance is repeated at activation.
  Planning previews and execution share one trajectory-end rule, so a step that
  reaches the end of the trajectory hands the vehicle to the target path in
  both.
  This is not enabled in Sandbox or North Village.
  Experimental admission uses a detached effective-marking snapshot and checks
  a conservative vehicle footprint along the complete piecewise-linear
  trajectory, both before and after signaling.
  Unknown or mismatched marking geometry fails closed.
  Gap-based reservations, autonomous decisions, and active maneuver
  reconciliation are not implemented.
  The development-only `/dev/lane-change` page renders this simulation on
  straight and curved four-lane roads.
  It exposes left and right requests, cancellation during signaling, pause,
  reset, and an optional trajectory.
  White diagnostic lines indicate lane centers, not road markings.
  By default the fixture has one vehicle and a fixed destination reachable from
  both adjacent lanes.
  Selectable traffic presets (`laneChangeTrafficPresets.ts`) instead run
  several vehicles on the one-way four-lane road with multi-vehicle lane
  changes enabled.
  All preset vehicles are spawned before any maneuver and the scene starts
  paused.
  Requests made while paused resume and pause the simulation within one
  synchronous call, so no simulated time passes.
  The page only displays results from `VehicleSimulation`, including
  `getLaneChangeRejection()` and `getLaneChangeReservations()`; it does not
  predict outcomes.
  The multi-vehicle presets are not used by Sandbox or North Village.
- `src/traffic/vehicles/vehicleSimulation.ts` runs multiple vehicles
  independently of React and Three.js through one deterministic fixed-step
  update.
  It resolves leaders along the remaining directed route, applies smooth
  acceleration and braking, applies deterministic follower reaction delays,
  applies small deterministic spacing variations above the minimum gap, enforces
  vehicle-length-aware gaps, and rejects unsafe spawns.
  Vehicle bodies use oriented world-space rectangles with the configured vehicle
  length and width.
  Fixed-step motion is sampled for collision-aware travel-distance limiting,
  while junction admission prevents a vehicle from entering a junction when its
  receiving lane cannot accept the full body.
  The protected stop-line offset keeps waiting bodies outside the conflict area,
  and the physical resolver remains authoritative for every movement.
  A vehicle remains part of its occupied junction movement through the physical
  exit transition envelope, so a longer body cannot overlap a new approach
  immediately after entering its receiving lane.
  `src/traffic/vehicles/laneChangeController.ts` owns lane-change decisions,
  requests, and reservations; the simulation owns the physical movement.
  `src/traffic/vehicles/laneChangeHistory.ts` counts maneuvers by cause for
  diagnostics and never influences decisions.
  `src/traffic/analytics/` observes the fixed steps and collects
  [traffic statistics](../features/traffic-analytics.md); `trafficMetrics.ts`
  owns the formulas.
  `src/scene/vehicles/trafficStatisticsPublisher.ts` copies the metrics
  of the network and its elements and the history to `trafficStatisticsStore` at
  most once per second.
  `src/scene/roads/TrafficFlowOverlay.tsx` tints the pavement from that store.
  `src/scene/input/useTrafficInspection.ts` decides when a click selects a road or
  intersection instead of editing, and
  `src/scene/roads/TrafficSelectionOverlay.tsx` outlines the selection.
  `src/traffic/vehicles/vehicleRouteReconciliation.ts` owns the pure geometry
  comparisons and route rebuilding used when the network is edited.
  `src/traffic/vehicles/trafficDiagnostics.ts` summarizes waiting, blocked, and
  deadlocked vehicles.
  `src/traffic/vehicles/vehicleCollisionAudit.ts` provides deterministic
  fixed-step and interpolation-snapshot audits that count only positive-area
  footprint penetration.
- `src/traffic/vehicles/junctionCoordinator.ts` builds the existing intersection
  conflict and priority graphs for the LaneGraph.
  `junctionCoordinatorGraph.ts` owns deterministic approach ordering and
  yield-cycle graph analysis.
  It controls approaches to conflicting connections through the shared
  fixed-step simulation, while preserving independent non-conflicting movements
  and deterministic fallback ordering for unresolved pairs.
  It considers only the front vehicle on each approach lane within the junction
  coordination distance, and tracks bounded waiting time for deterministic
  fairness.
  Waiting time restarts when a granted vehicle enters its connection.
  A grant is held until that vehicle enters, unless its receiving lane becomes
  blocked or an older merging competitor appears while the vehicle can still
  brake comfortably before the stop line.
  Runtime yield cycles are broken by granting one safe approach at a time.
  Independent approaches may receive concurrent grants, while a receiving-lane
  reservation is held until its vehicle enters the connection.
  Blocked receiving lanes remain ineligible.
  `junctionCourtesy.ts` adds a bounded optional agreement only for simple
  three- or four-approach junctions with at most one incoming and outgoing lane
  per approach.
  It derives this from lane topology, keeps one deterministic seeded agreement
  per junction, and never bypasses STOP, YIELD, capacity, reservations,
  conflicts, collision planning, or priority-cycle resolution.
  See [Driver Courtesy](../development/driver-courtesy.md).
- Keep Clear admission checks the complete vehicle length, the receiving-lane
  leader gap, and receiving-lane reservations held by committed or granted
  connection movements.
  A denied approach brakes before the protected stop line and is reconsidered
  after downstream capacity changes.
- The simulation samples lane centerlines and LaneGraph junction trajectories by
  arc length, so a vehicle uses its actual directed lane and keeps a stable
  world-space speed on straight and curved paths.
  Zero-length paths, such as coincident straight connections, keep the heading
  of the surrounding lane instead of a fixed default.
- `src/traffic/routing/routeFinder.ts` is a pure deterministic Dijkstra search.
  It uses only directed lanes and connections with resolved physical
  trajectories, minimizes geometric travel distance, and uses a stable route key
  to break equal-cost ties.
- Route endpoints are `RoutingLanePosition` values that contain a directed lane
  ID and arc-length distance.
  `src/traffic/vehicles/routePaths.ts` resolves these endpoint sections together
  with complete junction trajectories before they are passed to the simulation.
- `src/traffic/lanes/laneTrajectories.ts` validates sampled cubic connectors for
  tangent reversals and self-intersections.
  A connector that cannot be generated safely is returned as an explicit
  trajectory issue instead of being traversed by a vehicle.
- `src/scene/vehicles/VehicleSystem.tsx` advances the shared simulation through
  R3F's frame loop and interpolates each vehicle between its two latest fixed
  states for rendering.
  It does not store vehicle positions in React or Zustand state.
  It renders up to twenty stable vehicle slots and handles the development-only
  leader stop/resume commands.
- `src/scene/vehicles/models/vehicleModelFactory.ts` creates the pool of vehicle
  slots.
  A slot holds the position, the appearance, and the lit lamps of a vehicle.
  `vehicleBodyStyles.ts` describes the body styles of each type.
  Hatchbacks also have a crossover style, and every other type has one style.
  `vehicleBodyGeometry.ts` turns each style into three
  [levels of detail](./level-of-detail.md).
  `vehicleBodyInstances.ts` draws all bodies, lit lamps, and contact shadows as
  instanced meshes.
  The number of draw calls therefore does not depend on the number of vehicles.
  `vehicleSignalLamps.ts` fits the signal lamps to the style.
  The style and the paint follow from the vehicle id and have no meaning for the
  simulation.
  The models read length and width from `VehicleTypeDefinition` and share
  geometries and materials across slots.
  `vehicleMeshUpdates.ts` updates the slots and the instances once per frame.
- `src/performance/vehiclePerformanceMetrics.ts` provides a dev-only bounded
  measurement harness for complete React Three Fiber render loops,
  VehicleSystem, simulation, generator, mesh, draw-call, and triangle samples.
  It records renderer statistics after rendering so they belong to the same
  sample as its VehicleSystem state.
  Its post-VehicleSystem duration is an upper bound for rendering and later
  callbacks, not a GPU timing.
  It is controlled from the browser without a visible panel and does not update
  React or Zustand state.
- `src/traffic/vehicles/vehiclePath.ts` interpolates neighboring polyline
  tangents while sampling by distance, avoiding heading jumps at curve samples
  and path transitions.
- `src/state/vehicleRoutingStore.ts` keeps two independent endpoint selections
  and calculated routes, but never per-frame vehicle data.
  `RoadEditorInput` selects a lane position for the active route slot only while
  the compact route control is in selection mode.
- `src/traffic/vehicles/vehicleSpawning.ts` creates immutable route snapshots
  and adds requested slot fleets to one simulation before its next fixed step.
  It applies the per-route selection limit and reports safe-spawn blocking.
- `src/traffic/vehicles/automaticTrafficGenerator.ts` is a pure traffic
  generation domain service.
  It owns a seeded pseudo-random route selection sequence, a deterministic 50/50
  Hatchback/Sedan selection, and a fixed simulation-time spawn schedule, then
  delegates legal routing and safe spawning to the existing route finder and
  VehicleSimulation.
  If an automatically selected type cannot fit at the selected entry, the
  generator tries the other registered type once with the same route and vehicle
  ID.
  It never forces an unsafe spawn.
  An explicit `vehicleTypeId` remains a compatibility override.
  Automatic entries and exits are selected only from lanes whose corresponding
  road endpoints have degree one by unique segment ID.
  Its runtime interval configuration preserves proportional scheduler progress
  without replacing the generator or resetting active vehicles.
  `VehicleSystem` owns its lifecycle and rebuilds it with the LaneGraph after a
  road network change.
- `src/state/vehicleDemoStore.ts` stores the typed automatic traffic intensity
  preference and its Low, Normal, and High interval definitions.
  It does not store per-frame vehicle data.
  `VehicleSystem` applies the preference to the domain generator while the
  fixed-step frame loop remains the only scheduler.
- Road geometry and topology changes reset the vehicle fleet and invalidate
  both calculated routes.
  The endpoints remain available so each route can be calculated again.
  Control-only and lane-movement edits reconcile the active simulation, and
  paint-only marking edits update crossing stops, see
  [Vehicle Routing](../features/vehicle-routing.md).

### Vehicle Types

- `src/traffic/vehicles/vehicleTypes.ts` owns the immutable registry of vehicle
  definitions used by the simulation.
- `VehicleTypeId` is the typed identifier for a registered type, and
  `VehicleTypeDefinition` contains its display name, category, and physical
  length, width, and height.
- Hatchback is the deterministic default type with dimensions `0.70 x 0.31 x
0.19`.
- Sedan is registered with dimensions `0.82 x 0.33 x 0.18`.
- `VehicleSimulation` resolves the selected definition once at spawn time and
  stores the stable `vehicleTypeId`, length, and width on every `Vehicle`.
  Collision, following, safe spawning, receiving-lane capacity, junction
  admission, and interpolation use those per-vehicle values.
- To add a future type, extend `VehicleTypeId` and add one frozen definition to
  `VEHICLE_TYPES`.
  Add no simulation subclass and do not change road, lane graph, routing, or
  rendering systems for the registration itself.
- Route fleet and automatic-generator requests may select a type explicitly.
  Callers without a selection use Hatchback.
  Legacy simulation-wide length and width options remain a documented
  compatibility fallback only when no type is selected.
- Manual route commands continue to use the default Hatchback and have no type
  selector.
  A future manual type selector should pass `vehicleTypeId` through the existing
  route-spawn request rather than infer a type in the renderer.

### Shared UI

- `src/components/BrandHeader/` contains the reusable project header.
- Component-specific visual styles are kept in the co-located CSS module.
- `src/components/Hud/` contains compact edge-panel presentation components.
  `HudPanel` isolates pointer and wheel input from the R3F scene.
  `editorToolRegistry.ts` provides the typed two-level editor catalogue.
  `ManagedHudPanel` is the shell of every movable and collapsible window.

### State Management

- `src/state/viewStore.ts` contains the typed Zustand store for scene readiness.
- `src/state/roadEditorStore.ts` owns the draft state, the road network, and the depots.
  Its history entries are `MapSnapshot` objects with both.
- `src/state/depotToolStore.ts` holds the transient depot tool state, and
  `depotActions.ts` derives the preview and applies the tool.
- `src/state/roadEditorHelpers.ts` contains pure preview, snapping, and magnet
  calculations used by the store actions.
- `src/state/hudStore.ts` stores only the selected HUD category, tool, and scene
  object and whether diagnostics and the traffic flow overlay are shown.
  It does not duplicate editor, routing, network, or simulation state.
- `src/state/trafficObjectSelection.ts` clears the selected road or intersection
  when a network change removes it.
- `src/state/hudWindowStore.ts` stores window positions and collapsed states per
  layout in the browser.
- `src/state/trafficStatisticsStore.ts` holds the latest statistics snapshot for
  the HUD and the traffic flow overlay.
- `src/gameplay/scenarioGoalStore.ts` holds the progress toward the
  [scenario goals](../features/scenario-goals.md); `scenarioGoals.ts` owns the
  rules.
- `vehicleRoutingStore` contains route UI state only.
  It does not own LaneGraph data or simulation state.
  The lane graph is rebuilt from the current `RoadNetwork` when required.

### Road Service

- `src/roadService/` owns the depot model, its fleet, its work zones, their
  placement rules, and the road access.
  It reads road geometry but does not change the road network, the lane graph, or
  the traffic.
- `src/scene/roadService/` renders depots, work zones, and the placement preview.
  `depotModelGeometry.ts` merges the building, border, storage, and planting into
  one shared geometry.
- See [Road Service Depot](../features/road-service-depot.md).

### Scenery

- `src/scenery/scenery.ts` owns the catalogue of static buildings, ground areas,
  plants, and street furniture with their categories and bounds.
  It does not depend on roads, traffic, or Three.js.
- The road editor store keeps the scenery of the current map beside the depots,
  so Undo, scenarios, and map files treat the map as one unit.
- `src/scene/scenery/` contains the models and renders them as instanced meshes
  with [levels of detail](./level-of-detail.md).
- `src/scenery/territory.ts` and `src/scenery/landscape.ts` connect scenery with
  roads: they protect buildings and calculate the greenery, which is not stored.
  `src/scenery/siteGround.ts` describes the asphalt and the walks of sites for the
  models and for the greenery. See [Adaptive Landscaping](../features/adaptive-landscaping.md).
- See [Scenarios](../features/scenarios.md) and
  [Map Files](../features/map-files.md#scenery).

### Asset Gallery

- `src/assetGallery/registry/` lists the models of the game as data.
  The previews reuse the models and renderers of `src/scene/`; nothing in the game
  depends on the gallery, except the address of its link.
- One canvas draws the pictures of all cards, also while a user changes one.
- See [Asset Gallery](../features/asset-gallery.md).

### Town Traffic

- `src/scenery/parking.ts` derives parking spaces from scenery.
- `src/traffic/parking/` connects them with the current lanes and owns the cars of
  a town.
  It does not depend on React or Three.js.
- `ScenarioTrafficDemandSession` requests the trips, `VehicleSimulation` moves the
  cars on the road, and the renderer draws the result of `getDisplayedVehicles`.
- See [Town traffic](../features/scenarios.md#town-traffic).

### Shared Values

- `src/shared/theme/colors.ts` centralizes the colors used by the 3D scene.
- `src/styles/tokens/tokens.json` is the DTCG source for UI design tokens.
- `design-tokens.mjs` validates the token source and generates
  `src/styles/tokens/tokens.css`.
- `src/styles/` contains generated CSS tokens, global reset, and base styles.

## Planned Boundaries

`src/persistence/` owns the file formats: `roadNetworkFile.ts` validates road
networks and `mapFile.ts` validates map files with a network or a scenario.
It does not depend on editor state.
See [Map Files](../features/map-files.md).
`src/gameplay/gameModeStore.ts` holds the active `ScenarioDefinition`; the scene
and the HUD read it from there instead of a fixed scenario.

Future worker communication and cloud persistence must be added as separate
modules.
Traffic simulation must remain independent from React and Three.js.
`src/traffic/vehicles/vehicleSimulationConstants.ts` owns shared simulation
defaults and numerical tolerances.
`vehicleSimulationTypes.ts` defines the public simulation options and metrics,
while `vehicleSimulationRuntime.ts` owns vehicle runtime state and spawn
factories.
`vehicleMotionPlanning.ts` owns pure following-gap, speed, and fixed-step
distance calculations used by the simulation orchestration.
`vehicleStepPlanning.ts` owns deterministic leader-chain step planning,
reaction delays, and render-state interpolation.
`vehicleRouteProgress.ts` owns route-relative lane progress and leader-distance
calculations.
`vehicleCollisionPlanning.ts` owns sampled physical-motion collision resolution
and immutable vehicle state transitions used during step planning.
`vehicleJunctionProgress.ts` derives coordinator state, approach paths, and
receiving-lane capacity without owning simulation orchestration.
