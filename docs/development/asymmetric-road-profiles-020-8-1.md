# Asymmetric Road Profiles 020.8.1

## Status

The 020.8.1a profile model is implemented.
The wider 020.8.1 feature remains incomplete.
Road networks accept asymmetric profiles.
The road editor offers them in development builds only, for manual acceptance.
Public production builds hide the construction tools and keep rejecting the
profiles on import.
The 020.8.1b.4 road-section sidewalk and curb geometry checkpoint is complete.
The 020.8.1b.5 asymmetric multi-road junction geometry checkpoint is complete.
The 020.8.1b.6 development-only visual fixture checkpoint is complete.
The 020.8.1c.1 asymmetric physical lane generation checkpoint is complete.
The 020.8.1c.2 asymmetric junction lane connectivity checkpoint is complete.
The 020.8.1c.2.1 asymmetric junction trajectory corrections are complete.
The 020.8.1c.3 asymmetric road routing and vehicle simulation checkpoint is complete for the development fixtures only.
The 020.8.1d.1 asymmetric road network and persistence integration checkpoint is complete at the model level.
The 020.8.1d.2 asymmetric road construction tools checkpoint is complete for development builds.
The 020.8.1d.7 mobile portrait and landscape browser acceptance checkpoint is
complete for Chromium device emulation.
The 020.8.1e.1 asymmetric longitudinal road-marking checkpoint is complete.
The 020.8.1e.2 asymmetric non-signalized traffic infrastructure checkpoint is
complete.
The development geometry page also displays signal placement on its asymmetric
T-junction for support inspection.
This fixture does not enable asymmetric signal installation in the editor.

## Profile model

`getRoadProfileDescriptor` in `src/roads/model.ts` describes the lane counts,
lane width, directional paved widths, total paved width, signed boundary offsets,
lane center offsets, direction mode and asymmetric orientation.
Road width lookup, lane graph offsets and longitudinal marking boundaries use
this descriptor.
The existing lane width is 0.625 world units.

The `AsymmetricRoadProfile` type defines four identifiers.
The first count is forward and the second is backward.

- `asymmetric-1-forward-2-backward`
- `asymmetric-2-forward-1-backward`
- `asymmetric-2-forward-3-backward`
- `asymmetric-3-forward-2-backward`

Since 020.8.1d.1, `RoadProfile` is the union of `StandardRoadProfile` (the five
profiles of the road editor) and `AsymmetricRoadProfile`, and
`RoadProfileDefinition` is an alias of `RoadProfile`.
Road network segments accept every `RoadProfile`; the editor catalogue and the
public JSON import still accept `StandardRoadProfile` values only.
The exhaustive reversal mapping exchanges the counts within each pair.
Reversing twice restores the original identifier.

## Reference path and offsets

The positive normal points right when looking from the segment start to its end.
For bidirectional profiles, the reference path is the boundary between the two
traffic directions.
The left boundary is negative backward lane width and the right boundary is
positive forward lane width.
Bidirectional lane center offsets are ordered from the outermost lane toward
the center in each direction.

Existing one-way profiles retain their centered reference path.
Their lane centers can lie on either side of the path even though all lanes
travel forward.
Their lane centers are ordered from right to left.
Existing profile identifiers, dimensions and offsets are unchanged.

## Road strip rendering

`createProfileRoadStripGeometry` creates a strip from the descriptor's signed
boundary offsets along a sampled path.
The committed road section renderer uses the same function for existing roads.
The same function renders asymmetric sections of a road network.
The four left and right offsets are -1.25 and 0.625, -0.625 and 1.25,
-1.875 and 1.25, and -1.25 and 1.875 world units respectively.

Tests cover the strip vertices on straight and sampled curved paths and compare
the existing profile strips with the previous centered strip implementation.
Asymmetric strips are validated before rendering or point containment queries.
The validator rejects non-finite coordinates, degenerate paths, intersecting
boundaries and inverted or degenerate strip triangles with explicit reasons.
It checks the sampled geometry and does not certify the unsampled analytic curve.

## Geometry implementation steps

- Pavement queries: section triangles now use signed profile boundaries.
  Isolated point-containment tests cover all four asymmetric profiles and the
  existing profiles on straight paths.
  Curved point-containment tests compare against rendered triangle interiors.
  Junction strip queries still depend on asymmetric profiles being enabled in
  network layouts.
- Curved road validation: implemented for sampled asymmetric strips.
- Road end caps: implemented for asymmetric boundaries.
  Their diameter is the descriptor's total paved width, and their center is
  offset from the reference path to the midpoint of the signed pavement edges.
  The local sampled endpoint tangent determines that lateral offset at both
  the start and end, including rotated and curved road paths.
  Rendered caps and pavement containment use the same cap dimensions and
  24-segment circle tessellation. Pavement containment includes caps only at
  unconnected endpoints; junction endpoints remain uncapped.
  Symmetric and one-way profiles retain their centered caps and existing
  dimensions.
- Sidewalks and curbs: implemented for asymmetric road sections.
  Section pavement contours use the descriptor's signed left and right
  boundaries, matching the rendered strip and point-containment geometry.
  The existing polygon union, dilation, difference and sidewalk corner
  smoothing pipeline builds the roadside bands from those contours.
  Rounded section ends reuse `getRoadEndCap` and its shared 24-segment circle
  tessellation; connected endpoints do not add a cap polygon.
  The existing curb width (0.08), curb height (0.07), sidewalk width (0.325)
  and sidewalk height (0.03) are unchanged.
  Sidewalks continue to replace curbs rather than adding a second band.
  Symmetric and one-way roadside geometry remains compatible.
- Junction geometry: implemented for asymmetric multi-road contours.
  Incident roads are oriented outward from their junction node.
  When an incident path reverses the segment direction, the left boundary is
  the negated original right boundary and the right boundary is the negated
  original left boundary.
  Road mouths, adjacent-edge intersections, and road-strip trim endpoints use
  those signed oriented boundaries rather than a symmetric half-width.
  Width-based trim limits use the sum of the absolute boundary offsets.
  Corner returns use the resulting mouth endpoints and preserve the existing
  arc, constrained-curve, rounded-contour, and validation pipeline.
  Four-way, T-junction, mixed-profile, rotated, angled, reversed and sampled
  curved fixtures are covered by production geometry tests.
  The focused junction suite contains 17 regression tests for boundary
  orientation, mouth continuity, triangulation, containment and invalid input.
  Existing symmetric, one-way, acute and compact junction behavior remains
  covered by the road geometry regression suite.
  Full Vitest validation passed: 121 files and 1,228 tests.
