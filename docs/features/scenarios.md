# Scenarios

The scenario button in the top bar loads a scenario into the existing road editor:

- New Town is the start of a town: a highway, a narrow Main Street, and one crossing
  in the centre of the map with a shopping center, a medical center, the police,
  and the fire station.
  The fire station has brick walls, a red gable roof, two drive-through bays,
  and the name of the town in a framed board beside a fire helmet with crossed
  axes. The canopies over the gates and the porch have metal seams and gutters.
  Two [fire engines](./emergency-vehicles.md#fire-station) stand in the bays, and a
  ladder truck stands in a red frame on the yard.
  An asphalt yard with a marked helipad and a decorative water tank with a pump
  lies behind the station.
  The helipad is scenery and does not support aircraft.
  The fire and police stations have flagpoles.
  Their flags and the medical center flag hang with a slight droop and ripple,
  including when the system requests reduced motion.
  The medical center has its name on the entrance canopy and a smaller hanging
  flag on a wall bracket.
  The station and its yard form one site, which begins at the same distance from
  Main Street as the medical center.
  The yard has one driveway to Main Street, straight to the gates. The ground
  before the gates and the office door has yellow no-parking markings.
  The police station also has a marked no-parking zone before its rear wing.
  These markings are visual and do not add parking restrictions to traffic.
  The other side of the fire station yard has a red space for ambulances, two accessible
  spaces, and two more; further spaces lie along the street. A curb surrounds the
  asphalt.
  Ambulances on a call stop in the red space; visitor
  traffic does not use the spaces yet.
  At vehicle approaches, the road's sidewalk slopes down to the road edge.
  This is visual geometry and does not change traffic routing.
  Parking and station entrance asphalt uses the road's surface textures.
  The shopping center is a long two-storey building with four shops, a cafe, and
  offices above them.
  It faces Main Street behind planted areas, with a concrete walkway along the
  shops, two paths to the sidewalk, and benches set into the planting.
  The walkway and the cafe terrace with six tables are laid with muted brick
  pavers.
  Its parking with 19 spaces and a service yard with a delivery gate lie behind
  the building. The entrance is on Central Avenue, and a walkway beside the
  building connects the parking with the shops.
  The yard is scenery: no vehicle delivers goods.
  Eight [small businesses](./small-businesses.md) with parkings line both sides of
  Main Street on the way to the highway.
  All sites stand close to the streets and leave room for the widest road,
  with three lanes on their side.
  All sites share the ground of the map.
  On Main Street, neighbouring sites stand close together, share hedges, and have
  belts of [greenery](./adaptive-landscaping.md) behind them.
  It gives way to a wider road.
  Visitors from the highway park at the store, at the small businesses, at the
  medical center, and at the police station.
  The medical center also has a small paved park with benches and flower beds.
- Maple Street is a quiet residential street behind the fire station.
  It leaves the central street at a stop sign and has residential sidewalks.
  Eight detached houses stand there, four on each side, each with a driveway for
  two cars.
  Their lots stand back from the street, so that it can become wider.
  They are only scenery: no trips start or end there yet.
- Birch Lane is the second residential street, next to Maple Street.
  It leaves the extended central street at a stop sign, ends in a turning
  circle, and has residential sidewalks.
  The eight separate [house architectures](../game-design/visual-style.md#houses)
  stand there, four on each side, each with a driveway and a footpath.
  Their yards do not start trips either.

Other scenarios can be imported as [map files](./map-files.md).
A scenario uses the same road construction, intersection editing, and traffic
controls as Sandbox.
The bundled scenario buttons load without confirmation and reset traffic.
Switching scenarios also discards edits to the current scenario.
Map loading shows an indicator while the operation is in progress.

The game preserves the Sandbox road network and undo and redo history in memory.
Returning to Sandbox restores that state.
The current scenario edits and active traffic are discarded after confirmation.
Restarting the scenario also requires confirmation and restores its original
network and camera.

A scenario can have [goals](./scenario-goals.md) without a time limit.

Scenario state and the preserved Sandbox state do not survive a page reload.
Export the scenario to a map file to keep it.

The automated tests use a second scenario, North Village.
It is not part of the game:
[`north-village.json`](../../src/test/fixtures/north-village.json).

## Traffic locations and trip relationships

A scenario defines semantic traffic locations.
A location is residential, employment, or an external connection, and it has one
of two kinds of access:

- `accessPoints` refer to road segments and boundary nodes.
  Vehicles appear and disappear there.
- `parkingIds` refer to driveways, forecourts, and parking lots of the scenery.
  [Town traffic](#town-traffic) moves these vehicles.

The access points refer to road segment and boundary node IDs, not generated
lane IDs.
When a new side road splits the road of an access point, the piece at the
boundary node serves it.
The location and trip relationship IDs remain part of the scenario definition
when the road network is edited or the scenario is restarted.

Trip relationships connect an origin with a destination and have a weight.
The collapsible Traffic demand panel lets players set each runtime weight to an
integer from 0 to 100 and displays its effective percentage of enabled demand.
The immutable scenario definition retains the defaults.
The panel is available only in a scenario and is collapsed by default.
On a small screen, the "Open traffic demand" button opens it.
These are gameplay tuning values, not traffic survey data.
Seeded weighted selection makes the request sequence reproducible.
Traffic intensity changes the overall request frequency; demand weights only
change the relative distribution and do not add another intensity setting.
A zero weight disables new requests for that relationship.
When all weights are zero, no new requests are generated.
Existing pending trips are preserved and may still be served after their
relationship is disabled.

Arrival and departure lanes are resolved from the current `RoadNetwork` and
`LaneGraph` each time they are requested.
The resolver uses the existing lane endpoint discovery and route finder, so
road direction, effective lane connections, trajectory validity, and
Lane Connector restrictions determine legal access and routes.
Removed access and unreachable destinations return explicit unavailable
results; trips are not redirected to other locations.
Legal route alternatives are balanced across reachable origin and destination
access-point pairs, rather than always selecting the shortest access pair.

Automatic scenario traffic uses the existing fixed-step generator and
collision-safe vehicle spawning.
Each generated trip uses its selected relationship as the destination.
Detours preserve the assigned lane position rather than selecting another exit.
Pending demand is bounded to 64 trips.
Trips that exceed the pending limit are counted as rejected instead of being
silently discarded.
Blocked spawn attempts remain pending and are retried fairly alongside other
origins.
Unreachable pending routes remain pending, are counted on each unavailable
route check, and are recalculated after a road network change.
Active vehicles keep their simulation state during road edits; the simulation
reconciles their routes against the edited lane graph.
Stopping automatic spawning stops new requests and admissions while active
vehicles continue to completion.
Scenario restart restores the default weights and resets the seeded demand
sequence and its accounting.
Changing weights does not reset active vehicles, pending trips, cumulative
accounting, random sequence state, trip identifiers, or cached routes.
Road edits, pause, and resume preserve the configured weights.
Returning to Sandbox restores no scenario demand controls or active demand
configuration.

Demand accounting is available to development inspection tools, not as a
player-facing statistics dashboard.
It records requested, pending, spawned, and completed trips by relationship,
as well as unavailable-route checks, blocked spawn attempts, and pending-limit
rejections.
Completion accounting requires a completed vehicle to reach the end of a
currently valid arrival lane at the relationship's destination location.
Any valid access point of that semantic location is accepted.
Completion at another location or before the arrival endpoint is not counted.

## Town traffic

A location with `parkingIds` consists of buildings.
[`townTraffic.ts`](../../src/traffic/parking/townTraffic.ts) owns its cars:

- Each parking space of a residential location owns one car.
  The bundled map has no residential location.
  The vehicle keeps its ID, type, and colour for all trips.
- A requested trip from homes starts with a parked car.
  Without a free car or a free space at the destination, the request waits.
- About one car of twenty has a permit for people with disabilities.
  It depends on the car and the seed, so a car keeps it for all trips.
  A car with a permit takes a marked space, or an ordinary one when all marked
  spaces are taken.
  Other cars never take a marked space; their trip waits for an ordinary one.
  The permit is not visible on the car.
- A trip from an external connection creates a visitor, who leaves the map on the
  same connection after the visit.
- The way back is a separate trip of the same relationship in the accounting.
- A car backs out of a driveway and drives forward out of a parking lot.
  It waits for a gap in the traffic and does not make others brake hard.
- A driver prefers the near side of the road and crosses the opposite lane only
  when the way along the near side is more than 30 units longer.
- The entrance uses the closest current road, so it survives road edits.
  A home without a road has no trips.
- When a road edit ends a trip, a resident starts again at home and a visitor
  disappears.

`VehicleSimulation` moves the cars on the road.
Between a lane and a parking space, a car follows a fixed curve and does not
react to other vehicles.
A driveway beside a
[width transition](./vehicle-routing.md#width-transitions) is reached along the
lane connection.
Parked cars are drawn but are not part of the simulation.

The origin of trips with parking spaces must be a residential location.

In a town, all cars of the homes may drive at the same time, but at most 200.
Trips are requested twice as often as on other maps, which allow 50 vehicles.
[`trafficVolume.ts`](../../src/gameplay/trafficVolume.ts) defines both values.

## Location presentation

The scenario interface displays all semantic traffic locations.
Residential and employment locations use muted green and blue accents.
External connections use neutral styling.
A location of buildings has one label in their middle.
Every other location has compact arrival (`IN`) and departure (`OUT`) markers at
its road access points.
Access markers resolve from the current road network and lane graph.
Unavailable access is shown as inactive, while location labels retain a
last-known anchor if a referenced node is removed.
The Show traffic locations checkbox hides labels and access markers without
changing traffic demand or simulation state.
The presentation is scenario-only and returns to its visible default after
loading or restarting a scenario.
The initial scenario camera zooms out on narrow portrait screens to keep the
location labels in view.
