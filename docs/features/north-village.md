# North Village

The game mode menu beside the game title loads North Village or
[Pine Creek](./pine-creek.md) into the existing road editor.
The map uses the same road construction, intersection editing and traffic
controls as Sandbox.
Select "Load North Village" and confirm the traffic reset to start.
The scenario starts with the camera at its configured overview.

The game preserves the Sandbox road network and undo and redo history in memory.
Returning to Sandbox restores that state.
The current scenario edits and active traffic are discarded after confirmation.
Restarting the scenario also requires confirmation and restores its original
network and camera.
Traffic is reset when changing modes or restarting.

The scenario has [goals](./scenario-goals.md) without a time limit.

Scenario state and the preserved Sandbox state do not survive a page reload.
Export the scenario to a [map file](./map-files.md) to keep it.

The scenario is defined by
[`north-village.json`](../../src/gameplay/scenarios/north-village.json), not by
code, and other scenarios can be imported in the same format.

## Traffic locations and trip relationships

North Village defines four stable semantic traffic locations:

| Location                                        | Type                | Road access                                                                                      |
| ----------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------ |
| Residential area (`residential`)                | Residential         | `residential-north-road` at `residential-north`; `residential-south-road` at `residential-south` |
| Employment area (`employment`)                  | Employment          | `employment-north-road` at `employment-north`; `segment-1` at `employment-south`                 |
| Western external connection (`west-connection`) | External connection | `western-connection` at `west`                                                                   |
| Eastern external connection (`east-connection`) | External connection | `eastern-connection` at `east`                                                                   |

Every location supports both arrivals and departures.
The access points refer to road segment and boundary node IDs, not generated
lane IDs.
When a new side road splits the road of an access point, the piece at the
boundary node serves it.
The semantic location and trip relationship IDs remain part of the scenario
definition when the road network is edited or the scenario is restarted.

The initial origin-destination relationship weights are:

| Origin                      | Destination                 | Role               | Default weight |
| --------------------------- | --------------------------- | ------------------ | -------------: |
| Residential area            | Employment area             | Primary commute    |             50 |
| Western external connection | Employment area             | Primary commute    |             20 |
| Eastern external connection | Employment area             | Primary commute    |             15 |
| Employment area             | Residential area            | Limited reverse    |              6 |
| Employment area             | Western external connection | Limited reverse    |              2 |
| Employment area             | Eastern external connection | Limited reverse    |              2 |
| Western external connection | Eastern external connection | Limited background |              3 |
| Eastern external connection | Western external connection | Limited background |              2 |

The collapsible Traffic demand panel lets players set each runtime weight to an
integer from 0 to 100 and displays its effective percentage of enabled demand.
The immutable scenario definition retains the defaults shown above.
The panel is available only in North Village and is collapsed by default.
On a small screen, the "Open traffic demand" button opens it.
These are gameplay tuning values, not traffic survey data.
Seeded weighted selection makes the request sequence reproducible.
Traffic intensity changes the overall request frequency; demand weights only
change the relative distribution and do not add another intensity setting.
A zero weight disables new requests for that relationship.
When all weights are zero, no new requests are generated.
Existing pending trips are preserved and may still be served after their
relationship is disabled.

For example, the western external-to-employment route enters through
`western-connection`, follows `western-main` to `central-junction`, traverses
the northern one-way loop, then reaches one of the employment access roads.
The direct road between `central-junction` and `employment-junction` is one-way
toward the west, so only westbound traffic can use it.
Residential trips use either residential access road before joining the
network toward the employment area.

Arrival and departure lanes are resolved from the current `RoadNetwork` and
`LaneGraph` each time they are requested.
The resolver uses the existing lane endpoint discovery and route finder, so
road direction, effective lane connections, trajectory validity, and
Lane Connector restrictions determine legal access and routes.
Removed access and unreachable destinations return explicit unavailable
results; trips are not redirected to other locations.
Legal route alternatives are balanced across reachable origin and destination
access-point pairs, rather than always selecting the shortest access pair.

Automatic North Village traffic uses the existing fixed-step generator and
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

## Location presentation

The scenario interface displays all four semantic traffic locations.
Residential and employment locations use muted green and blue accents.
External connections use neutral styling.
Each location has compact arrival (`IN`) and departure (`OUT`) markers at its
configured road access points.
Access markers resolve from the current road network and lane graph.
Unavailable access is shown as inactive, while location labels retain a
last-known anchor if a referenced node is removed.
The Show traffic locations checkbox hides labels and access markers without
changing traffic demand or simulation state.
The presentation is scenario-only and returns to its visible default after
loading or restarting North Village.
The initial scenario camera zooms out on narrow portrait screens to keep all
four location labels in view.
