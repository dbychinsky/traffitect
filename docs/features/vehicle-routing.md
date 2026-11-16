# Vehicle Routing

## Status

The browser prototype supports two independently configured directed routes and
up to ten active vehicles in one shared fleet. Each vehicle has a stable ID,
an immutable route snapshot, independent route progress, position, heading,
speed, and movement state. The compact controls provide Route A and Route B
slots, each with its own endpoints and vehicle count.

The default count is one vehicle per route so crossing-route tests can start
without additional configuration. Vehicles from both slots are added to the
same simulation before its next fixed step. Each route fleet is staggered in a
compact column near its route start using a base interval of `1.45` world units
and a small deterministic variation. A short route can therefore block part of
a requested fleet through the normal safe-spawn check.

The simulation API also accepts a different route for each vehicle. Traffic
generation, lane changes, traffic lights, priority, and collision avoidance
are not implemented.

## Controls

1. Select Route A or Route B in the compact route panel.
2. Select that slot's **Start** row and click a lane position on a road.
3. Select that slot's **Destination** row and click a lane position on a road.
4. The slot route is calculated automatically when both positions are valid.
5. Select **Start both routes** when both routes are ready, or start one slot
   with its individual action.

While the vehicles are moving, the same panel provides **Pause**, **Resume**,
and **Reset**. These actions apply to the complete fleet. Reset keeps both
selected routes and the road network intact. Route counts share a global limit
of ten active vehicles. A spawn that cannot fit the requested fleet reports
that some vehicles were blocked and preserves the vehicles that were already
spawned.

In development builds, the panel also provides **Stop leader** and **Start
leader**. These controls affect only the leading active vehicle on the shared
route. Stop leader changes its target speed to zero so the existing braking and
car-following model forms a queue; Start leader restores its normal target
speed. They do not pause the complete simulation.

The selection follows the directed lane nearest the clicked road position. A
start and destination can therefore be inside a road segment rather than at a
junction. Route A and Route B use distinct path and endpoint markers. Editing
one slot never changes the other slot or the routes of already spawned
vehicles. Road editing and route selection do not operate on the same click.

## Routing and Movement

The routing engine searches the current immutable LaneGraph using Dijkstra's
algorithm. It minimizes lane-centerline and junction-trajectory distance,
traverses only permitted directed connections with resolved trajectories, and
returns an explicit unavailable result for disconnected or otherwise
unreachable endpoints. Equal-cost routes use deterministic ID-based ordering.

Each vehicle traverses its ordered lane and junction paths at a fixed
simulation step and stops at its route destination. The simulation advances all
vehicles through one shared deterministic fixed-step update. Route lines show
the ordered physical path; green marks the start and amber marks the
destination.

Before entering a conflicting junction connection, the runtime builds the
existing conflict and priority graphs for the current LaneGraph. The yielding
vehicle brakes to a stop line before its connection and resumes after the
conflicting vehicle has left the connection. Right-hand and left-turn priority
rules are used when resolved. Unresolved conflict pairs use stable connection
ID ordering so one movement proceeds without a permanent deadlock. Movements
without a conflict can enter simultaneously.

Vehicles use a deterministic longitudinal car-following model. The leader is
searched along the remaining directed route, including lane connectors and
later connected segments. The follower accounts for both vehicle lengths and a
minimum net gap, accelerates toward its desired speed, and brakes toward a
safe speed derived from the leader's current speed and comfortable braking
deceleration. A final per-step movement bound prevents overlap under large
closing speeds without teleporting a vehicle.

The default movement parameters are a desired speed of `2.0`, maximum
acceleration of `1.2`, comfortable braking deceleration of `3.5`, vehicle
length of `0.48`, minimum following gap of `0.4` world units, and a
deterministic follower reaction delay between `0.4` and `1.1` seconds. Each
follower also has a small deterministic extra spacing preference above the
minimum gap. The delay and spacing variation are seeded from the vehicle ID
rather than using runtime
randomness, so fixed-step scenarios remain reproducible. These values are
simulation parameters and are not traffic-light or intersection-priority rules.

When the road network changes through construction, removal, splitting, Undo,
or Redo, both route calculations are invalidated and the vehicle simulation is
reset. The selected endpoints remain visible to the routing controls, but each
route must be calculated again against the new LaneGraph.