- Junction geometry fixtures: implemented through
  `createJunctionGeometryFromIncidentRoads`.
  This calls the production trimming, boundary construction, corner-return,
  contour validation and tessellation pipeline.
  `getIncidentRoads` feeds the same pipeline from a road network.
- Junction polygon consumers continue to use shared `RoadJunctionPolygon`
  points for rendering, pavement containment, and roadside union.
- Development visual fixtures: available at
  `http://localhost:5173/dev/asymmetric-geometry` while running `npm run dev`.
  The page is omitted from production builds and does not route fixtures
  through `RoadNetwork`, the editor, or import validation.
  It shows straight 1+2 and 2+3 profile pairs in both orientations, sampled
  curves, rounded road ends, asymmetric T-junctions, a mixed-profile four-way
  junction, and rotated/angled approaches.
  Fixture road strips, rounded caps, junction polygons, pavement containment,
  curbs, and sidewalks use production geometry builders.
  The cyan reference paths indicate geometry paths and are not lane markings.
  Automated fixture tests cover rendered strip widths, cap dimensions,
  junction mouth continuity, pavement containment, and finite roadside meshes.
  The visual page is an inspection aid, not acceptance of lane markings,
  traffic behavior, editing, import, persistence, or mobile construction.

## Physical lane generation (020.8.1c.1)

`createPhysicalSegmentLanes` in `src/traffic/lanes/laneGraph.ts` generates the
physical lanes of one road segment.
Its `PhysicalLaneSegment` input holds the segment ID, start and end node IDs, a
`RoadProfileDefinition`, the untrimmed reference path and the reference path
trimmed at junction approaches.
Because it accepts profile definitions, asymmetric profiles produce lanes
without entering `RoadNetwork`, the editor or JSON import.
`buildLaneGraph` uses the same function for network segments, then adds the
network `RoadProfile` and connectivity to form `Lane`, which extends
`PhysicalLane`.
Existing symmetric and one-way lanes are unchanged.

- Lane counts and offsets come from `getRoadProfileDescriptor`.
  Forward lane centers lie at `rightBoundaryOffset - (index + 0.5) * laneWidth`
  and backward lane centers at `leftBoundaryOffset + (index + 0.5) * laneWidth`,
  relative to the right-hand normal of the reference path.
  The lane width remains 0.625 world units.
- Center offsets for the four profiles:

    | Profile                           | Forward                | Backward                  |
    | --------------------------------- | ---------------------- | ------------------------- |
    | `asymmetric-1-forward-2-backward` | 0.3125                 | -0.9375, -0.3125          |
    | `asymmetric-2-forward-1-backward` | 0.9375, 0.3125         | -0.3125                   |
    | `asymmetric-2-forward-3-backward` | 0.9375, 0.3125         | -1.5625, -0.9375, -0.3125 |
    | `asymmetric-3-forward-2-backward` | 1.5625, 0.9375, 0.3125 | -0.9375, -0.3125          |

- Lane identity: `<segment id>:<direction>:<index>`.
  Forward lanes are listed before backward lanes.
  Index 0 is the outermost lane of its direction and indices increase toward
  the reference path.
  Forward lanes run from the start node to the end node; backward lanes run
  from the end node to the start node, with reversed centerlines.
  IDs depend only on the segment ID, direction and index.
- Centerlines offset every reference path point, so they follow straight and
  sampled curved sections.
  At trimmed junction approaches the lane endpoint is the offset point of the
  trimmed path end, and the existing tangent transition aligns the end
  tangent with the untrimmed path.
- A reversed asymmetric orientation (the reversed profile on the reversed path)
  produces the same directed centerlines.
- Fixture integration: `src/traffic/lanes/asymmetricFixtureLanes.ts` builds
  `PhysicalLaneSegment` inputs from fixture sections.
  A junction endpoint uses the fixture junction ID as its node ID; a free
  endpoint uses `<section id>:start` or `<section id>:end`.
  The white diagnostic centerlines on `/dev/asymmetric-geometry` now draw these
  generated lanes instead of display-only offsets.
- Tests: `src/traffic/lanes/asymmetricLanes.test.ts` covers lane counts,
  widths, offsets, IDs, ordering, travel direction, straight and curved
  centerlines, reversed orientation, rotated roads, trimmed approaches, fixture
  junction nodes and containment in the fixture pavement.
  It also compares `createPhysicalSegmentLanes` with `buildLaneGraph` for all
  existing symmetric and one-way profiles.

Limitations:

- No routing, vehicles, markings or traffic control use these lanes.
  Junction connectivity is described in the next section.
- The outer edge of an outermost lane coincides with the pavement boundary.
  The 24-segment end caps and the tangent transition at curved junction
  approaches cut that boundary by up to about 0.01 world units, so the
  containment test allows 0.04 world units of total width tolerance.

## Junction lane connectivity (020.8.1c.2)

`resolvePhysicalLaneConnectivity` in `src/traffic/lanes/laneGraph.ts` runs the
production connectivity and trajectory pipeline on `PhysicalLane` values.
Its `PhysicalLaneNetwork` input holds the lanes, the pavement layout used for
footprint validation, the IDs of multi-road junction nodes, the IDs of curved
segments and the lane movement configurations.
`buildLaneGraph` calls it for road networks, so network lanes and asymmetric
fixture lanes share one implementation.
`resolvePhysicalLaneConnections` in `src/traffic/lanes/laneConnectivity.ts`
provides the candidate and automatic connections for physical lanes;
`resolveLaneConnectivity` remains a wrapper for `Lane` values.
`getLaneEndTangent`, `getLaneStartTangent` and
`resolveLaneConnectionTrajectories` accept `PhysicalLane` values.

- Automatic assignment is unchanged.
  Movements are classified from the actual incoming lane end tangent and
  outgoing lane start tangent; U-turns and connections within one segment are
  not created.
  A right turn starts from incoming index 0 and enters outgoing index 0.
  A left turn starts from the highest incoming index and enters the highest
  outgoing index.
  A straight movement keeps the incoming index, capped by the outgoing lane
  count, so several incoming lanes may share one outgoing lane.
  One incoming lane may have several movements.
  Lane counts come from each directional lane group, so asymmetric profiles
  use their own forward and backward counts.
