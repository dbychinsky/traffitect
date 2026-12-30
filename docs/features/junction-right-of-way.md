# Junction Right of Way

This document describes who goes first when two vehicle movements conflict at an
uncontrolled junction.
It is the current, simplified rule set. STOP/YIELD approach controls are
implemented; traffic lights are not.

## Status

Implemented:

- Road weights: the road with the higher weight goes first.
- Priority to the right between roads of equal weight.
- A left turn yields to oncoming straight and right movements between roads of
  equal weight.

Not implemented:

- Traffic lights and main-road markings.
- Pedestrians and roundabout rules.

An ambulance or a patrol car with beacons goes first, see
[Emergency Vehicles](emergency-vehicles.md).
When two of them have conflicting movements, one waits for the other: the one
inside the junction goes first, then one that pulls out of a site, then the
closer one.
The order stays until the first one has left the junction.

A vehicle whose tail is still in the junction exit keeps its claim on the
junction.
After it has stood there for 12 seconds, it loses the claim, so that a long queue
cannot keep a crossing movement waiting for good.

Also not implemented:

- Rules for vehicles already inside the junction beyond physical collision
  avoidance, which stays authoritative in the simulation.

## Rules

The rules apply in order.
The first rule that decides a conflict wins.

### 1. Road weight

Every road has a weight that depends on its profile.
The weight belongs to the whole road at the junction, not to one of its lanes.
All lanes of a road have the same weight.

| Road profile        | Weight |
| ------------------- | ------ |
| `one-way-one-lane`  | 1      |
| `two-lane`          | 2      |
| `one-way-two-lane`  | 2      |
| `highway`           | 2      |
| `four-lane`         | 4      |
| `one-way-four-lane` | 4      |

A movement that approaches on a road with a lower weight yields to a conflicting
movement that approaches on a road with a higher weight.
The side of the approach does not matter.

### 2. Left turn on equal roads

If both roads have the same weight and the approaches are opposite, a left turn
yields to the oncoming straight or right movement.

This rule is not part of the weight scheme.
It is kept because the right-hand rule cannot order opposite approaches.
Without it, a left turn and an oncoming straight movement on the same road would
stay unresolved.

### 3. Priority to the right

If the roads have the same weight, the movement with conflicting traffic on its
right yields.
The right side of a vehicle is the positive XZ normal `(-z, x)` of its travel
direction, the same side that lane placement uses.

## Waiting for a gap

A vehicle on a lighter road does not only yield to vehicles that are already
close to the junction.
It also looks ahead and waits when its crossing would make a vehicle on a
heavier road brake.

1. Moving vehicles that approach a junction are tracked up to six seconds before
   they reach the coordination window.
   The window is 3.5 units from the junction, or the braking distance of the
   vehicle when that is longer.
2. For each vehicle that must yield by road weight, the simulation estimates how
   long it needs to clear its movement.
   The estimate covers the way to the junction, the connection, the length of
   the vehicle, and one following gap on the receiving lane.
   It assumes free acceleration toward the desired speed.
3. The vehicle waits when a vehicle on a heavier road would enter its
   coordination window within that time plus 0.5 s.
   From the moment a vehicle is in the window, everything that conflicts with it
   yields to anything inside the junction, so the window is the point by which
   the junction must be free.
4. The check also covers vehicles that are already inside the window.
   A lighter road vehicle that received a grant while the heavier road was empty
   loses it when a heavier road vehicle approaches, unless it can no longer stop
   comfortably.

Only a moving vehicle that is not blocked counts as oncoming.
A standing or blocked vehicle is not arriving, and waiting for it could close a
circle of waiting vehicles.
A moving vehicle that queues behind a standing vehicle on its approach does not
count either, because it cannot reach the junction before that vehicle goes.
Otherwise two opposing left turns could each wait for the vehicle behind the
other one until courtesy.

Two rules trigger this look-ahead: road weight, and the left-turn rule.
A left turn waits for an oncoming straight or right movement that would reach
the junction before the turn is clear.
Priority to the right between equal roads does not use it, because it can form
cycles, for example when four equal roads all have traffic on their right.
There a vehicle yields only to vehicles that are inside the coordination window.

An uncommitted, stationary vehicle with a blocked receiving lane does not
withhold admission from an otherwise eligible conflicting movement solely
because it has priority; it cannot enter the junction yet.
A vehicle committed to entry and any vehicle already in the junction remain
protected.
The entering vehicle must still have receiving-lane capacity and satisfy its
own STOP, signal, and geometric conflict checks.

A stationary, uncommitted priority vehicle also does not block a conflicting
approach when another vehicle already occupies a movement that prevents the
priority vehicle from entering.
The occupied movement must not conflict with the entering vehicle and must not
originate from its approach lane.
The entering vehicle must still satisfy all other admission checks.

A steady stream on a heavy road would hold a lighter road back for as long as
the stream lasts.
Courtesy prevents that, see below.

## Rings of full lanes

When the lanes of a ring are all full, every first vehicle waits for the next
lane and nobody can move again.
Three rules keep such a ring moving:

