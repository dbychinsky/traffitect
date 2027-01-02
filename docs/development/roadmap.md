# Development Roadmap

This is the authoritative development roadmap.
For the current checkpoint and evidence, see
[Current Development Status](./current-status.md).
Milestone implementation does not imply final acceptance.

## Product direction

Traffitect is a browser-based 3D road engineering and traffic simulation game.
The player experiments with freeform infrastructure and observes understandable
traffic behavior and the consequences of network and control decisions.
The intended experience is meditative and visually satisfying on desktop and
mobile.
The current regional focus is US-style infrastructure and right-hand traffic.
City-building and economic management are not the current gameplay focus.
Approximately 500 active vehicles at 60 FPS is a long-term target, not a
verified capability.

## Implemented milestones and open acceptance

- 018: Semantic road markings include STOP/YIELD controls, longitudinal
  markings, supported pavement words, and lane-use arrows.
  Configuration participates in editor history and network JSON.
- 019: Mobile controls and HUD, Lane Connector, Approach Priority, and
  generated lane-use signs are implemented.
  The historical [019 acceptance](./branch-019-final-acceptance.md) records
  automated and emulated-browser evidence, not physical-device acceptance.
- 020: Traffic signals, asymmetric road profiles and subsequent signal
  admission and placement changes are implemented.
  [Traffic Lights](../features/traffic-lights.md) describes the current model.
  [020 final acceptance](./branch-020-final-acceptance.md) remains open, as do
  physical-device and representative performance checks.
  The [020.6 defect report](./traffic-signal-defects-020-6.md) is historical:
  later work changed signal grouping, permissive turns, right-on-red and support
  placement, but does not by itself close the recorded acceptance gaps.
  Broader road, sign and marking contextual workflows, generalized selection
  halos and full viewport acceptance remain deferred.
- 021: Sandbox and North Village use the shared editor and simulation.
  North Village includes an editable scenario, seeded origin-destination demand,
  demand weights, location presentation and development diagnostics.
  See [Scenarios](../features/scenarios.md).
  This is implemented scope, not final gameplay acceptance.
- 021.4a: An experimental lane-change foundation supports explicit requests,
  physical trajectories, signaling, gap checks and controlled multi-vehicle
  execution in `/dev/lane-change`. Checkpoint 021.4d adds experimental
  overtaking and delay-based traffic distribution to selected fixtures only.
  Neither is autonomous gameplay integration.
  See [Vehicle Routing](../features/vehicle-routing.md).

## Planned lane-change checkpoints

Implement one manageable checkpoint at a time.
Do not enable incomplete functionality in normal gameplay.

### 021.4b - Marking eligibility

- 021.4b.1: Semantic lane-change marking eligibility is implemented as a
  point query without changing maneuver admission.
  It reuses logical boundary identities, marking configuration, regional
  standards and the marking generator's effective intervals.
  It supports straight, curved, asymmetric, one-way and bidirectional profiles.
  Dashed and disabled markings permit crossing on otherwise eligible road
  sections.
  Solid and double-solid markings prohibit crossing.
  Unknown geometry prohibits crossing.
  The single-solid prohibition is a conservative simulator policy, not a
  universal US legal claim.
  Opposing traffic is never an eligible lane-change target.
- 021.4b.2: Experimental maneuver admission checks the entire boundary
  crossing against effective markings and revalidates the rebuilt trajectory
  after signaling.
  The check uses a detached, precomputed marking snapshot.
  Missing or mismatched geometry fails closed.

The existing configured crossing-interval API returns player overrides only.
The point query uses a separate effective-interval result from the marking
construction path and does not infer semantics from individual rendered dashes.
It requires consistent network, lane graph, layout and effective crosswalk
snapshots.
The experimental maneuver check separately validates its full trajectory.
Both checks require snapshots of the same network and effective crosswalks.
Marking changes require a new experimental simulation snapshot.

### 021.4c - Mandatory lane changes