- Candidate connections are every directionally legal movement between lanes
  of different segments at a shared node.
  For vehicle-aware connections (at multi-road junction nodes or touching
  curved segments), only candidates with a footprint-safe trajectory remain.
- Effective connections come from the automatic connections and the movement
  configurations, as for network lanes.
  Custom and explicit configurations select only from the physically valid
  candidates; unavailable configurations and destinations are reported with
  the existing keys.
- Connection IDs are `<node id>:<source lane id>:<target lane id>:<movement>`
  and depend only on the lane IDs and the movement.
- Trajectories use the production cubic Bezier builder and pavement
  optimization.
  Each trajectory starts at the incoming lane end and ends at the outgoing lane
  start, aligned with both lane tangents.
  `isVehiclePathWithinPavement` with `LARGEST_VEHICLE_DIMENSIONS` validates the
  footprint with unchanged tolerances.
  An automatic connection without a valid trajectory remains assigned but has
  no trajectory and reports an `invalid-trajectory` or
  `unsafe-vehicle-footprint` issue.
- Fixture integration: `resolveAsymmetricFixtureLaneConnectivity` in
  `src/traffic/lanes/asymmetricFixtureLanes.ts` connects fixture lanes.
  Fixture junction IDs are the multi-road junction nodes, sections with more
  than two reference points are curved, the fixture is the pavement and no
  movement configurations are applied.

Fixture results:

| Fixture                 | Lanes | Candidates | Automatic | Trajectories | Rejected |
| ----------------------- | ----- | ---------- | --------- | ------------ | -------- |
| `asymmetric-t-junction` | 11    | 20         | 6         | 6            | 0        |
| `mixed-four-way`        | 14    | 36         | 12        | 12           | 0        |
| `angled-four-way`       | 16    | 48         | 16        | 16           | 0        |

Before the 020.8.1c.2.1 corrections these fixtures had 19, 33 and 46
candidates and 5, 10 and 16 trajectories (31 of 34 automatic connections).

Supported configurations covered by tests: all four asymmetric profiles,
T-junctions and four-way junctions, mixed symmetric, one-way and asymmetric
approaches, different incoming and outgoing lane counts, reversed road
orientations, rotated approaches and curved approaches.

Fixture controls on `/dev/asymmetric-geometry`:

- The "Show junction lane connections" checkbox shows or hides the
  connection trajectories; it is enabled by default.
- Straight, left and right trajectories use the `laneMovementStraight`,
  `laneMovementLeft` and `laneMovementRight` scene colour tokens, shown in
  the panel legend.
- Only effective connections with a validated trajectory are drawn; rejected
  connections and candidates are not drawn.
- Road textures, geometry and lane centerlines are unchanged; no vehicles are
  simulated.

Tests: `src/traffic/lanes/asymmetricConnectivity.test.ts` covers the automatic
policy, stable IDs, candidate generation, trajectory endpoints, tangents and
continuity, footprint containment, rejection diagnostics, movement
configurations and the compatibility of symmetric and one-way networks.
`src/scene/dev/AsymmetricGeometryFixturePage.test.tsx` covers the fixture
toggle and legend.

Limitations:

- A connection is rejected when no trajectory in the search space keeps the
  largest vehicle footprint on pavement.
  The "Trajectory corrections" section lists the search space.
  The fixtures have no such connection; tests reduce a junction polygon to
  confirm that unsafe connections still get an `unsafe-vehicle-footprint` or
  `invalid-trajectory` issue and no trajectory.
- There is no Lane Connector support, auxiliary turn lane, lane change,
  routing or vehicle movement for asymmetric profiles.

## Trajectory corrections (020.8.1c.2.1)

Three automatic connections were rejected in 020.8.1c.2.
Measurements of the actual lane endpoints, tangents and junction polygons
showed that none was geometrically impossible; the search in
`src/traffic/lanes/laneTrajectories.ts` could not express a valid path.

Root causes:

- `asymmetric-t-junction`, `t-west:forward:0 -> t-north:forward:0` (right
  turn, `unsafe-vehicle-footprint`): the lane endpoints are 3.18 units apart
  (2.26 along the incoming tangent, 2.24 sideways) and the turn is 87
  degrees.
  Cubic Bezier handles were limited to a third of the endpoint distance
  (1.06 units) times a factor of at most 1.
  Every such curve cut the rounded junction corner.
  Footprint-safe curves exist only with handles of about 1.5 units or more.
- `mixed-four-way`, `arm-4:forward:{0,1} -> arm-2:backward:{0,1}` (straight,
  `invalid-trajectory`): the curved asymmetric approach leaves its lanes
  about 1.4 units beside the incoming lane axis, over about 4.9 units of
  travel.
  Such a lateral shift needs an S-shaped path.
  The heading envelope allowed headings only between the incoming heading and
  the outgoing heading (plus 0.15 radians), so every S-shaped path was
  rejected before the footprint was checked.
  The footprint check accepted 46 and 49 of 49 sampled handle pairs.

Corrections, both limited to pavement-aware (vehicle-aware) connections:

- Handle factors 1.5, 2 and 3 are tried after all previous factor pairs.
- When a path is not valid under the previous heading envelope, the envelope
  also includes the heading of the chord between the lane endpoints, plus the
  same 0.15 radian tolerance.
  Self-intersection, tangent alignment (dot product of at least 0.96) and the
  maximum turn angle checks are unchanged.
- The new candidates are appended after the previous ones, and the first
  candidate inside the pavement is still selected.
  Comparing the trajectories before and after on all fixtures showed no
  change to an existing trajectory; only the three rejected connections and
  a few extra candidates were added.
  Connections that are not pavement-aware use the previous search.
- The footprint check, the largest vehicle dimensions and the tolerances are
  unchanged.

Effects on existing behavior:

- A network with a four-lane one-way approach, a one-lane one-way road and a
  two-lane one-way road (`laneTrajectories.test.ts`) now connects all five
  automatic connections.
  Before, one trajectory was built and four connections reported
  `invalid-trajectory`, because the lateral shifts needed S-shaped paths.
  Every new trajectory passes the footprint check.
- The acute three-road junction in `laneGraph.test.ts` now builds a
  contained trajectory for
  `center:east-road:forward:0:north-east-road:backward:0:left` instead of
  reporting `unsafe-vehicle-footprint`.