- A vehicle does not take the last place of a lane when that would close a ring
  of full lanes.
  The last place on a ring lane is also kept for traffic that already circulates
  there, so vehicles from outside wait.
  Other vehicles do not yield to a vehicle that waits for this reason.
- If a ring fills up anyway, its first vehicles may enter their junctions
  together, so every queue moves up.
  Right of way, signals, and conflicts still apply.
- Only the first vehicle for a connection needs room on the receiving lane.
  A longer vehicle behind it does not hold it back.

No vehicle is removed.
Too much traffic for the roads still causes long queues, which the player solves
by changing the network.

## Courtesy for a long-waiting vehicle

A vehicle that has stood at the head of its approach for 10 s receives
courtesy: the vehicles with priority let it go first.

- Courtesy waives these orders: road weight, the left-turn rule, and STOP and
  YIELD signs.
  Priority to the right between equal roads and unresolved merges keep their own
  rules.
- The waiting vehicle must stand at its stop line, below 0.3 units per second,
  and have completed its stop at a STOP sign.
- It no longer waits for oncoming vehicles with priority that are still on
  their way.
- Every vehicle with priority that has not entered the junction and can still
  brake comfortably before its stop line gives way.
  It stops and flashes its headlights.
  See [Vehicle Signals](vehicle-signals.md).
- A vehicle that is already inside the junction, or can no longer brake
  comfortably, passes first.
  The waiting vehicle still waits for it.
- Passing traffic that fills the receiving lane does not stop the clock, because
  the lane frees up once the vehicles with priority give way.
  A receiving lane that a standing vehicle blocks withdraws courtesy, so the
  vehicles with priority do not wait for a vehicle that cannot go.
- At most one vehicle of a group of conflicting movements holds courtesy, and
  the vehicle that has waited longest receives it first.
  Courtesy ends when the vehicle enters the junction.
  The next vehicle of the same approach waits its own 10 s.
  It yields to the vehicles with priority again, even while they still stand
  and wait for the courtesy vehicle to clear the junction.

In a flow test with a four-lane main road and a two-lane side road, a main road
vehicle every 3 s let no side road vehicle through in 150 s before courtesy.
With courtesy, 18 of 29 side road vehicles got through.
With a main road vehicle every 11 s, the gaps are long enough and courtesy never
triggers.

## Cases without a decision

A conflict stays `unresolved` when no rule can order it:

- Both movements approach in nearly the same direction.
- Both movements approach in opposite directions and neither is a left turn.
- The approach angle is too close to a straight line to tell the right side.
- The conflict is a merge that no rule can order.
  The reason is `merging-without-context`.
- A movement is missing, unresolved, or has an invalid approach tangent.

At runtime, an unresolved pair is ordered by a stable connection ID comparison
so that one movement proceeds.
An unresolved merge also uses merge fairness: an approach that has waited 0.5 s
longer than its merging competitor goes first.
A merge that a rule has ordered never uses merge fairness, so a lighter road
cannot take turns with a heavier one.
Equal-weight junctions can also contain a cycle of right-hand yields, for
example four equal roads that all have traffic on their right.
The junction coordinator then grants one approach deterministically.

## Conflicts that come from vehicle bodies

Two movements can conflict only because the vehicle bodies overlap in a tight
turn, even when their lane strips stay apart.
The rules above order these conflicts in the same way.
See "Intersection Conflict Detection" in the architecture overview.

The reverse also holds.
Two movements whose paths do not touch, but whose lane strips lie close
together, are no conflict when the largest passenger car fits past the other
one.
They proceed at the same time.
For example, the opposing left turns from the lanes next to the median of a
four-lane road pass each other 0.5 apart and no longer wait for one another.
Opposing left turns of two two-lane roads still conflict, because their paths
cross in the middle of the junction.

## Where the rules live

- `src/traffic/intersections/roadPriorityWeight.ts` holds the weight of every
  road profile.
- `src/traffic/intersections/rightOfWayRules.ts` holds the ordered rule list and
  the function that applies it.
  A future sign or light rule is added in front of the road weight rule.
- `src/traffic/intersections/intersectionPriority.ts` validates each conflict
  and builds the decision graph.
- `src/traffic/intersections/priorityCycles.ts` reports cycles of yield
  decisions.
- `src/traffic/intersections/priorityModel.ts` holds the shared decision types.
- `src/traffic/vehicles/laneQueueForecast.ts` decides whether a vehicle would
  close a ring of full lanes.
- `src/traffic/vehicles/vehicleLaneRing.ts` finds the vehicles that move together
  to release a full ring.

## Limitations

- The 10 s courtesy wait is a fixed value for every junction and every road.
- The gap estimate assumes free acceleration.
  A vehicle behind a leader on the heavier road can arrive later than estimated,
  which only makes the gap safer.
- Priority to the right between equal roads does not look ahead for gaps.
  Such a vehicle waits only for vehicles inside the coordination window.
- The look-ahead covers six seconds of free driving.
  A vehicle farther away than that is not considered.
- The weight comes from the road profile only.
  Speed limits, road signs, and road length do not change it.
- Roads of the same weight with opposite approaches and no left turn, for
  example two straight movements that merge, are not ordered by the rules.