Start with controlled deterministic development scenarios.
Plan adjacent lane changes early enough for turns, effective Lane Connector
restrictions and lane reductions.
Use the existing physical lane-change infrastructure, preserve intended
destinations and handle unavailable gaps without collisions or impossible
routes.
The existing general detour can choose another destination, so destination
preservation and scenario completion accounting require explicit validation.

- 021.4c.1a: A standalone planner resolves the next adjacent lane toward a
  turn in a separately supplied intended route.
  It validates the complete route against effective connections and
  trajectories, and returns the original destination.
  It does not initiate a maneuver.
- 021.4c.1b: Integrate intended-route ownership, safe waiting and retry,
  marking-aware admission, and continuation through the intended turn.
  Add visual left-turn, right-turn and occupied-target scenarios.
  Preserve the intended destination even when the ordinary detour would choose
  a different exit.
  Implemented in the development-only `/dev/lane-change` fixture.
  Ordinary gameplay remains unchanged.

### 021.4d - Discretionary lane changes

After mandatory routing decisions, consider passing slower vehicles, avoiding
queues, distributing traffic and returning to an appropriate travel lane.
Prevent excessive switching and oscillation.
Mandatory routing decisions take precedence.

- 021.4d.1: Add conservative experimental overtaking of a slower vehicle in
  `/dev/lane-change`.
  The vehicle evaluates a slower leader, requests a safe adjacent left lane,
  passes, and returns right when the original lane has a safe admission gap.
  Effective markings and mandatory-turn intent take precedence.
  A cooldown prevents immediate repeated passes.
  Add visual scenarios for a successful pass, an occupied passing lane, a solid
  divider, a stopped leader, and mandatory-turn priority.
  Do not implement queue avoidance or enable this behavior in ordinary gameplay.
- 021.4d.2: Add an experimental development-only delay-based lane selector.
  Compare bounded-window traffic delay across reachable adjacent lanes, retain
  the destination and junction-movement sequence, preserve mandatory-turn
  priority, and require a meaningful predicted benefit.
  Reuse lane-change marking, safety and gap admission, with retry/cooldown
  protection against frequent changes.
  Add visual checks for queue avoidance, insignificant savings and a turn-only
  lane that must not be used to bypass a queue.
  Keep the behavior out of Sandbox and North Village until 021.4e.

### 021.4e - Gameplay integration

- 021.4e.1: Allow a vehicle to spawn during an active lane change only when
  its complete route does not use either lane reserved by an active maneuver.
  Keep the check conservative until longitudinal spawn reservations are
  designed.
  Verify that disjoint routes can spawn, conflicting routes are rejected, and
  removal or completion releases the restriction for later retries.
- 021.4e.2: Reconcile road and marking edits with active lane changes.
  Signaling maneuvers are cancelled before lateral movement and release both
  lane reservations.
  Executing maneuvers keep their captured trajectory while it still connects two
  lanes of one road; rebuild the continuation toward the original
  destination and refresh the marking snapshot for later maneuvers.
  If an edit cuts the trajectory, move the vehicle to the nearest lane or
  junction path, or remove it when none remains.
  If a connector edit makes the original destination unreachable, complete the
  physical lane change and wait on the target lane with the destination intact.
  Verify road construction, removal, marking, Lane Connector, Undo, and Redo
  through simulation regression tests and browser acceptance.
- 021.4e.3a: Coordinate destination ownership and maneuver
  priorities without enabling autonomous lane changes in gameplay.
  Preserve the assigned destination during route changes and count North Village
  arrivals only at a destination location's valid access.
  The receiving-lane capacity check includes moving leaders already on the
  receiving lane, preventing the reproduced North Village gridlock.
  Regression tests cover the interaction of mandatory changes, traffic
  distribution, overtaking, and returning right.