Tests: `asymmetricConnectivity.test.ts` covers the three connections and the
fixture counts, and checks that a reduced junction polygon still rejects
connections.
`laneTrajectories.test.ts` covers the heading envelope with synthetic lanes.

## Routing and vehicle simulation (020.8.1c.3)

Vehicles route and drive on the asymmetric development fixtures with the
production routing and simulation.
No fixture-only traffic engine exists.
The feature is limited to `/dev/asymmetric-geometry`; asymmetric profiles
remain unavailable for construction and import.

### Integration

- `Lane.roadProfile` now has the `RoadProfileDefinition` type of
  `PhysicalLane`, so a `LaneGraph` can hold lanes of asymmetric profiles.
  `createLaneGraphFromConnectivity` in `laneGraph.ts` builds the graph shape
  from physical lanes and their resolved connectivity; `buildLaneGraph` and
  the fixtures share it.
  No symmetric profile identifier replaces an asymmetric one.
- `createAsymmetricFixtureLaneGraph` in `asymmetricFixtureLanes.ts` combines
  all fixtures into one `LaneGraph` with 65 lanes, 34 effective connections and
  34 validated trajectories.
  Fixture section IDs are unique, so lane and node IDs do not collide.
- Junction right of way reads the road priority weight.
  `ROAD_PRIORITY_WEIGHTS` now covers asymmetric profiles and weighs every
  profile by its total lane count: 3 for the 1 + 2 and 2 + 1 profiles and 5
  for the 2 + 3 and 3 + 2 profiles.
  The weights of the supported profiles are unchanged.
- `createConnectionCoverageRoutes` in `src/traffic/routing/coverageRoutes.ts`
  builds the route plan from `findShortestRoute`.
  Each effective connection that has a validated trajectory gets one route from
  the start of its source lane to the end of its target lane.
  Lanes that no such route covers get a whole-lane route.
  The fixtures produce 60 routes: 34 connection routes and 26 lane routes.
  The order is deterministic (connection ID, then lane ID).
- `AutomaticTrafficGenerator` has an optional `routePlan`.
  It spawns the plan in order and wraps around.
  A route whose entry is occupied is skipped for this spawn and returns on the
  next lap, so the order never stalls.
  Without a plan, route selection is unchanged.
- `RoutePlanTrafficSession` in `src/traffic/vehicles/` owns one
  `VehicleSimulation` and one generator, and offers start, pause, resume,
  reset and advance.
  `createAsymmetricFixtureTraffic` creates it for the fixtures with at most
  12 active vehicles and one spawn every 1.5 simulated seconds.
- Rendering reuses the production vehicle models.
  `updateVehicleMeshes` moved from `VehicleSystem.tsx` to
  `src/scene/vehicles/vehicleMeshUpdates.ts` and is shared by both scenes.
  `AsymmetricGeometryFixtureTraffic.tsx` advances the session in `useFrame`
  without React state per vehicle.

### Routing behavior

- Routes use only effective connections that have a validated trajectory.
  `findShortestRoute` skips a connection without a trajectory or with a
  trajectory issue, and `VehicleSimulation.spawn` rejects a route over such a
  connection.
- Route selection stays deterministic.
- Tests cover all four asymmetric profiles, unequal directional lane counts,
  mixed-profile intersections, straight, left and right movements, several
  incoming lanes sharing a receiving lane, both asymmetric orientations and
  the curved approach of the angled junction.

### Simulation behavior

Vehicles use the existing fixed step, acceleration and braking, following
gaps, junction admission, conflict handling, yielding and deadlock
diagnostics.
Vehicles are never teleported, removed or admitted around the junction
coordinator.
A 200 simulated second run with the default seed and the default fixed step
(1/60 s) gave:

| Result                                            | Value       |
| ------------------------------------------------- | ----------- |
| Vehicles spawned                                  | 133         |
| Vehicles that reached their destination           | 127         |
| Vehicles still driving                            | 6           |
| Effective connections driven                      | 34 of 34    |
| Lanes driven                                      | 65 of 65    |
| Physical vehicle overlaps                         | 0           |
| Largest distance between two consecutive steps    | 0.0333      |
| Largest distance from the lane or trajectory path | below 1e-14 |
| Deadlocked vehicles                               | 0           |

Per junction, the run drove 6 of 6 connections on the asymmetric T-junction,
12 of 12 on the mixed-profile four-way junction (including the two straight
movements that 020.8.1c.2 rejected) and 16 of 16 on the angled four-way
junction.
Every vehicle body stayed on the paved surface of its fixture after its rear
cleared the start of its first lane.

Concurrent traffic: tests spawn one vehicle on every approach lane of each
junction so that all arrive together, and one vehicle on every source lane of
each shared receiving lane.
All vehicles complete, no bodies overlap and no deadlock is reported.
Conflicting movements wait for each other.

### Fixture controls

`/dev/asymmetric-geometry` has a "Traffic" group in the panel:

- "Start traffic" starts spawning and moving vehicles.
- "Pause" and "Resume" freeze and continue vehicles and spawning from the
  exact paused state.
- "Reset traffic" removes every vehicle and restores the seeded route order.
  Traffic starts again with "Start traffic".
- The panel shows the active vehicle count, the completed vehicle count and
  the number of routes in the plan.
  The counts refresh every 250 ms.

The lane and connection diagnostic overlays stay available.

### Supported movements

All 34 automatic connections: straight, left and right movements between
lanes of the four asymmetric profiles, the one-way profile and the balanced
two-lane and four-lane profiles, on straight, rotated and curved approaches.
Vehicles also drive both directions of every standalone straight and curved
asymmetric road.

### Safety verification

Existing geometry validation, trajectory validation and simulation safety
checks are unchanged.
`asymmetricFixtureTraffic.test.ts` audits every fixed step for overlapping
vehicle bodies, checks the distance of every vehicle from its lane or
trajectory path, checks step-to-step jumps, and checks the vehicle footprint
against the fixture pavement.
`routePlanTrafficSession.test.ts` covers start, pause, resume and reset,
determinism and a symmetric and one-way network.
`coverageRoutes.test.ts` covers the route plan and the exclusion of an
invalid trajectory.
`automaticTrafficGenerator.test.ts` covers the route plan option.

### Limitations

- Traffic runs only on the development fixtures.
  Fixtures are separate roads, so vehicles do not drive from one fixture to
  another.
