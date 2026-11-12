# Vehicle Routing

## Status

The browser prototype supports a five- or ten-vehicle fleet travelling over a
selected directed route. Each vehicle has a stable ID, independent route
progress, position, heading, speed, and movement state. The current controls
create the fleet from one selected route and stagger its starting positions.
The demo keeps the staggered vehicles in a compact column near the route start
so the fleet initially drives together instead of appearing across the whole
route. The base spawn interval is `1.45` world units with a small deterministic
variation; a short route can therefore block part of a requested fleet through
the normal safe-spawn check.

The simulation API also accepts a different route for each vehicle. Traffic
generation, lane changes, traffic lights, priority, and collision avoidance
are not implemented.

## Controls

1. Select the **Start** row and click a lane position on a road.
2. Select the **Destination** row and click a lane position on a road.
3. The route is calculated automatically when both positions are valid.
4. Select **Start vehicles** when the route is ready.

While the vehicles are moving, the same panel provides **Pause**, **Resume**,
and **Reset**. These actions apply to the complete fleet. Reset keeps the
selected route and road network intact. A spawn that cannot fit the requested
fleet reports that some vehicles were blocked and preserves the vehicles that
were already spawned.

In development builds, the panel also provides **Stop leader** and **Start
leader**. These controls affect only the leading active vehicle on the shared
route. Stop leader changes its target speed to zero so the existing braking and
car-following model forms a queue; Start leader restores its normal target
speed. They do not pause the complete simulation.

The selection follows the directed lane nearest the clicked road position. A
start and destination can therefore be inside a road segment rather than at a
junction. Road editing and route selection do not operate on the same click.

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

Vehicles use a deterministic longitudinal car-following model. The leader is
searched along the remaining directed route, including lane connectors and
later connected segments. The follower accounts for both vehicle lengths and a
minimum net gap, accelerates toward its desired speed, and brakes toward a
safe speed derived from the leader's current speed and comfortable braking
deceleration. A final per-step movement bound prevents overlap under large
closing speeds without teleporting a vehicle.

The default movement parameters are a desired speed of `2.0`, maximum
acceleration of `1.2`, comfortable braking deceleration of `3.5`, vehicle
length of `0.48`, minimum following gap of `0.4` world units, and a deterministic
follower reaction delay between `0.4` and `1.1` seconds. Each follower also has
a small deterministic extra spacing preference above the minimum gap. The delay
and spacing variation are seeded from the vehicle ID rather than using runtime
randomness, so fixed-step scenarios remain reproducible. These values are
simulation parameters and are not traffic-light or intersection-priority rules.

When the road network changes through construction, removal, splitting, Undo,
or Redo, an active route is invalidated and the vehicle is reset. The selected
endpoints remain visible to the routing controls, but the route must be
calculated again against the new LaneGraph.
