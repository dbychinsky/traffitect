# Morning Rush

The Game mode panel loads Morning Rush into the existing road editor.
The map uses the same road construction, intersection editing and traffic
controls as Sandbox.
Select "Load Morning Rush" and confirm the traffic reset to start.
The scenario starts with the camera at its configured overview.

The game preserves the Sandbox road network and undo and redo history in memory.
Returning to Sandbox restores that state.
The current scenario edits and active traffic are discarded after confirmation.
Restarting the scenario also requires confirmation and restores its original
network and camera.
Traffic is reset when changing modes or restarting.

Scenario state and the preserved Sandbox state do not survive a page reload.

## Traffic locations and trip relationships

Morning Rush defines four stable semantic traffic locations:

| Location                                        | Type                | Road access                                                                                      |
| ----------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------ |
| Residential area (`residential`)                | Residential         | `residential-north-road` at `residential-north`; `residential-south-road` at `residential-south` |
| Employment area (`employment`)                  | Employment          | `employment-north-road` at `employment-north`; `employment-south-road` at `employment-south`     |
| Western external connection (`west-connection`) | External connection | `western-connection` at `west`                                                                   |
| Eastern external connection (`east-connection`) | External connection | `eastern-connection` at `east`                                                                   |

Every location supports both arrivals and departures.
The access points refer to road segment and boundary node IDs, not generated
lane IDs.
The semantic location and trip relationship IDs remain part of the scenario
definition when the road network is edited or the scenario is restarted.

The initial origin-destination relationships are:

- Primary commute: residential area to employment area.
- Primary commute: western external connection to employment area.
- Primary commute: eastern external connection to employment area.
- Limited reverse trips: employment area to the residential area and both
  external connections.
- Limited background trips: western and eastern external connections in both
  directions.

For example, the western external-to-employment route enters through
`western-connection`, follows `western-main` to `central-junction`, traverses
the `bottleneck`, then reaches one of the employment access roads.
Residential trips use either residential access road before joining the
network toward the employment area.

Arrival and departure lanes are resolved from the current `RoadNetwork` and
`LaneGraph` each time they are requested.
The resolver uses the existing lane endpoint discovery and route finder, so
road direction, effective lane connections, trajectory validity, and
Lane Connector restrictions determine legal access and routes.
Removed access and unreachable destinations return explicit unavailable
results; trips are not redirected to other locations.

This checkpoint defines locations and trip relationships only.
It does not schedule demand, change vehicle spawning, balance traffic
frequencies, render location markers, or expose scenario statistics.
The area labels remain unrendered.