- A new vehicle starts on the first lane with its center at the lane start, as
  in every network, so its rear can overhang an end of the road without a cap
  for a moment.
- Fixtures have no traffic signs, signals, crosswalks, markings or lane
  movement configurations.
- The fixture session is limited to 12 active vehicles for visual inspection.
  Performance with larger fleets was not measured.
- Mid-segment lane changes, profile transitions, auxiliary turn lanes, the
  production vehicle HUD and player construction are not implemented.

## Road network and persistence integration (020.8.1d.1)

Asymmetric profiles are supported internal road network profiles.
The checkpoint changes no player-facing behavior: the road catalogue offers no
asymmetric entry, the toolbar has no orientation control, and the public JSON
import rejects the profiles.
The 020.8.1d.2 checkpoint exposes them in development builds.

### Profile handling

- `RoadProfile` now includes the four asymmetric identifiers.
  `StandardRoadProfile` names the five profiles of the road editor.
  `RoadProfileDefinition` is an alias of `RoadProfile`; no second profile
  configuration exists.
- `getRoadProfileDescriptor` stays the only source of lane counts and offsets.
  `getRoadProfileLaneCount` reads one direction of it and replaces the lane
  count tables that marking configuration and JSON parsing kept for
  themselves.
  `getRoadMaximumPavementOffset` returns the distance to the farther pavement
  edge, which equals half the paved width for balanced profiles; road snapping
  and longitudinal marking placement use it.
- `isAsymmetricRoadProfile` and `orientRoadProfile` identify asymmetric
  profiles and read them against the segment direction.
- `isWideRoadProfile` stays true only for the two four-lane profiles, so a
  five-lane asymmetric profile is never wide.
- `getRoadProfileWithDirection` returns an asymmetric profile unchanged.
  An asymmetric profile has no one-way variant, so the one-way toggle can
  neither convert it to a balanced profile nor create an asymmetric one-way
  profile.

### Orientation

The forward direction of a profile follows the segment from its start node to
its end node.
Segment splitting, road continuation, deletion and Undo keep `startNodeId`,
`endNodeId` and `profile` unchanged, so the orientation of every piece stays
the one of the original segment.
A segment that runs against another one reads as the reversed profile.
For a join of two roads at a node, `createRoadJoin` reads both profiles in the
direction of travel with `orientRoadProfile`.
A road of `asymmetric-2-forward-3-backward` that ends at a node continues
without a transition into a road of `asymmetric-3-forward-2-backward` that
also ends there, because a traveller sees the same profile on both.
The same identifier in opposite orientations is a profile change.
The comparison does not change for balanced and one-way profiles.

### Geometry, lanes and routing

The production pipeline already handled the signed offsets:
`createRoadRenderLayout` uses `getIncidentRoads`, which orients the signed
boundaries from the node, and `buildLaneGraph` creates physical lanes,
effective connections and validated trajectories through the functions that
the fixtures verified.
No separate production and fixture algorithms exist.
Production networks of the fixture profiles give the same results as the
fixtures: 6 connections at the T-junction, 12 at the mixed-profile four-way
intersection and 16 at the angled four-way intersection, all with validated
trajectories.
The built scene draws the strip of an equal-profile road join with
`createProfileRoadStripGeometry`, and the roadside geometry builds the join
pavement from the signed offsets.
Crosswalk stripes span the signed pavement boundaries.

### Unsupported geometry

`findRoadProfileSupportIssues` in `src/roads/roadProfileSupport.ts` returns no
issue for a network without asymmetric profiles.
Otherwise it reports:

- `unsupported-profile-transition`: two roads of different profiles meet at a
  node where only two roads meet, and one of the profiles is asymmetric.
  Smooth transitions between unequal profiles are not implemented.
- `invalid-road-strip`: the strip of an asymmetric road or of a road join is
  degenerate, inverted or self-intersecting, for example in a hairpin curve.
- `invalid-junction`: a junction of three or more roads that touches an
  asymmetric profile has no contour, is compact, or has no opening for one of
  its roads.

Junctions of three or more roads accept any mix of profiles that has a valid
contour; the fixtures verified such mixes.
The issues are used at three places and each rejects the whole change:

- `validateRoadConstruction` returns the preview reason
  `unsupported-profile-geometry` and the road editor does not commit the road.
- A road removal that would leave an issue does not change the network or the
  Undo history.
- The development JSON import throws the message of the first issue.

### Persistence

`parseRoadNetworkJson(json, options)` accepts the asymmetric identifiers only
with `allowAsymmetricProfiles: true`.
The public import buttons do not pass the option, so they reject the
identifiers with an explicit message until the editor supports the profiles.
An unknown identifier is rejected in both modes.
The exported JSON stores the profile identifier as before, so the orientation
survives a round trip.
Imported networks with asymmetric profiles must pass
`findRoadProfileSupportIssues`.
Lane movement, lane placement and longitudinal marking records are validated
against the lane counts of the descriptor.
Files saved before this checkpoint have no asymmetric profile and parse
unchanged.
Lane and connection identifiers come from the segment ID, the travel direction
and the lane index, so they are identical after a reload.

### Road markings

The 020.8.1e.1 marking builder generates US longitudinal lane dividers,
opposing-direction dividers, and road edges for all four asymmetric profiles.
It reads directional lane counts and pavement boundaries from
`getRoadProfileDescriptor`; edge lines follow the actual signed pavement edges.
The existing regional profile presentation supplies colors and patterns.
Curved paths use the shared offset and clipping pipeline, including junction,
crosswalk, STOP, and YIELD termination.
The existing longitudinal marking editor, persisted overrides, splitting, Undo,
Redo, export, and import support asymmetric road lines.
Unequal profile transitions are still unsupported, and the construction
development gate remains enabled.

### Tests

- `src/roads/asymmetricNetwork.test.ts`: profile helpers, straight and curved
  roads of all four profiles, orientation, splitting, deletion, junction
  contours, roadside geometry, joins of two roads, unsupported geometry and
  markings, on networks built with `addRoadSegment`, `addCurvedRoadSegment`,
  `insertRoadSegment` and `insertCurvedRoadSegment`.
- `src/traffic/vehicles/asymmetricNetworkTraffic.test.ts`: physical lanes,
  validated connections, stable identifiers, 120 simulated seconds of the
  coverage route plan with the production simulation (every lane and connection
  driven, no overlap, no deadlock, bodies on the pavement) and single-vehicle
  route completion for every connection.
