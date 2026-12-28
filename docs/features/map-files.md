# Map Files

Maps can be saved to a file and loaded again.
Open "Files" in the status strip and choose "Export roads", "Export scenario",
or "Import from file".
The controls are part of the desktop interface; the mobile layout does not show
them yet.

- In Sandbox, the export contains the road network with its markings, signs,
  lane connections, and traffic signals, and the
  [depots](./road-service-depot.md).
- In a scenario, the export contains the complete scenario: the current roads
  and depots, the camera, the traffic locations, the trip relationships with the current
  demand weights, and the demand seed.
  Active vehicles and the elapsed simulation time are not saved.

Importing a road network replaces the current roads and depots and can be undone.
Importing a scenario asks for confirmation, resets traffic, and preserves the
Sandbox roads, exactly like loading North Village.
An invalid file changes nothing and reports the first problem.

## Format

A map file is JSON with this header:

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| `format`   | `traffitect-map`                                |
| `version`  | `1`                                             |
| `kind`     | `road-network` or `scenario`                    |
| `network`  | The road network                                |
| `depots`   | Optional; a list of road service depots         |
| `scenario` | Only in scenario files; the scenario definition |

The `scenario` object has `id`, `name`, `description`, `camera`,
`trafficLocations`, `trafficRelationships`, `trafficDemand`, and optional
[`goals`](./scenario-goals.md#definition).
Demand weights are integers from 0 to 100.
Every relationship must connect two different known locations.
A location may refer to a removed road; its access is then unavailable, as after
the same edit in the game.

Each depot has a unique `id`, a `position` with `x` and `z`,
`rotationRadians`, and `vehicles` with the
[fleet](./road-service-depot.md#fleet).
Depots without `vehicles` receive the starting fleet.
A vehicle with the state `working` also has a `workZone` with a `position` and
`rotationRadians`.
Files without `depots` were saved by earlier versions and contain none.

Road network JSON without the header is still accepted, because earlier versions
copied networks in that form.

North Village itself is such a file:
[`north-village.json`](../../src/gameplay/scenarios/north-village.json).
Its content is not defined in code.
