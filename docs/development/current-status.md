# Current Development Status

## Checkpoint

- Branch: `develop/023-art-direction`, based on `develop/022-road-service`.
- Milestone: 023 Art Direction on top of 022 Road Service, based on 021 Gameplay Scenario with experimental 021.4a Lane Change
  Foundation, 021.4b marking eligibility, 021.4c turn planning, 021.4d
  discretionary passing, and 021.4e gameplay integration.
- Handoff baseline: `a304b14` - Fix lane change trajectory visualization.
- [GitHub Pages](https://dbychinsky.github.io/traffitect/) publishes this branch,
  with the [asset gallery](https://dbychinsky.github.io/traffitect/assets) at
  `/assets`.
- The upgrade and removal tools explain under the pointer
  [why a click would fail or change nothing](../features/road-editor.md#hints-before-a-click).
- Current checkpoint: 023.6, vehicles and service equipment, is implemented and
  awaits visual approval.
  Every [body style](../game-design/visual-style.md#ordinary-vehicles) has its own
  face, a classic sedan and a pickup are new, the paints are muted, and the road
  service uses the same bodies.
- New Town has two residential streets, Maple Street and Birch Lane, with eight
  [detached houses](../game-design/visual-style.md#houses) each.
  Birch Lane shows eight separate architectures, and every house variant has its
  own card in the [asset gallery](../features/asset-gallery.md).
  The houses of Maple Street are approved in style; Birch Lane awaits visual
  approval.
- 023.4, the
  [sidewalk types](../features/road-editor.md#sidewalk-types) No, Urban, and
  Residential, is implemented and awaits visual approval.
  Existing roads keep the urban sidewalk with unchanged geometry.
- 023.3, all other
  [commercial buildings](../game-design/visual-style.md#commercial-buildings) at
  the level of the grocery store, is implemented and awaits visual approval.
- 023.2, the grocery store as the
  [reference commercial building](../game-design/visual-style.md#reference-building-grocery),
  is complete and approved.
- 023.1, the first slice of the
  [art direction](../game-design/visual-style.md#art-direction-slice), is complete.
  Its look Balanced Miniature is the approved main style of the game: light, surface
  structure, contact shade, and tree crowns.
  Global light and colour grading do not change without approval.
- Road [width transitions](../features/road-editor.md#width-transitions) use the
  approved reverse curve in the editor, the renderer, and the simulation.
  Roads of the same width keep their edges when the lanes of both directions
  change.
  The upgrade mode adds and removes
  [turn lanes](../features/road-editor.md#turn-lanes) in front of intersections.
- Next checkpoint: not selected; it requires a separate request.
  No additional 021.4e implementation is approved.
  Target-device performance and physical-device acceptance remain deferred.
  See the [roadmap](./roadmap.md) for the approved sequence.

## Verified implementation

- The editor supports freeform road construction, markings, lane connections,
  approach controls and traffic signals.
  Asymmetric profiles are implemented with documented acceptance limits.
- Sandbox and North Village share the editor and fixed-step traffic simulation.
  North Village has four semantic locations, weighted seeded trip demand,
  bounded pending trips, adjustable weights, access markers and development
  accounting.
  Mode switching resets traffic and preserves the Sandbox network and history
  in memory.
- Experimental explicit lane changes select adjacent same-direction lanes,
  check sampled vehicle footprints against pavement and hand off to a
  continuation route.
  Sampling is not a continuous swept-volume proof.
  A roughly 1.8-second target is subject to geometry and vehicle constraints.
  A 0.5-second signal lead precedes revalidation and trajectory rebuilding at a
  fixed-step boundary.
  Gap acceptance, dual-lane occupancy, following, collision previews and
  conservative whole-lane reservations support controlled multi-vehicle tests.
- `/dev/lane-change` provides single-vehicle straight and curved scenarios and
  traffic presets on a straight one-way road.
  Its trajectory overlay follows revalidated geometry independently per
  vehicle and retains successful trajectories for inspection.
- A standalone marking eligibility query resolves the logical divider and
  effective automatic and overridden intervals at one segment position.
  Dashed and disabled are permitted, while solid and double-solid are
  prohibited.
  Unknown geometry and opposing lanes fail closed.
  This policy treats single-solid as prohibited without claiming universal US
  legal validity.
- Experimental admission checks a conservative circumscribed vehicle footprint
  along the complete piecewise-linear trajectory against a precomputed
  marking snapshot.
  It repeats the check after signaling when the trajectory is rebuilt.
  The fixture includes dashed, solid and post-signaling rejection presets.
- A standalone planner resolves the next adjacent lane for an intended turn
  using the effective Lane Connector graph and the route's exact destination.
  It validates route paths but does not request or execute a lane change.
- `/dev/lane-change` includes opt-in mandatory-turn execution in the left-turn,
  right-turn, and occupied-target presets.
  It plans on fixed-step boundaries, uses existing marking-aware request and
  revalidation, retries rejected requests, holds before the junction while the
  required lane remains unsafe, and preserves the intended destination across
  physical lane-change handoffs.
- `/dev/lane-change` includes opt-in passing of slower vehicles in development
  scenarios.
  Vehicles evaluate a slower leader, request a safe adjacent left lane change,
  pass, and return right after gaining clearance and safe admission.
  Mandatory turn intent takes precedence, and a cooldown prevents immediate
  repeated passes.
  Occupied target gaps, stopped leaders, and prohibited markings leave the
  vehicle on its route.
- The game exposes autonomous lane changes as an experimental setting that is on
  by default.
  Browser acceptance covers toggling with active traffic, destination
  preservation, road edits, a matched North Village comparison, and unsafe
  stopped-queue rejection in both modes.
- The matched North Village browser run records a development performance
  profile for enabled and disabled trials.
  It reports frame rate, active vehicle counts, and median and p95 rendering and
  simulation timings without enforcing a hardware-independent performance
  threshold.
  The current automatic-traffic run did not trigger autonomous lane changes, so
  it does not measure the cost of an active maneuver.
- The simulation collects [traffic statistics](../features/traffic-analytics.md)
  for the network, roads, lanes, and intersections in both gameplay modes, with
  ten simulated minutes of history.
  The Traffic statistics window shows the network metrics and the efficiency
  history on desktop and mobile.
- The [traffic flow overlay](../features/traffic-analytics.md#traffic-flow-overlay)
  tints each road direction and intersection by its recent efficiency.
  It is off by default.
- With the overlay on, selecting a road or intersection shows
  [its statistics](../features/traffic-analytics.md#road-and-intersection-statistics)
  and efficiency history, for roads also by direction and lane.
- A scenario can have [goals](../features/scenario-goals.md): completed trips and
  flow efficiency, without a time limit or failure.
- New Town is the only bundled scenario. Its buildings are saved in the map as
  scenery. North Village is test data and not part of the game.
- Six [vehicle classes](../features/vehicle-routing.md#vehicle-classes-and-drivers)
  have their own speed and driver aggression.
  Drivers follow speed limits, join the flow, and overtake on roads with several
  lanes.
  Buses and trucks use only the highway.
- Drivers choose [the fastest roads](../features/vehicle-routing.md#road-choice)
  by speed limits, turns, and current queues. They can go around a queue during a
  trip and plan lane changes on roads with several lanes.
- Ambulances and patrol cars drive to calls at addresses and return, see
  [Emergency Vehicles](../features/emergency-vehicles.md).
  Two patrol cars drive around the town all the time.
  Vehicles signal when they leave or join the road beside a site.
- New Town has a [fire station site](../features/scenarios.md) with a yard before
  its gates. Two fire engines and a ladder truck with beacons are parked there;
  they have no calls or routes yet.
- The [shopping center](../features/scenarios.md) of New Town is a
  detailed two-storey building on Main Street with its parking and service yard
  behind it.
- Eight [small businesses](../features/small-businesses.md) of five kinds line Main
  Street of New Town. Farm Supply has front parking, a static equipment display,
  and a service yard. Visitors park there; emergency vehicles get no calls to them.
- A town is one [environment](../game-design/visual-style.md#city-environment):
  all sites share the ground of the map, and
  [adaptive landscaping](../features/adaptive-landscaping.md) plants streets and
  blocks and gives way to roads.
- Main Street of New Town is a dense commercial row: sites keep their own
  planting, neighbours share hedges, and belts of trees close the back. Other
  parts of the town await a separate request.
  The editor rejects roads that would hit a building or a parking, or leave no
  room for a sidewalk. It protects road service depots as well.
- The [upgrade mode](../features/road-editor.md#upgrading) of the road tool changes
  the type of one road section, with smooth joins between all road widths.
- Asymmetric roads (1+2 and 2+3) are available in all builds, also at junctions with
  traffic lights.
- Cars belong to homes and drive to shops, parking lots, and the highway and back.
  See [Town traffic](../features/scenarios.md#town-traffic).
- [Highways and speed limits](../features/highways-and-speed-limits.md): the
  editor builds highways with shoulders and sets the limit of every road in mph.
  US speed limit signs follow the limits.
- The player can place, rotate, remove, save, and restore
  [road service depots](../features/road-service-depot.md).
  Each depot has a saved [fleet](../features/road-service-depot.md#fleet) of five
  parked service vehicles.
  They do not move, have no tasks, and do not affect traffic.
- The scene follows the
  [Stylized Architectural Miniature](../game-design/visual-style.md)
  direction: matte models with soft edges, one sun with shadows, and a shared
  palette.
  Ordinary traffic has seven Stylized Mid Poly body styles: hatchback, crossover,
  sedan, van, coupe, bus, and truck.
  Vehicles, buildings, plants, equipment, and signs are instanced and have three
  [levels of detail](../architecture/level-of-detail.md) that follow their size on
  the screen.
  Game logic, road geometry, and vehicle footprints are unchanged.
- [Plants](../features/plants.md) have crowns from rounded masses of leaves, textured bark,
  and three shapes for each tree. Maps show summer, and the asset gallery also has
  autumn variants. A season control does not exist.
- The [asset gallery](../features/asset-gallery.md) at `/assets` shows the existing
  models with their detail levels, paint, and lamps, without a simulation.
- The [HUD](./ui-redesign.md) has a simulation bar, a tool dock at the bottom
  centre, and docked windows that the player can move.
- New vehicles may spawn during an active lane change when their complete route
  does not use either lane reserved by an active maneuver.
  The route-wide check is conservative and remains in the experimental scope.
- Road, lane-connector, and marking edits reconcile active experimental
  maneuvers.
  Signaling maneuvers are cancelled before lateral movement and their
  reservations are released.
  Executing maneuvers keep their captured trajectory while it still connects two
  lanes of one road, and their continuation is rebuilt toward the destination.
  If an edit cuts the trajectory, the vehicle joins the nearest lane or junction
  path, or leaves the simulation when none remains.
  A destination disconnected by a Lane Connector edit during an executing
  maneuver is preserved and the vehicle waits on the target lane after finishing
  the physical transition.
- Editor browser acceptance covers road construction and removal, marking
  changes, Lane Connector edits, Undo, and Redo.
  Paused automatic traffic remains present at the same positions during road
  construction and Lane Connector edits.

## Limitations and unresolved problems

- Autonomous lane changing is an experimental setting.
  It is on by default, although it has not been measured on target devices.
  Disabling the setting stops new autonomous maneuvers while accepted physical
  maneuvers finish.
- Enabled traffic uses a detached marking snapshot that is refreshed on road and
  marking edits.
- Browser acceptance covers both gameplay modes, but does not prove safety
  between sampled simulation and browser frames.
- A driver that holds for a shorter route through another lane gives up after
  five seconds, or as soon as the maneuver no longer fits, and uses its own lane.
- The editor rejects a new road that meets another road at less than 20 degrees,
  because traffic does not work at sharper junctions.
  In 60-second headless runs, a two-lane road joining a two-lane road caused
  overlapping vehicles at 5 degrees or less and deadlocks at 8 degrees or less.
  On a four-lane road, deadlocks occurred up to 16 degrees.
  Neither occurred from 20 degrees.
  The limit applies to curved roads too, although a curve that diverged at 5 to
  15 degrees caused neither problem in a 90-second headless run.
  Sharp junctions in existing and imported networks are kept.
- North Village no longer gridlocks under random origin and destination traffic,
  which only Sandbox uses, for example after importing its road network there.
  Vehicles entered the short link between two junctions without room for their
  tails and blocked crossing traffic at both ends.
  Seven of eight 300-second headless runs deadlocked before the fix and none did
  after it.
  Eight further seeds ran for 150 seconds without a deadlock.
  This does not prove that every seed or network is deadlock-free.
- The circumscribed footprint can reject a physically permissible maneuver.
  Snapshot checks cover the simulation's piecewise-linear path, not an
  independently verified swept volume of the original cubic curve.
- A new vehicle route that uses any lane reserved by an active maneuver is
  rejected until the reservation ends; disjoint routes may spawn.
  Reservations hold entire lanes rather than longitudinal gaps.
  Experimental lane changes cannot currently be started through the editor UI;
  active maneuver reconciliation is therefore covered by simulation tests.
  Production-scale performance is unverified.
- Detours preserve an assigned destination.
  When no alternate route reaches it, the vehicle waits and retries.
  Some network configurations can remain blocked indefinitely.
- North Village counts a completed trip only when its vehicle reaches a valid
  arrival endpoint of its semantic destination.
- The corrected receiving-lane check and destination-preserving detours pass the
  seeded North Village gridlock regression.
  This does not prove that every network is deadlock-free.
- The [020 final acceptance](./branch-020-final-acceptance.md) remains open.
  Historical [signal defects](./traffic-signal-defects-020-6.md) have later
  implementation changes but are not automatically accepted.
  Physical mobile acceptance and representative performance measurements remain
  outstanding.
- Traffic signals do not cycle until a simulation exists.
  Their manual phase editor is hidden, and signal geometry and timings are not
  certified engineering guidance.
- Browser tests and captured screenshots do not prove physical-device behavior,
  visual correctness from every angle or collision safety between samples.
  Workers and automatic saves are not implemented.
  Maps and scenarios are saved explicitly as [files](../features/map-files.md).
- `src/traffic/lanes/regressionDiagnostics.test.ts` prints connectivity
  diagnostics without assertions.
  Its presence is not evidence that the printed connectivity is correct.

## 021.4e.3c acceptance

The 021.4e.3c acceptance is complete.

- Sandbox and North Village browser scenarios preserve active traffic and
  assigned destinations across toggles and check for deadlocks and sampled
  traffic conflicts.
- The matched North Village comparison runs normal automatic traffic for 46
  simulation seconds in each mode and attaches diagnostic snapshots, video,
  trace, and a performance summary.
- Deterministic manual-route queue scenarios remain separate from the automatic
  traffic comparison and verify rejection of an unsafe lane change in both
  modes.
- Two map files reproduce autonomous lane changes with ordinary automatic
  traffic at high intensity, default driver behavior, and default demand.
  In 110 simulated seconds, Sandbox completed 9 mandatory-turn, 3
  traffic-distribution, and 2 overtaking lane changes with 2 returns, and 38
  vehicles arrived.
  In 140 simulated seconds, North Village completed 91 mandatory-turn, 3
  traffic-distribution, and 2 overtaking lane changes with 1 return, and 35
  vehicles arrived.
  No maneuver was cancelled, every arrival was at its assigned destination, and
  no sample contained a conflict or a deadlock.
  No lane change was reversed within five seconds.
- The acceptance found and fixed three defects.
  Any vehicle that would use an involved lane later, at any distance, blocked a
  lane change; this suppressed almost every maneuver in connected networks.
  Drivers held indefinitely for a preferred lane, and they kept a junction claim
  while holding, so other drivers yielded to them.
- A follow-up fixed three more defects.
  Drivers left their turn lane shortly before the turn and had to return.
  A road edit discarded a pass in progress.
  Drivers stopped preparing for turns after about two junctions, so they took
  avoidable detours.
- On a 6 x 6 grid, one fixed step takes about 6 ms with 150 vehicles, 21 ms with
  300, and 55 ms with 500, measured in Node.js on the development machine.
  The long-term 500-vehicle target is therefore not reached yet.
- Target-device performance and physical-device behavior remain unverified.
- Autonomous lane changes stay experimental.
  They were turned on by default later, when drivers learned to overtake.

## References

- [Architecture overview](../architecture/overview.md)
- [Vehicle Routing and lane-change fixture](../features/vehicle-routing.md)
- [Scenarios](../features/scenarios.md)
- [Longitudinal marking management](./longitudinal-marking-management.md)
- [Traffic Lights](../features/traffic-lights.md)
- [Testing guide](./testing.md) and [E2E testing](./e2e-testing.md)
