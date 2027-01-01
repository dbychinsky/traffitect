# Vehicle Routing

## Status

The browser prototype supports two independently configured directed routes and
from zero to fifty selectable vehicles per route slot.
The route panel uses a range slider with five-vehicle increments.
Each vehicle has a stable ID, an immutable route snapshot, independent route
progress, position, heading, speed, and movement state.
The compact controls provide Route A and Route B slots, each with its own
endpoints and vehicle count.

The default count is five vehicles per route.
Vehicles from both slots are added to the same simulation before its next fixed
step.
Each route fleet is staggered in a compact column near its route start using a
base interval of `1.45` world units and a small deterministic variation.
A short route can therefore block part of a requested fleet through the normal
safe-spawn check.

The simulation API also accepts a different route for each vehicle.
Automatic traffic can gradually add up to fifty active vehicles to the shared
simulation.
The game exposes an experimental autonomous lane-change toggle, which is on by
default because [drivers](#vehicle-classes-and-drivers) need it to overtake.
When enabled, it connects mandatory-turn preparation, delay-based traffic
distribution, overtaking, and returning right to ordinary vehicle simulation.
An assigned destination is retained when a shorter route is selected through a
compatible lane.
That lane is a preference: a driver that cannot reach it in time, or that holds
for it for five seconds, continues on its own legal route.
A driver that holds for a lane does not claim the junction.
The setting changes the existing simulation without resetting traffic.
Disabling it stops new autonomous maneuvers; accepted signaling and executing
maneuvers continue to completion.
This setting is experimental and has not been measured at the 500-vehicle target
or on target devices.
Experimental requests evaluate predicted source and target lane gaps before
signaling and recheck them before lateral movement.
They also check effective longitudinal markings using a precomputed snapshot.
Dashed and disabled lane dividers permit a crossing, while solid and
double-solid prohibit it.
Missing or mismatched marking geometry fails closed.
The whole piecewise-linear trajectory is checked with a circumscribed vehicle
footprint, so the test is conservative and may reject a physically permissible
maneuver.
The rebuilt trajectory is checked again after signaling.
The single-solid restriction is simulator policy, not a universal US legal
claim.
The recheck happens at a fixed-step boundary after every vehicle has advanced:
the step in which the 0.5-second signal time elapses stays on the source lane,
so the signal lasts at most one fixed step longer than requested.
The recheck verifies that the vehicle is still on the source lane and that the
target lane is still adjacent, then rebuilds the trajectory from the actual
position and speed.
Lateral movement begins on the next fixed step.
If the recheck rejects the maneuver, the simulation exposes the rejection
reason and cancels the signal.
An automatic detour is deferred while a trajectory is executing.
A detour applied during signaling cancels the maneuver with the reason
`route-changed`.
The evaluation accounts for vehicle size, following gaps, relative speeds,
acceleration, and braking using sampled lane geometry.
A vehicle that has not reached the target lane yet needs the same predicted gap
as a follower on that lane, based on its remaining distance to the lane.
Other active lane changes on the involved lanes reject the request.
The check does not reserve a gap.
By default an experimental simulation accepts lane changes only while it holds
a single vehicle.
The separate `experimentalMultiVehicleLaneChanges` option allows explicit
requests with surrounding traffic.
It requires `experimentalLaneChangeLayout`; without it the constructor throws.
The gameplay setting enables the multi-vehicle mechanisms only when a matching
road-layout and marking snapshot is available.
The simulation exposes a read-only lane occupancy snapshot, with conservative
footprint intervals on both lanes while a lane change is executing.
During signaling it reports only the source lane.
Intervals use each lane's directed centerline and are clipped to its endpoints.
Invalid or ambiguous projections are reported instead of guessed.
Vehicles on junction connections have no lane occupancy in this snapshot.
While a lane change is executing, fixed-step following uses a single
pre-step occupancy snapshot to consider leaders on both involved lanes.
The predicted physical bounds and preferred following gap are applied
conservatively without assuming that trajectory length equals lane progress.
Invalid occupancy blocks affected lanes rather than treating them as empty.
Ordinary traffic retains its existing following path when no lane change is
executing.
The overtaking behavior considers a slower vehicle
ahead, attempts a marking- and gap-checked left lane change, and requests a
return to the original lane after passing.
The normal lane-change admission check governs both maneuvers.
Stationary vehicles are not treated as passing targets.
A mandatory turn takes priority within the preparation distance.
A more distant intended turn does not by itself prevent a discretionary pass.
A driver does not move away from the lane of its next turn when it could not
finish the pass before turn preparation starts.
The same rule applies to traffic distribution, which requires at least five
seconds of driving in the new lane before preparation starts.
A cooldown prevents immediate repeat passes and passes right after traffic
distribution.
A pass in progress continues after a road edit that keeps both lanes.
A rejected passing request is retried after 0.5 simulated seconds.
This behavior does not avoid queues or distribute traffic.
The experimental traffic-distribution option is also restricted to development
fixtures. It estimates bounded-window delay from slower traffic on each
candidate directed lane and requires a minimum predicted saving before asking
the normal lane-change admission check to move the vehicle.
Candidate routes must remain reachable to the original destination and preserve
the sequence of junction movements, so a lane reserved for another turn is not
used to bypass a queue.
An imminent mandatory turn takes priority over traffic distribution.
Traffic distribution takes priority over a new pass or a pending return after a
completed pass.
An executing maneuver is not interrupted.
A conflicting signaling maneuver is cancelled when a mandatory turn becomes
imminent.
Successful changes have a 15-second simulated cooldown; rejected requests use a
short retry delay, and congested vehicles with no route-compatible lane also
back off before evaluating again.
In Sandbox and North Village it runs only with the autonomous lane-change
setting.
`getLaneChangeStatistics()` reports cumulative requested, completed, and
cancelled lane changes by cause, with the latest 200 finished maneuvers.
With the multi-vehicle option, an accepted request reserves both involved
lanes in full.
A request that shares either lane with another active maneuver is rejected
with `lane-reserved`; maneuvers on disjoint lanes run together.
The reservation lasts through signaling and execution, and has no timeout.
It ends when the maneuver is cancelled, rejected at activation, completed, or
invalidated by a route change, or when its vehicle is removed or the
simulation is reset.
Reservations are derived from the active maneuvers, so they cannot outlive
them; `getLaneChangeReservations()` returns a read-only snapshot ordered by
vehicle ID.
A reservation restricts competing lane-change requests and new spawns whose
complete route uses a reserved lane.
Existing vehicles keep using the reserved lanes and follow the maneuvering
vehicle through the dual-lane occupancy rules.
The spawn check is route-wide and conservative; it does not reserve a
longitudinal interval.
Gap acceptance is evaluated again when signaling ends.
The reservation is deliberately conservative: it holds whole lanes rather than
a longitudinal gap, so two maneuvers far apart on the same lanes are still
rejected.
Gap-based reservations remain unavailable in experimental simulations.

Road and marking edits reconcile experimental maneuvers by phase.
An edit during signaling cancels the maneuver before lateral movement and
releases its reservation.
An executing maneuver keeps its captured trajectory while that trajectory still
leads from one lane of a road to another lane of the same road.
These lanes can have other IDs and lengths after the edit, for example when a
side road splits the road.
The continuation is rebuilt from the target lane toward the destination.
Marking edits refresh the snapshot used by future requests but do not invalidate
a trajectory already being executed.
If an edit cuts the trajectory, for example with a new junction, the maneuver is
cancelled.
The vehicle then joins the nearest lane or junction path, which can move it
sideways by up to half a lane, and keeps driving.
It leaves the simulation when no such path remains.
If a Lane Connector edit makes the original destination unreachable, the
vehicle completes the physical lane change and waits on the target lane with
its destination retained until a route becomes available.

### Lane-change visual acceptance

The development-only page `/dev/lane-change` demonstrates these rules with
selectable traffic presets: single vehicle, safe gap, occupied target lane,
fast approaching follower, slow vehicle ahead, gap closing during signaling,
competing lane changes, and simultaneous non-conflicting lane changes.
Presets other than the single vehicle run on the one-way four-lane road and
enable `experimentalMultiVehicleLaneChanges`.
The preset description names the vehicle roles; the outcome is always decided
by `VehicleSimulation`.

To verify manually:

1. Run `npm run dev` and open `/dev/lane-change`.
2. Choose a preset in "Traffic preset". Every vehicle is spawned and the
   scene starts paused. The ring marks the controlled vehicle; choose another
   in "Controlled vehicle".
3. Press "Change lane left". Requests made while paused are evaluated against
   the frozen traffic. A rejection reason appears in "Request rejection".
4. Press "Resume" to watch the maneuver. A rejection that happens when
   signaling ends, such as in "Gap closes during signaling", appears in the
   same field and releases the reservation.
5. "Active reservations" lists the lanes held by each active maneuver. In
   "Competing lane changes", request a lane change for A, select B, and request
   again to see `lane-reserved`.
6. Use "Pause", "Cancel lane change" (during signaling), "Reset", and
   "Show trajectory" as needed. Reset restores the paused preset.

The trajectory overlay follows the current maneuver geometry, including the
rebuild after signaling, for each vehicle independently.
Completed trajectories remain visible until the next request or reset;
cancelled and rejected trajectories are removed.
The dashed, solid and solid-after-signaling presets display actual road
markings and demonstrate acceptance, immediate rejection and revalidation.
The overtaking presets demonstrate a slow leader, an occupied passing lane, a
solid divider, a stopped leader, and mandatory-turn priority.
Use "Resume" to observe automatic passing; no manual lane-change request is
needed for these presets.
The traffic-distribution presets demonstrate queue avoidance, rejection of an
insignificant predicted benefit, and protection of a turn-only lane.

Limitations: the camera frames the initial vehicles and some road ahead, but
does not follow them. Traffic presets use a fixed road; the scenario selector
applies to the single vehicle only.
Intersection priority and vehicle collision avoidance are handled by the
simulation runtime.

## Controls

1. Select Route A or Route B in the compact route panel.
2. Select that slot's "Start" row and click a lane position on a road.
3. Select that slot's "Destination" row and click a lane position on a road.
4. The slot route is calculated automatically when both positions are valid.
5. Set the route fleet size with its 0-50 vehicle slider.
6. Select "Start both routes" when both routes are ready, or start one slot with
   its individual action.

While the vehicles are moving, the same panel provides "Pause", "Resume", and
"Reset".
These actions apply to the complete fleet.
Reset keeps both selected routes and the road network intact.
Route counts are independent, so both slots can request their own fleets in the
same spawn tick.
A spawn that cannot fit the requested fleet reports that some vehicles were
blocked and preserves the vehicles that were already spawned.

The panel opens in the compact "Automatic traffic" mode.
"Start traffic" enables a seeded generator with three simulation-time intensity
presets: "Low" attempts one safe spawn every five seconds, "Normal" every two
seconds, and "High" every one second.
Normal is selected by default on the intensity slider.
The slider moves between Low, Normal, and High without changing the generator
semantics.
Changing the intensity keeps the proportional progress of the current scheduler
interval, so it does not reset vehicles, IDs, route history, or the seeded
random sequence.
"Stop spawning" prevents future attempts without removing vehicles that are
already travelling.
"Pause" freezes both movement and the automatic spawn scheduler; "Resume"
continues both from their current state.
"Reset vehicles" clears the shared fleet and resets the generator seed and
schedule without changing the selected intensity.
The active count includes the shared simulation fleet and automatic spawning
stops at fifty active vehicles.

Automatic traffic uses the seeded generator to select Hatchback and Sedan with a
50/50 threshold.
The selected type is passed to the simulation before safe-spawn validation, so
route legality, collision checks, following gaps, and receiving lane capacity
use the matching physical dimensions.
If the selected type cannot fit safely at the entry, the other registered type
is tried once.
A blocked attempt is never forced.
The same seed, network, and settings reproduce both the route sequence and
vehicle-type sequence.
Manual route commands retain the default Hatchback because manual type selection
is not implemented yet.

In development builds, the panel also provides "Stop leader" and **Start
leader**.
These controls affect only the leading active vehicle on the shared route.
Stop leader changes its target speed to zero so the existing braking and
car-following model forms a queue; Start leader restores its normal target
speed.
They do not pause the complete simulation.

The selection follows the directed lane nearest the clicked road position.
A start and destination can therefore be inside a road segment rather than at a
junction.
Route A and Route B use distinct path and endpoint markers.
Editing one slot never changes the other slot or the routes of already spawned
vehicles.
Road editing and route selection do not operate on the same click.

## Vehicle Classes and Drivers

Automatic traffic consists of six vehicle classes.
Speeds are in miles per hour and apply to a street with a limit of 25 mph:

| Class     | Speed | Aggression | Where it drives  |
| --------- | ----- | ---------- | ---------------- |
| Hatchback | 25    | 2          | Everywhere       |
| Minivan   | 26    | 2          | Everywhere       |
| Sedan     | 28    | 2          | Everywhere       |
| Coupe     | 37    | 3          | Everywhere       |
| Bus       | 22    | 1          | Only the highway |
| Truck     | 20    | 1          | Only the highway |

On a road with another speed limit, a driver keeps the same difference from the
limit, but never drives slower than 60% of it.
Drivers of one class differ by up to 5%.
A driver slows down softly before a slower road, and turns at a junction at no
more than 25 mph plus the difference of the class.

The aggression of a driver sets the time gap and the wish to overtake:

| Aggression | Time gap | Overtakes                                                |
| ---------- | -------- | -------------------------------------------------------- |
| 1          | 0.9 s    | Never                                                    |
| 2          | 0.7 s    | In 30% of cases, a vehicle that is at least 6 mph slower |
| 3          | 0.45 s   | In 80% of cases, a vehicle that is at least 3 mph slower |

A driver who decides not to overtake thinks about it again after 10 seconds.
Otherwise the driver joins the flow: the vehicle brakes softly, takes the speed
of the vehicle ahead, and keeps the time gap.

A driver may start a pass from close behind.
The check of the lane that the driver leaves requires only that the vehicle is
beside its leader before the minimum gap is reached.
The checks of the passing lane stay the same as for every lane change.
A driver who leaves the map may do so on any lane of the same road.

The driver comes from the vehicle ID, so a scenario stays reproducible.
Vehicles of the two manual routes have no driver and ignore speed limits and
classes.

Limitations:

- Drivers overtake only on roads with several lanes in their direction, not
  through the oncoming lane.
- Buses and trucks appear only on trips that stay on roads with the highway
  profile, on maps with town traffic.
- A driver knows the queues of the whole map, as if with a navigation app.

## Road Choice

A route has the shortest travel time, not the shortest length:

- Every lane takes its length divided by the speed limit, so a wide road with a
  limit of 35 mph is preferred to a narrow one with 25 mph.
- A right turn adds 1.5 seconds and a left turn adds 3 seconds.
- In traffic with drivers, every road also adds the delay of its current queue.

`RoadCongestion` estimates the delay for each direction of a road once per
simulated second.
A standing vehicle adds 2.5 seconds, a slow vehicle adds a part of that, and the
lanes of the direction share the sum.
The estimate follows changes over about 10 seconds, so one red light does not
send everybody to another road.

A driver compares the roads when a trip starts and again on every new road.
The driver leaves the planned roads only when another way
is clearly faster.
The time of other roads counts 1.1 to 1.4 times. The factor comes from the
vehicle ID, so some drivers go around a queue early and others wait.
The destination never changes.

### Lane Changes in a Route

A driver can plan to change lanes on a road with several lanes.
Without that, a car that turns into the inner lane of a widened road could not
reach the narrow road ahead, and the search would reject the wide road.

- Every lane change adds 2 seconds and needs 5 units of road.
- The route of a vehicle still has only connected steps. It follows the plan up to
  the first lane change and then continues legally from the current lane.
  `plannedSegmentIds` keeps the roads of the plan.
- The vehicle prepares for the other lane as it does for a turn. This also applies
  to going straight on when the current lane only turns.
- On a short road, the driver tries a quicker lane change when a long one would
  cross the solid line before the junction.
- The driver waits up to 15 seconds for a gap in the lane that the plan needs.
  After that, the vehicle takes the legal way of its own lane, which can be a lap
  around the block. This still happens sometimes in dense traffic on short roads.

Planning needs autonomous lane changes and road geometry with markings.

### Reaction to Queues

These vehicles do not react to queues:

- Vehicles of the two manual routes, which have no driver.
- Buses and trucks, which stay on the highway.
- Vehicles already on the road while autonomous lane changes are off. New trips
  still avoid queues then.

The option `avoidsCongestion` of `VehicleSimulation` enables the reaction to
queues.
The game sets it; fixtures with fixed routes do not.

## Routing and Movement

The routing engine searches the current immutable LaneGraph using Dijkstra's
algorithm.
It minimizes [travel time](#road-choice), traverses only
permitted directed connections with resolved trajectories, and returns an
explicit unavailable result for disconnected or otherwise unreachable endpoints.
Equal-cost routes use deterministic ID-based ordering.

The automatic generator samples directed lane starts and lane-end destinations
with a seeded pseudo-random sequence.
It accepts only route-finder results with resolved connections and a minimum
useful distance, and keeps recent route keys to prefer alternatives when they
are available.
It uses bounded attempts, so a disconnected or unusable network does not stall
the simulation.
The generator does not create lanes or connections and always preserves
right-hand lane direction supplied by the LaneGraph.

At multi-road junctions, automatic narrowing may assign excess incoming
through lanes to safe turns when fewer receiving lanes are available.
The assignment is used only if every lane that stops going straight keeps a
safe turn, and another lane of the same approach still leads into its receiving
lane.
The check includes manual lane movement settings.
If an assignment fails the check, or too few lanes have a turn, the original
automatic connections remain in place and the lanes merge.
Manual Lane Connector candidates remain available independently of narrowing.
A vehicle that starts in a lane that only turns cannot drive straight on unless
it [changes lanes](#lane-changes-in-a-route) before the junction.

### Width transitions

Where a road changes its width, a lane connection follows the taper of the road
edge, so a vehicle moves sideways along the same S-shaped curve as the curb.
A lane that continues at the same distance from the centre line stays straight.
A vehicle moves sideways only in the part of the taper that lies next to the
wide road and is as long as an opening taper.
The lanes of the narrow road therefore reach into a long merging taper.
`src/traffic/lanes/transitionTrajectory.ts` creates these paths.

In front of [turn lanes](./road-editor.md#turn-lanes), the outer lane leads into the
right-turn lane and the inner lane into the left-turn lane.
Every lane also leads past them. A vehicle that turns takes its turn lane here,
because the lane line beside the queue is solid.

A driveway beside a transition has no lane in front of it.
A car then follows the lane connection to the driveway and turns there.

### Pavement checks

Curved lane connections are checked against the rendered pavement before they
become routable.
The check samples the connector and tests the four corners of the largest
registered vehicle footprint at each sample.
The current Sedan dimensions are the limiting case, while Hatchback dimensions
are also covered by the same geometry contract.
A curved movement that leaves an acute-junction gap is excluded from the
LaneGraph and reports `unsafe-vehicle-footprint`.
The road topology and asphalt surface are not expanded to hide the invalid
movement.

The Hatchback model is `0.70 x 0.31 x 0.19`, and the Sedan model is `0.82 x 0.33
x 0.18` in the renderer's X, Z, and Y axes respectively.
All silhouettes remain inside their registered XZ footprints.
A Hatchback can look like a crossover and a Sedan like a van.
This choice and the visual height are decoration and do not affect movement.
Vehicle rendering selects the model only from `vehicleTypeId` and updates pooled
Three.js objects imperatively, without per-frame React state.

Each vehicle traverses its ordered lane and junction paths at a fixed simulation
step and stops at its route destination.
The simulation advances all vehicles through one shared deterministic fixed-step
update.
Route lines show the ordered physical path.
Green marks the start and amber marks the destination.

Before entering a conflicting junction connection, the runtime builds the
existing conflict and priority graphs for the current LaneGraph.
The yielding vehicle brakes to a stop line before its connection and resumes
after the conflicting vehicle has left the connection.
When the approach has a painted crosswalk, the stop line is 0.02 behind the
road-side edge of the crosswalk.
When the approach has a STOP or YIELD sign, the stop line is at the upstream
edge of the painted STOP line or YIELD row, which lies at least 4 ft before the
crosswalk.
The scene passes these positions to the simulation as `crossingStops`, built
from the same crosswalks and sign markings that are rendered.
Without a crosswalk or a painted sign marking, the stop line stays 0.5 before
the lane end.
The front bumper stops 0.12 behind the stop line instead of keeping a
following gap, which also absorbs the small overshoot of the fixed-step
braking.
The road with the higher weight goes first, and roads of equal weight use the
right-hand and left-turn rules, as described in [Junction Right of
Way](junction-right-of-way.md).
Unresolved conflict pairs use stable connection ID ordering so one movement
proceeds without a permanent deadlock.
If several pairwise yield decisions form a runtime cycle, the coordinator grants
one deterministic approach and makes its conflicting approaches yield for that
step.
Movements without a conflict can enter simultaneously.
A vehicle on a connection, or immediately after it on its receiving lane, does
not reserve that lane as a foreign movement for its following vehicle.
Receiving-lane capacity counts queued same-movement vehicles so a short
continuation cannot be filled beyond the available clearance.
Moving same-movement vehicles do not block their follower, so a free-flowing
platoon passes without braking, but a stopped one near the lane entry does, so
the follower waits before the junction instead of stopping inside it.
Capacity also requires that the vehicle's tail can leave the junction after the
vehicles already on the lane, or entering it, have closed up at the next stop
line.
A moving leader on a short link between two junctions therefore does not let a
second vehicle in unless both fit.
An empty receiving lane shorter than the vehicle has no room for it, except when
it is the last lane of the route: the vehicle completes its route there, so a
short stub to a dead end does not hold vehicles back at the junction.
A receiving lane too short to hold a queue, shorter than 1.2 vehicle lengths
with gaps, so one vehicle fits with a little spare distance, lets the vehicle spill into the next junction.
Its entry therefore also requires room in the lane behind it, for up to three
consecutive short lanes, so a ring of short lanes cannot fill with vehicles
that wait for each other.
If such a ring still locks up, the simulation checks once per simulated second
for a cycle of mutually waiting vehicles, where each vehicle has stood still for
at least 15 s and waits for its leader, for room in its receiving lane, or for a
vehicle with right of way.
The same cycle must remain for two diagnostics checks before it is reported as a
deadlock.
No vehicle is removed to resolve a deadlock.
An unresolvable cycle remains stopped until traffic conditions or road design
changes make a legal movement possible.
`VehicleSimulation.getTrafficDiagnostics()` exposes blocked dependencies and
reported deadlock groups.
This check applies only to connections that conflict with another movement.
A connection without conflicts, such as the bend where two road segments meet,
needs no admission: a vehicle follows the vehicle ahead through it and may queue
on it.
A granted vehicle that can no longer brake comfortably before the stop line
keeps its grant when its receiving lane becomes blocked or an older merging
competitor appears.
It enters the junction instead of stopping instantly at its entry.
Merging approaches that no right-of-way rule can order receive a bounded
waiting-time priority: an approach that has waited 0.5 s of simulation time
longer than its merging competitor overrides the merging yield, independent of
the fixed step length.
A merge ordered by road weight, the left-turn rule, or priority to the right is
never overridden this way, so a heavier road keeps going first.
Only courtesy changes that order: a vehicle that has stood at the head of its
approach for 10 s is let through by the vehicles with priority that can still
brake comfortably.
An occupied connection is not selected as a deadlock-break candidate.
The deadlock break applies only when no waiting vehicle can go without help.
It does not apply while a waiting vehicle yields to a conflicting vehicle inside
the junction, waits for an oncoming vehicle with priority, or gives way to a
vehicle that holds courtesy, because the wait ends by itself.
Breaking such a wait granted the next side road vehicle, which does not conflict
with the side road vehicle ahead of it, before the main road vehicle that waited
for the junction to clear.
The side road then kept entering one vehicle after another.
Only approaching vehicles within 3.5 m of the junction, or within their
comfortable braking distance of the stop line when faster, take part in
admission, and a yielding vehicle stops 0.5 m before the connection.
Moving vehicles farther away, up to six seconds before that window, do not take
part, but a vehicle on a lighter road waits for them when its crossing would
make them brake, as described in [Junction Right of
Way](junction-right-of-way.md).
A vehicle that waits for such a gap is not a deadlock candidate, and neither is
a vehicle that gives way to a vehicle with courtesy.
Physical collision resolution and longitudinal following still enforce the
required spacing.

A vehicle that stands still on a lane for 60 s of simulation time while its next
step is a junction connection gives up waiting and looks for a detour.
The search reuses the lane-graph routing and excludes the connection it waited
at, as well as the connections it already gave up on.
If a destination is assigned, the detour must reach that same lane position.
If no such detour exists, the vehicle keeps its route and waits to retry.
Only a vehicle without an assigned destination may use another network exit.
Only the first vehicle of a queue reroutes.
A follower waits behind its leader on the same lane and rechecks every second.
Vehicles stopped on purpose, paused vehicles, and vehicles already inside a
connection never reroute.
A vehicle whose tail is still in the previous junction, which happens on a short
link lane between two junctions, waits until the tail has left, because the
detour route starts at the current lane and the junction coordinator would no
longer see the occupied space.
The excluded connections belong to the lane where the driver waited.
They are forgotten when the vehicle leaves that lane, and also when no
alternative exists, in which case the driver waits another 60 s.
When no destination is assigned, one route search runs toward all network exits
at once.
The wait time is `VehicleSimulationOptions.rerouteWaitSeconds`, and
`VehicleSimulation.getRerouteCount()` reports detours since the last complete
reset.
Limitations: a vehicle cannot turn around on its lane, so a detour is limited to
the turns that the lane's end offers.
The vehicle may wait indefinitely when its destination cannot be reached without
the blocked connection.

Vehicles use a deterministic longitudinal car-following model.
The leader is searched along the remaining directed route, including lane
connectors and later connected segments.
The follower accounts for both vehicle lengths and a minimum net gap,
accelerates toward its desired speed, and brakes toward a safe speed derived
from the leader's current speed and comfortable braking deceleration.
A final per-step movement bound prevents overlap under large closing speeds
without teleporting a vehicle.

The default movement parameters are a desired speed of `2.0`, maximum
acceleration of `1.2`, comfortable braking deceleration of `3.5`, vehicle length
of `0.48`, minimum following gap of `0.2` world units, and a deterministic
follower reaction delay between `0.4` and `1.1` seconds.
Each follower also has a small deterministic extra spacing preference above the
minimum gap.
The delay and spacing variation are seeded from the vehicle ID rather than using
runtime randomness, so fixed-step scenarios remain reproducible.
These values are simulation parameters and are not traffic-light or
intersection-priority rules.

In both Sandbox and North Village, road geometry or topology edits through
construction, removal, splitting, Undo, or Redo reconcile the active simulation
with the edited graph.
Lane-movement configuration edits, traffic-signal program edits, and STOP/YIELD
approach-control edits without a geometry change instead reconcile the active
simulation against the updated LaneGraph and controls.
Crosswalk and traffic-control paint edits only update vehicle crossing stops and
keep both route calculations.
`classifyNetworkSimulationChange()` in
`src/scene/vehicles/networkSimulationChanges.ts` selects one of these outcomes.
They preserve compatible vehicle runtimes and positions, simulation progress,
pause state, and applicable courtesy and deadlock diagnostics. Vehicles whose
routes become unavailable wait in place and can resume if a valid route returns.
Vehicles whose road was removed leave the simulation.
After a road geometry edit, a vehicle that cannot reach its destination gets a
route to the nearest reachable exit lane.
It leaves the simulation when there is none.
Lane-movement edits do not change destinations.
Vehicles on changed lane geometry remain at their exact pre-edit position rather
than being projected onto the replacement lane.

The automatic generator is rebuilt from the updated LaneGraph before it attempts
another spawn. The selected endpoints remain visible to the routing controls,
but each route must be calculated again against the new LaneGraph.