- 021.4e.3b: Integrate an experimental opt-in into Sandbox and North Village.
  Keep the setting off by default and apply changes to the existing simulation.
  Do not remove vehicles or interrupt accepted physical maneuvers when it is
  toggled off.
  Connect mandatory-turn preparation, traffic distribution, overtaking, and
  returning right to normal traffic.
  Verify that assigned destinations remain unchanged and that both modes expose
  the setting.
- 021.4e.3c: Complete browser acceptance and comparative performance
  measurement.
  Acceptance is complete for the experimental opt-in in Sandbox and North
  Village.
  Browser scenarios cover active traffic, destination preservation, road edits,
  unsafe stopped queues, and sampled collision and deadlock diagnostics.
  The matched North Village comparison runs normal automatic traffic for 46
  simulation seconds with the setting disabled and enabled.
  Its report records average frame rate, active vehicle counts, and median and
  p95 render-loop, vehicle-system, and simulation timings.
  The captured automatic-traffic run did not trigger an autonomous lane change,
  so it measures the normal-traffic toggle comparison rather than active
  maneuver cost.
  Deterministic manual-route queue scenarios are kept separate from this
  comparison.
  These local desktop browser measurements are descriptive, not target-device
  performance acceptance.
  Extended acceptance is complete: importable Sandbox and North Village maps
  produce completed mandatory-turn, traffic-distribution, and overtaking lane
  changes with ordinary automatic traffic.
  The runs record the count and cause of every maneuver and check arrivals at
  the assigned destinations.
- Map files: road networks and complete scenarios can be exported and imported.
  North Village is defined by such a file instead of code.
  It replaced the original Morning Rush map, whose roads were too short for lane
  changes.
- Minimum junction angle: the editor rejects a new road that meets another road at
  less than 20 degrees.

This completes the browser checkpoint only.
It does not change the default-off setting or remove the broader constraints
below.

Autonomous lane changes were later turned on by default, because drivers need
them to overtake (022.9).
The last condition below is still open:

- Support active maneuver reconciliation during road and marking edits.
- Validate spawning and removal behavior and evaluate reservation granularity.
- Prevent deadlocks, collisions and invalid or silently redirected routes.
- Verify both gameplay modes through regression and visual acceptance.
- Measure simulation and rendering performance on target devices before
  considering broader enablement.

### 021.5 - Traffic analytics

- 021.5a: The simulation collects network, road, lane, and intersection
  statistics with a bounded history.
  Complete.
  See [Traffic Analytics](../features/traffic-analytics.md).
- 021.5b: The Traffic statistics window shows the network metrics and a chart of
  the flow efficiency in the last ten simulated minutes.
  The [HUD](./ui-redesign.md) was reworked around a simulation bar, a tool dock,
  and docked windows.
  Complete.
- 021.5c: An optional overlay tints road directions and intersections by recent flow
  efficiency, with a legend on desktop and mobile.
  Complete.
- 021.5d: Selecting a road or intersection in the overlay shows its statistics and
  efficiency history, for roads also by direction and lane.
  Complete.

### 021.6 - Scenario goals

- A scenario can define goals for completed trips and flow efficiency, without a
  time limit, failure, or required traffic settings.
  North Village has such goals.
  Complete.
  See [Scenario Goals](../features/scenario-goals.md).
- Scores, saved results, further scenarios, and construction costs are not
  implemented and require separate approval.

## 022 - Road service

- 022.1: A basic depot with a building, parking spaces, an entrance, and an
  exit can be placed beside a road, removed, and saved.
  Complete.
  See [Road Service Depot](../features/road-service-depot.md).
- 022.2: A new depot has a fleet of five parked service vehicles, which is saved
  with the map.
  Complete.
- 022.3: The service car of a depot moves instantly to a work zone beside a road
  and returns when the work is finished.
  Complete.
  A first version drove the car through the traffic (commit `5c0493e`).
  It was removed, because traffic jams must not delay road works.
  Road works, lane closures, timers, and costs are not implemented.