- `src/state/asymmetricNetworkEditing.test.ts`: construction, Undo and Redo,
  splitting, deletion and atomic rejection in the editor store.
- `src/state/asymmetricNetworkPersistence.test.ts`: import gate, round trips,
  orientation, stable identifiers and rejected input.
- `src/roads/asymmetricNetwork.fixture.ts` builds the test networks through the
  production network operations.

### Limitations

- Asymmetric roads cannot be constructed or imported by players in a public
  build; development builds expose them (020.8.1d.2).
- Transitions between unequal profiles and joins of two roads with different
  profiles are reported as unsupported.
- Compact multi-road junctions with an asymmetric profile are reported as
  unsupported.
- Pedestrian crossing signs, traffic signal heads, and signal admission are
  still not adapted to asymmetric roads.
- Mixed-profile junction interiors do not generate profile-transition
  markings when either side is asymmetric; each road approach clips its own
  longitudinal lines at the junction boundary.
- A road removal that would leave an unsupported join leaves the network
  unchanged; since 020.8.1d.2 the editor shows the reason.
- Auxiliary right-turn lanes, mid-segment lane changes and traffic signal
  redesign are out of scope.

## Asymmetric road construction tools (020.8.1d.2)

The existing road editor exposes the four asymmetric profiles in development
builds so that they can be accepted manually.
Construction, preview, snapping, splitting, removal, Undo and Redo, export and
import use the production road network, geometry, routing and simulation.
No separate construction path exists.

### Availability

`isAsymmetricRoadToolsEnabled` in `src/config/asymmetricRoadFeature.ts` returns
`import.meta.env.DEV`.
It gates two things:

- the two catalogue entries (`getHudTools` omits them otherwise), and
- the `allowAsymmetricProfiles` option of the Paste network JSON button.

A production build shows neither the tools nor accepts asymmetric JSON.
The gate stays until the infrastructure compatibility checkpoint (020.8.1e) is
complete.
The export (`Copy network` in the Network JSON tools, or
`traffitect.exportNetwork()` in the console) writes asymmetric profile
identifiers unchanged.

### Where the tools are

Both HUD layouts read the same registry (`editorToolRegistry.ts`), the same
catalogue component (`ToolCatalogue.tsx`) and the same settings component
(`ToolSettings.tsx`), so the desktop and mobile behavior is identical and no
construction state is duplicated.

- **Road catalogue**: Roads category, after "Four-lane":
  "Three-lane 1+2" (`road-asymmetric-three-lane`) and "Five-lane 2+3"
  (`road-asymmetric-five-lane`).
  The card icon shows the selected orientation: right-pointing arrows below the
  center line are the forward lanes and left-pointing arrows above it are the
  backward lanes.
- **Road settings**: while an asymmetric profile is selected, the panel shows
  the lane counts ("Forward 1 · Backward 2") and the "Reverse asymmetry"
  button.
  The button switches 1+2 with 2+1 and 2+3 with 3+2 through
  `reverseSelectedRoadAsymmetry`, which uses `reverseAsymmetricRoadProfile`.
  Its icon shows the new orientation at once.
- The "One-way road" button is disabled and `toggleOneWayRoad` does nothing for
  an asymmetric profile.
  The profile never becomes balanced or one-way.
- Straight and curved construction are available for both families.

### Orientation

The orientation is read along the construction direction, from the start point
to the end point of a segment.
"Forward 1" means one lane on the right-hand side of a traveller who goes from
the start to the end, and "Backward 2" means two lanes on the left-hand side.
Reverse the orientation, or build the road in the opposite direction, to put the
extra lanes on the other side.
Reversing the orientation changes only the selected profile and the draft in
progress.
Committed roads are never changed.
A draft in progress is revalidated, so a reversal that would join unequal
profiles shows the rejection immediately.
Switching between the two families keeps the chosen orientation.
Switching between straight and curved construction keeps the profile.

### Preview

The preview strip is built from the production signed pavement offsets:

- `createPreviewRoadStripGeometry` uses `createProfileRoadStripGeometry` for
  asymmetric profiles and the unchanged symmetric strip for all others.
- The rounded end caps use `getRoadEndCap`, so their center is the center of the
  signed pavement and not the reference path.
- The draft start marker, connection marker and snapping marker use
  `getRoadMaximumPavementOffset`, which equals half the paved width for balanced
  profiles.
- A strip that cannot be built, for example a hairpin curve, is not drawn; the
  editor rejects the same geometry on commit.
- The preview never changes existing roads.
  The preview and committed scene share the profile-aware longitudinal marking
  builder.

### Rejected construction and removal

`RoadEditNotice` shows a concise reason at the bottom of the screen on desktop
and above the construction actions on mobile.
`describeRoadPreviewRejection` and `describeRoadRemovalRejection` in
`src/state/roadEditMessages.ts` hold the wording.

| Reason                         | Message                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `duplicate-segment`            | These points are already joined by a road.                                                    |
| `invalid-node`                 | The road cannot start or end at this point.                                                   |
| `invalid-route`                | Vehicles could not drive along this road.                                                     |
| `same-road-segment`            | A curve cannot start and end on the same road section.                                        |
| `unsupported-profile-geometry` | Unsupported geometry: unequal road profiles cannot be joined here, or the curve is too tight. |
| `unsupported-infrastructure`   | Traffic signals are not supported at junctions with asymmetric roads yet.                     |
| `zero-length-segment`          | The road is too short.                                                                        |

A preview that is rejected uses the existing invalid preview color.
A removal that would leave an unsupported join (`unsupported-profile-transition`,
`invalid-road-strip` or `invalid-junction`) leaves the network and the Undo
history unchanged and shows the matching message for six seconds
(`roadEditNotice` in `roadEditorStore.ts`).

`invalid-route` is an existing rule: every lane of a new road must be able to
reach or be reached from the connected network.
Some junction combinations leave one lane without a connection, for example a
five-lane branch that meets a three-lane road.
They are rejected for both orientations of the branch; try the other family or
the other orientation of the through road.
Roads of different profiles that meet in a two-road join are rejected on
purpose: there are no automatic profile transitions.
Build the through road first and add the branches afterwards; a branch splits
the through road and the junction accepts mixed profiles.

### Infrastructure guards

Markings, signs and signals on asymmetric roads belong to 020.8.1e.
The tools stay available for unaffected standard roads.
For asymmetric roads the editor refuses or hides what would be misplaced:

