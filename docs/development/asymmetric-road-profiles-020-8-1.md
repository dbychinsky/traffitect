# Asymmetric Road Profiles 020.8.1

## Status

The 020.8.1a profile model is implemented.
The wider 020.8.1 feature remains incomplete.
Road networks accept asymmetric profiles internally, but the profiles are not
available for player construction or public import.
The 020.8.1b.4 road-section sidewalk and curb geometry checkpoint is complete.
The 020.8.1b.5 asymmetric multi-road junction geometry checkpoint is complete.
The 020.8.1b.6 development-only visual fixture checkpoint is complete.
The 020.8.1c.1 asymmetric physical lane generation checkpoint is complete.
The 020.8.1c.2 asymmetric junction lane connectivity checkpoint is complete.
The 020.8.1c.2.1 asymmetric junction trajectory corrections are complete.
The 020.8.1c.3 asymmetric road routing and vehicle simulation checkpoint is complete for the development fixtures only.
The 020.8.1d.1 asymmetric road network and persistence integration checkpoint is complete at the model level.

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

The marking builder generates no markings for an asymmetric section or for a
road join that includes an asymmetric profile.
Painting the lines of a balanced profile would place them off the pavement.
Marking configuration records, traffic signs, crosswalk overrides and signal
controllers of an asymmetric road are still validated and persisted.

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

- Asymmetric roads cannot be constructed or imported by players.
  No manual acceptance test of the player-facing workflow has been done.
- Transitions between unequal profiles and joins of two roads with different
  profiles are reported as unsupported.
- Compact multi-road junctions with an asymmetric profile are reported as
  unsupported.
- Road markings, pedestrian crossing signs, traffic signal heads and
  automatic traffic-control markings assume balanced pavement and are not
  adapted to asymmetric roads.
- The built scene draws no markings on asymmetric roads.
- A road removal that would leave an unsupported join is ignored without a
  message.
- Auxiliary right-turn lanes, mid-segment lane changes and traffic signal
  redesign are out of scope.

## Remaining work

The next checkpoint introduces the player-facing construction workflow: the
catalogue entries, orientation controls, preview and mobile and desktop
construction.
Markings, crossings, pedestrian signs and traffic signals must use the
asymmetric offsets consistently before the profiles are exposed.
The Lane Connector, traffic signs and signals need testing on asymmetric
roads, and the feature needs manual acceptance testing in the editor.
Transitions between unequal profiles are not planned yet.