- 022.4: Existing models, materials, and light follow the
  [Stylized Miniature 3D](../game-design/visual-style.md) direction.
  Complete; physical-device review remains open.
- 022.5: Pine Creek, a small town with static
  buildings that are saved in the map, is available for the first career
  scenario.
  Complete.
  Career rules, municipal orders, and road widening are not implemented.
- 022.6: Models have three
  [levels of detail](../architecture/level-of-detail.md) that follow their size on
  the screen.
  Complete; physical-device review remains open.
- 022.7: Pine Creek is a larger town beside a highway, and
  [cars belong to its homes](../features/scenarios.md#town-traffic).
  Complete.
  The first Pine Creek map was removed, and North Village became test data.
- 022.8: [Highways and speed limits](../features/highways-and-speed-limits.md):
  a highway profile with shoulders, limits in mph for every road, and US speed
  limit signs.
  Complete for level roads; the stages below are open.
- 022.9: Vehicle classes have their own speed and
  [driver aggression](../features/vehicle-routing.md#vehicle-classes-and-drivers).
  Drivers follow speed limits and overtake on roads with several lanes.
  Complete.
  Overtaking through the oncoming lane requires a separate request.
- 022.10: The build area is twice as wide and long, and models
  [dissolve between detail levels](../architecture/level-of-detail.md#transitions).
  Complete.
- 022.11: The [asset gallery](../features/asset-gallery.md) shows every 3D model of
  the game on its own page.
  Complete.
- 022.12: Drivers choose roads by
  [travel time and current queues](../features/vehicle-routing.md#road-choice)
  instead of length, and routes can include lane changes.
  Complete.
- 022.13: The New Town map has a detailed medical center, and its ambulances
  [drive to calls](../features/emergency-vehicles.md) with beacons while other
  drivers make room.
- 022.14: The police station has its own parking and four patrol cars of two types
  that drive to calls like the ambulances.
  Two patrol cars drive around the town all the time, emergency vehicles
  stop on the building's side of the street, and vehicles signal when they leave
  or join the road beside a site.
- 022.15: New Town has a fire station site: a brick station with two gates, a free
  yard before them, marked spaces, and a red space in which ambulances on a call
  stop. Two fire engines and a ladder truck with beacons are parked there.
  Their calls and routes are planned.
- 022.16: The simple L-shaped department store is now a detailed shopping center:
  a rectangular building with shops and offices, and a parking that belongs to
  its site.
  Complete.
- 022.17: [Adaptive landscaping](../features/adaptive-landscaping.md): buildings
  are fixed, landscaping gives way to roads, and the editor protects buildings,
  parkings, and sidewalks.
  The shopping center faces Main Street with its parking behind it, and the sites
  of New Town leave room for the widest street.
  Complete. Stage 022.21 extends it to whole towns.
- 022.18: Five kinds of [small businesses](../features/small-businesses.md) with
  parkings stand along Main Street of New Town. Farm Supply has wider front
  parking, a static equipment display, and a service yard.
  Complete. Emergency calls to them need turns that do not block the street.
- 022.19: The road tool [upgrades](../features/road-editor.md#upgrading) sections of
  existing roads, and asymmetric roads join roads of every other width.
  Complete.
- 022.20: [Traffic lights](../features/traffic-lights.md) work at junctions with
  asymmetric roads, and lanes that merge behind a junction share a green.
  Road edits plan signals again when needed, and every lane that enters a junction
  can leave it. All builds offer asymmetric roads. Complete.
- 022.21: The surroundings of a town are one
  [environment](../game-design/visual-style.md#city-environment): one ground
  without green bases or site borders, curbs only where asphalt meets open ground,
  and greenery for streets and blocks in New Town and Pine Creek. Complete.
- 022.22: The commercial street of New Town is composed as one block: sites stand
  closer together, keep their own planting, share hedges with neighbours, and
  have belts of trees behind them.
  Complete for Main Street. Other blocks need a separate request.
- 022.23: Roads change their width along
  [reverse curves](../features/road-editor.md#width-transitions), and the upgrade
  mode adds [turn lanes](../features/road-editor.md#turn-lanes) to two-lane and
  four-lane roads. Roads of the same width keep their edges when lanes change
  their direction. Complete.
- 022.24: The Pine Creek map and the scenery kinds that stood only on former maps
  were removed from the game; older map files still open without these objects.
  The [asset gallery](../features/asset-gallery.md) shows only scenery that stands
  on a bundled map. Complete.
- 022.25: Natural style for [plants](../features/plants.md): dense and airy
  crowns, autumn variants, shrubs, and hedges on the map and in the asset gallery.
  Complete.

### Highway stages

These stages are planned but not designed or implemented.
Each one requires a separate request:

1. Ramps: one-way connectors that leave and join a highway beside its lanes, with
   gore markings and an advisory speed.
2. Acceleration and deceleration lanes: a third lane of limited length that
   vehicles use to merge, which needs a merge rule in the simulation.
3. Bridges: roads at two heights, which need elevation in the road network, the
   geometry, the lane graph, and the map files.
   Main Street of New Town can then cross the highway without STOP signs.

### Planned direction

These mechanics are planned but not designed, scheduled, or implemented.
Each one requires a separate request:

- Road crews that travel to work sites.
- Temporary construction camps near larger works.
- Road works that take simulated time instead of finishing instantly.

They must follow the
[calm play principle](../game-design/concept.md#5-calm-play-without-pressure).
Until then, road edits apply immediately.

## 023 - Art direction

The game gets the look of a
[stylized architectural miniature](../game-design/visual-style.md#art-direction-slice).

- 023.1: The commercial block of New Town, with new light, palette, asphalt, ground,
  and [plants](../features/plants.md). Complete with the approved
  look Balanced Miniature.
- 023.2: The grocery store as the
  [reference commercial building](../game-design/visual-style.md#reference-building-grocery).
  Complete and approved.
- 023.3: The other
  [commercial buildings](../game-design/visual-style.md#commercial-buildings) at the
  level of the grocery store.
  Implemented, awaiting visual approval.
- 023.4: [Sidewalk types](../features/road-editor.md#sidewalk-types) No, Urban, and
  Residential for every road, independent of its profile.
  Implemented, awaiting visual approval.
- 023.6: Vehicles and service equipment: a face for every
  [body style](../game-design/visual-style.md#ordinary-vehicles), a classic sedan, a
  pickup, and service vehicles on the same bodies.
  Implemented, awaiting visual approval.

Residential streets in New Town were added on separate requests.
Maple Street and its four house variants are approved in style.
Birch Lane with eight further [house architectures](../game-design/visual-style.md#houses)
is implemented and awaits visual approval.
Simulation of residents and automatic generation of blocks are not planned by
these requests.

Further stages are planned only.
Each one requires a separate request:

- 023.5: Environment and urban assets: municipal buildings, street furniture, and
  depots.
- 023.7: Levels of detail and performance.
- 023.8: User interface, separately from the scene.

## Deferred and unresolved

- Complete physical mobile acceptance, including native touch, safe areas,
  orientation changes and camera gestures.
  Browser emulation is not physical-device acceptance.
- Measure representative simulation and rendering performance on target
  devices, including zero, 10, 25 and 50 vehicles.
  The 500-vehicle long-term target has not been measured.
- Finish the open 020 signal, visual and lifecycle acceptance scenarios.
  Signal placement and timings are not certified engineering guidance.
- Extend generated sign applicability only after separate requirements.
  Validate placement, sight distance and mounting before making compliance
  claims.
- SCHOOL, BUMP and HUMP pavement word templates and overhead lane-use signs are
  deferred.
- Other regional standards, larger traffic management systems,
  pedestrian simulation, full city development, zoning, broader construction
  gameplay, accounts, backend services and cloud saves require separate
  approval.