- The lane lines tool supports asymmetric longitudinal line selection and
  overrides through the existing profile-aware line identities.
- Traffic signals cannot be created or enabled at a junction with an asymmetric
  road (`generateAndEnableTrafficSignals` and `saveController` return an error).
  `validateRoadConstruction` rejects an asymmetric road that would join a
  signalized junction (`unsupported-infrastructure`), and the development import
  rejects an enabled controller at such a junction.
- Pedestrian crossing signs are not built for a crosswalk on an asymmetric
  segment, because their position uses the balanced pavement edge.
- Crosswalk stripes, STOP and YIELD signs, stop lines, pavement words and
  lane-use control signs derive their positions from the physical lanes or the
  signed boundaries and are not guarded.
  Only automated tests from 020.8.1d.1 cover them; their appearance on
  asymmetric roads has not been reviewed visually and belongs to 020.8.1e.
- The Lane Connector and approach priority tools keep working because they edit
  lane connections and rules.

### Manual acceptance

Run `npm run dev` and open the printed URL.

1. Select **Roads** in the tool rail.
   The catalogue lists "Three-lane 1+2" and "Five-lane 2+3" after "Four-lane".
2. Select "Three-lane 1+2".
   Road settings shows "Forward 1 · Backward 2" and the "Reverse asymmetry"
   button; the One-way button is disabled.
3. Click the start point, move the pointer and check the preview, then click the
   end point to build the road.
   Reverse the orientation with the button and build a second road next to it.
   The extra lane lies on the other side of the center.
4. Select "Curved construction" and build a curved asymmetric road with three
   clicks (start, curve direction, end).
   The orientation stays the same.
5. Select "Two-lane" and start a road at the end of an asymmetric road.
   The preview turns red and the message "Unsupported geometry…" appears.
   Press `Escape`.
6. Cross an asymmetric road with a two-lane road to create a T- or X-junction.
   Select "Remove road section" and remove a section next to a junction that
   joins unequal profiles to see the removal message.
   Use Undo and Redo in the History panel.
7. Open the Traffic window, switch to automatic traffic and check that vehicles
   drive on the asymmetric roads and through the junction.
8. Open the JSON tools in the top bar and press "Copy network".
   Reload the page, open the JSON tools again, press "Paste network JSON",
   paste and load the network.
   Profiles, orientation and routing are restored.
9. On a narrow window (390 by 844 or 844 by 390) repeat steps 1 to 4 with the
   mobile controls: select the road in the Roads catalogue, open the tool
   settings with the gear button, and use "Set start" and "Build road".

### Tests

- `src/components/Hud/asymmetricRoadTools.test.tsx`: catalogue entries,
  orientation resolution, icons, the production gate, desktop and mobile
  controls, rejection notice and the development import.
- `src/state/asymmetricRoadTools.test.ts`: reversal, one-way restriction,
  straight and curved switching, preview and committed profile consistency,
  continuation, splitting, mixed-profile junctions with vehicles, removal
  notices, Undo and Redo, export and import, and the infrastructure guards.
- `src/scene/roads/roadPreviewGeometry.test.ts`: signed pavement offsets of the
  preview, orientation, consistency with the committed strip, unchanged
  balanced strips and the hairpin case.

### Limitations

- The tools are available in development builds only.
- Asymmetric roads show US longitudinal lane, opposing-direction, and edge
  markings. Other infrastructure restrictions remain as listed above.
- Pedestrian crossing signs and signal heads are not supported on asymmetric
  roads (see the guards above).
- Roads of different profiles cannot be joined in a two-road join and no
  automatic transition exists.
- Lane connectivity can leave a lane without a connection in some mixed
  junctions; the editor rejects those roads as `invalid-route`.
- The preview does not draw a strip for an asymmetric hairpin.
- The visual check of the preview was done in a desktop browser window of about
  1264 by 543 pixels.
  Mobile touch construction is covered by the shared components and automated
  tests; it has not been repeated on a physical device.

## Historical manual browser acceptance (020.8.1d.3)

Manual browser acceptance was run on 2026-12-03 against the actual game editor
at the Vite URL `http://localhost:5176/`.
The development server selected port 5176 because ports 5173 through 5175 were
already in use.
All road additions used Roads catalogue buttons followed by real Canvas mouse
input.
Orientation changes used the "Reverse asymmetry" control.
The development-only `window.traffitect.exportNetwork()` was used only to read
the resulting network and confirm profiles; it did not create or modify roads.
The geometry fixture page was not used.

The manually executed browser acceptance script is recorded in
[`asymmetric-road-browser-acceptance-020-8-1d-3.md`](./asymmetric-road-browser-acceptance-020-8-1d-3.md).
Representative screenshots are in
[`development/images`](./images/) and are linked from that record.
The 1+2 preview and committed road screenshots were reviewed visually.
The preview shows rounded ends and the committed scene shows the resulting
pavement; no gap, wedge, overlap or change to an existing road was observed in
that pair.
The curved-road preview was also visually reviewed, but its committed geometry
was not captured for comparison.
The screenshots do not establish numeric pavement-width accuracy or vehicle
safety.

| ID  | Result  | Browser result                                                                                                                                                        |
| --- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01 | PASS    | Built 1+2; export reported `asymmetric-1-forward-2-backward`. Preview and committed screenshots reviewed.                                                             |
| A02 | BLOCKED | Reversed asymmetry and built 2+1; export reported `asymmetric-2-forward-1-backward`. Committed geometry was not captured for comparison.                              |
| A03 | BLOCKED | Built 2+3; export reported `asymmetric-3-forward-2-backward`. Committed geometry was not captured for comparison.                                                     |
| A04 | BLOCKED | Reversed asymmetry and built 3+2; export reported `asymmetric-2-forward-3-backward`. Committed geometry was not captured for comparison.                              |
| A05 | BLOCKED | Curved 1+2 was previewed and committed, but committed curvature was not visually compared with the preview.                                                           |
| A06 | NOT RUN | Continuing an existing asymmetric road was not tested.                                                                                                                |
| A07 | NOT RUN | Continuing from the opposite endpoint was not tested.                                                                                                                 |
| A08 | NOT RUN | A mixed-profile T-junction was not constructed.                                                                                                                       |
| A09 | NOT RUN | A mixed-profile four-way intersection was not constructed.                                                                                                            |
| A10 | BLOCKED | Automatic traffic was started through Traffic; the isolated test network had 0 active vehicles after 5 seconds, so movement and junction behavior were not exercised. |
| A11 | PASS    | Undo reduced the network from 4 to 3 segments; Redo restored it to 4.                                                                                                 |
| A12 | PASS    | Exported JSON was entered through the Paste network JSON control and loaded; all 6 segment profiles survived the round trip.                                          |
| A13 | PASS    | Attempting a two-lane road at an asymmetric endpoint left the segment count unchanged and displayed the documented unsupported-geometry message.                      |
| A14 | NOT RUN | Road removal and its rejection feedback were not tested.                                                                                                              |
| A15 | NOT RUN | Mobile portrait construction was not tested.                                                                                                                          |
| A16 | NOT RUN | Mobile landscape construction was not tested.                                                                                                                         |
| A17 | PASS    | A standard one-way two-lane road was built separately and exported as `one-way-two-lane`.                                                                             |

