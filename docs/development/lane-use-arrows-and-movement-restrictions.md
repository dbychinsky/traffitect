# Lane-use Arrows and Movement Restrictions

## Scope

Lane-use configuration controls the legal movements from one incoming lane at
a junction.
The feature supports straight, left, right, straight-left, straight-right,
left-right, and straight-left-right combinations in the US marking
presentation.

The feature does not add lane changing, manual connection editing, traffic
lights, new road profiles, or U-turn movements.

## Semantic Movement Configuration

`RoadMarkingConfiguration.laneMovements` persists semantic configuration.
Each owner records its segment, junction endpoint, incoming direction, and
lane index.
It never stores mesh IDs, world-space positions, or derived lane geometry.

A configuration is either:

- `automatic`, which retains the existing automatic lane assignment
- `custom`, which stores a non-empty set of left, straight, and right
  permissions

Arrow visibility is independent from the policy.
Hiding an arrow does not restore automatic movements or otherwise change
traffic behavior.

The configuration is pruned when its owner no longer exists.
Segment splitting retains configurations at the original start and end
junction approaches by remapping them to the corresponding replacement
segment.

## Lane Graph Integration

`laneConnectivity.ts` now distinguishes directionally valid candidate pairs
from the existing automatic lane assignment.
`buildLaneGraph()` builds trajectories for candidate connections and uses only
safe candidates for a custom configuration.

The effective lane graph contains:

- automatic connections for unconfigured lanes
- safe candidate connections matching the custom movement set

Routing, automatic traffic, junction admission, courtesy, and simulation use
only effective connections.
Prohibited movements are therefore unavailable before any route is chosen.

The graph retains candidate, automatic, excluded, and unavailable-owner
diagnostics for editor and development inspection.

## Arrow Presentation

The US standard maps supported effective movement combinations to existing
lane-use arrow designs.
Arrows are placed along the incoming lane and remain clear of the junction,
crosswalk, and traffic-control marking.
The STOP-line clearance is measured from the upstream paint edge, its
`stopDistance`, not from the junction-side edge.

An arrow is rendered only when its configuration is visible, its lane has a
safe effective movement set, and the standard provides a presentation for that
set.
This keeps paint derived from traffic semantics rather than acting as a second
source of truth.

US R3-8 and eligible R3-7 roadside signs are derived separately from the same
effective connections. Their visibility override is presentation-only and is
not read by `buildLaneGraph`, routing, or simulation. See
[`Junction Traffic Signs`](../features/traffic-signs.md) and
[`Lane-use Control Signs 019.10`](./lane-use-control-signs-019-10.md) for
eligibility and placement limitations.

## Editor and HUD

The Markings catalogue provides the "Lane-use arrows" tool.
Select an incoming lane near a junction to reveal its safe movement choices.

The compact panel lets the player:

- enable or disable available left, straight, and right movements
- restore the automatic assignment
- show or hide the derived arrow

The final effective movement cannot be disabled.
Unavailable movements are disabled in the panel.

## Routing and Active Vehicles

Lane-use edits rebuild the effective graph without resetting active traffic.
Vehicles on a lane are revalidated from their exact current lane position.
They receive a new legal route when one exists.
If no legal continuation exists, they remain paused in place.

A vehicle already inside an admitted junction connection retains that physical
connection until its exit lane.
The transitional connection is isolated to the simulation and cannot be used
by newly calculated routes or automatic traffic.

## Validation and Lifecycle

Configuration loading validates owners, directions, lane indices, arrow
visibility, custom movement lists, and duplicate owners.
Older exports without `laneMovements` remain automatic.

`hasLaneMovementConfigurationChanged()` separates semantic graph changes from
ordinary paint-only marking changes.
Crosswalk and traffic-control edits continue to update only crossing stops.

## Future Lane Changing

The feature constrains turn choices within the current lane.
It does not move a vehicle to another lane to satisfy a restriction.
Future lane-changing logic must choose a legal lane before the junction and
must not treat a prohibited graph connection as a fallback.

## Diagnostics

`LaneGraph` exposes candidate connections, automatic connections, movement
restriction exclusions, and custom owners that have no effective selected
movement.
The development network exporter includes `laneMovements` and rejects invalid
serialized values.

## Explicit Lane Connections

The `explicit` lane movement mode stores outgoing lane owners using segment,
direction, and lane index.
The incoming owner also contains the junction node.
The graph resolves explicit assignments only against candidate connections with
validated trajectories.
It does not substitute another destination when an assignment becomes invalid.
`unavailableExplicitConnectionKeys` identifies invalid destinations and
`unavailableMovementConfigurationOwnerKeys` identifies owners with no exits.

Initializing explicit mode copies the current effective connections.
Initialization is rejected when an effective connection cannot be represented
by a validated candidate.
An individual candidate can be toggled while at least one valid exit remains.
Restoring automatic assignment preserves the independent arrow visibility.
The movement-type editor preserves selected destinations for unchanged
directions and uses valid candidates for newly enabled directions.

Segment splits remap both incoming and outgoing ownership to the replacement
segment at the original junction.
Deleted or physically invalid destinations remain stored but do not enter the
effective graph.
This preserves their identity for diagnostics and later repair.
Older automatic and movement-type configurations keep their previous meaning.
The JSON parser accepts both legacy and explicit configurations.
The existing editor store records connection changes in undo and redo history.
The Lane Connector presents these choices in the Traffic Management catalogue.

## Verification

Automated coverage validates custom restrictions, hidden-arrow independence,
automatic restoration, invalid empty selections, and active-vehicle
reconciliation.
Existing lane graph, routing, simulation, marking, and export tests remain
part of the targeted verification set.

## Performance

Lane-use resolution runs during immutable lane graph construction.
It does not add work to React renders or per-frame vehicle updates.
Active-vehicle reconciliation runs only after a lane-use configuration edit.

## Known Limitations

An active vehicle with no legal continuation is paused rather than being
teleported, moved to another lane, or deleted.
Its destination is retained so a later graph reconciliation can restore a
valid route.
The general resume command does not move a vehicle waiting for a route.
Reconciliation retains the simulation options, fixed-step progress, and
vehicle dynamics.
An explicitly paused simulation remains paused when a route becomes available.

## Manual Acceptance Checklist

- Select each eligible incoming lane and verify its available movements.
- Verify that changing a movement updates both routes and vehicle behavior.
- Hide an arrow and verify that the restriction remains active.
- Restore automatic mode and verify the prior automatic assignment returns.
- Change a restriction while a vehicle is on an approach and inside a junction.
- Verify crosswalk and STOP or YIELD placement does not overlap an arrow.
