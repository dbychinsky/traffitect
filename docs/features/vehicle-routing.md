# Vehicle Routing

## Status

The browser prototype supports a single vehicle travelling over a calculated
directed route. It is limited to a manually selected start and destination;
traffic generation, multiple vehicles, lane changes, traffic lights, priority,
and collision avoidance are not implemented.

## Controls

1. Select the **Start** row and click a lane position on a road.
2. Select the **Destination** row and click a lane position on a road.
3. The route is calculated automatically when both positions are valid.
4. Select **Start vehicle** when the route is ready.

While the vehicle is moving, the same panel provides **Pause**, **Resume**,
and **Reset**. Reset keeps the selected route and road network intact.

The selection follows the directed lane nearest the clicked road position. A
start and destination can therefore be inside a road segment rather than at a
junction. Road editing and route selection do not operate on the same click.

## Routing and Movement

The routing engine searches the current immutable LaneGraph using Dijkstra's
algorithm. It minimizes lane-centerline and junction-trajectory distance,
traverses only permitted directed connections with resolved trajectories, and
returns an explicit unavailable result for disconnected or otherwise
unreachable endpoints. Equal-cost routes use deterministic ID-based ordering.

The vehicle starts at the selected arc-length position, traverses the ordered
lane and junction paths at a fixed simulation step, and stops at the selected
destination position. Route lines show the ordered physical path; green marks
the start and amber marks the destination.

When the road network changes through construction, removal, splitting, Undo,
or Redo, an active route is invalidated and the vehicle is reset. The selected
endpoints remain visible to the routing controls, but the route must be
calculated again against the new LaneGraph.