No browser runtime errors were observed.
The browser reported the existing warning
`THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.`
No defect was confirmed, so no production fix or regression test was added.
Traffic traversal, mixed-profile junctions, removal behavior and mobile touch
construction remain unaccepted by this browser run.

## Automated browser acceptance (020.8.1d.6)

The automated desktop acceptance matrix is recorded in
[`asymmetric-road-browser-acceptance-020-8-1d-3.md`](./asymmetric-road-browser-acceptance-020-8-1d-3.md).
At checkpoint `020.8.1d.6`, all 20 desktop scenarios passed: the 14 road
construction scenarios and six A10 automatic traffic scenarios.

The A10 suite exercises the actual editor with catalogue controls and Canvas
pointer input on straight asymmetric roads in both orientations, a curve, a
mixed-profile T-junction, and a mixed-profile four-way intersection.
Detached development-only snapshots and report attachments record traffic
progress, junction activity, sampled conflict occupancy, and post-spawn drain.
The browser suite passed its bounded drain checks with every spawned route
completed and no reported deadlocked vehicle.
Existing fixed-step tests independently cover route traversal, pavement
containment, collision avoidance, simultaneous arrivals, and conflicting
movement waits.
Browser snapshots do not establish collision safety between samples.

No browser runtime errors were observed.
Vite reported the existing warning
`THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.`
No production defect was reproduced, so no production fix was required.

## Mobile browser acceptance (020.8.1d.7)

The mobile browser acceptance matrix is recorded in
[`asymmetric-road-browser-acceptance-020-8-1d-3.md`](./asymmetric-road-browser-acceptance-020-8-1d-3.md).
The `chromium-mobile-portrait` and `chromium-mobile-landscape` Playwright
projects each passed all eight scenarios.
The suite exercised all four asymmetric profiles through real emulated touch,
curved preview and cancellation, road continuation, a mixed-profile
T-junction, Undo/Redo, unsupported-transition feedback, mobile camera
interaction, orientation changes during an active draft, and automatic traffic.
No production defect was reproduced, so no production fix was needed.

This acceptance covers Chromium emulation only; physical Android and iOS devices
were not tested.

## Asymmetric longitudinal markings (020.8.1e.1)

The renderer uses `getRoadProfileDescriptor` through
`getLongitudinalMarkingBoundaries` to resolve the divider and actual signed
pavement-edge offsets.
Opposing-direction dividers follow the reference path, same-direction lane
dividers follow adjacent lane boundaries, and edge lines use the US regional
profile colors and patterns.
All lines use the existing sampled-path geometry and clipping rules, including
curves, junction boundaries, crosswalks, and STOP or YIELD limits.

The existing line-selection tool, semantic overrides, history, JSON
serialization, and segment-split remapping remain in use.
Construction preview markings use the same rendered marking builder as
committed roads and do not mutate existing segments.
Tests cover all four profiles, signed edge placement, curved paths, selection,
editing, persistence, splitting, and existing symmetric and one-way profiles.

The desktop Playwright A18 scenario constructs an asymmetric road through the
editor, captures preview and committed screenshots in the HTML report, edits
the opposing-direction divider, and exercises Undo and Redo.
The checked-in screenshots were inspected; they show matching lane and edge
marking geometry before and after commit.

![Asymmetric longitudinal markings in the construction preview](./images/asymmetric-markings-A18-preview.png)

![Committed asymmetric longitudinal markings](./images/asymmetric-markings-A18-committed.png)

The development construction gate remains enabled.
Signal heads, signal admission, and asymmetric profile transitions remain
unsupported.

## Non-signalized infrastructure (020.8.1e.2)

The existing physical lane graph and signed road-profile descriptor now drive
the pedestrian warning-sign placements for both junction and manually placed
crossings.
Signs use the actual signed pavement edge for their direction rather than half
of the total road width.
Automatic and manual crosswalk geometry continues to use physical lane
endpoints, and the existing clipping pipeline removes longitudinal paint under
crossing stripes.

STOP and YIELD signs, their automatic control markings, stop-distance
calculation, and directional approach ownership use the incoming physical lanes
of each approach.
Control markings span only those lanes and derive their bounds from lane edges.
Lane-use arrows and pavement words remain lane-owned; automatic roadside
lane-use signs use effective lane connections and physical lane ordering rather
than total pavement width.
Existing overrides, restore-automatic behavior, network persistence, history,
and segment ownership continue through the shared configuration pipeline.

The desktop Playwright scenarios A19, A20, and A21 use the editor controls and
Canvas interactions to place crossings and signs, edit lane-use arrow
visibility, and exercise Undo/Redo.
Mobile A19 verifies crosswalk placement and Undo/Redo in portrait and landscape.
The checked-in screenshots were visually inspected:

![Asymmetric pedestrian crossing and warning signs](./images/asymmetric-signs-A19-crosswalk.png)

![Asymmetric STOP sign at an asymmetric T-junction](./images/asymmetric-signs-A20-stop.png)

![Asymmetric YIELD sign at an asymmetric T-junction](./images/asymmetric-signs-A20-yield.png)

![Lane-use arrow editing on an asymmetric approach](./images/asymmetric-signs-A21-lane-use.png)

The development construction gate remains enabled.
Signal heads, signal poles, and signal admission are not part of this
checkpoint.
Unequal profile transitions and transition markings inside mixed-profile
junctions remain unsupported.
Physical Android and iOS devices were not tested.

## Remaining work

The next checkpoint, 020.8.1e.3, has not been started.
