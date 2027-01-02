# Map Files

Maps can be saved to a file and loaded again.
Open "Files" in the status strip and choose "Export roads", "Export scenario",
or "Import from file".
The controls are part of the desktop interface; the mobile layout does not show
them yet.

- In Sandbox, the export contains the road network with its markings, signs,
  lane connections, and traffic signals, the [depots](./road-service-depot.md),
  and the [scenery](#scenery).
- In a scenario, the export contains the complete scenario: the current roads
  depots, and scenery, the camera, the traffic locations, the trip relationships with the current
  demand weights, and the demand seed.
  Active vehicles and the elapsed simulation time are not saved.

Importing a road network replaces the current map and can be undone.
Importing a scenario asks for confirmation, resets traffic, and preserves the
Sandbox map.
The bundled scenario buttons reset traffic without confirmation.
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
| `scenery`  | Optional; a list of buildings and surroundings  |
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

Earlier versions could leave a road end beside a junction without connecting it.
Importing a road network connects such ends; scenario files are not changed.

Road network JSON without the header is still accepted, because earlier versions
copied networks in that form.

The bundled map is such a file, and its content is not defined in code:
[`new-town.json`](../../src/gameplay/scenarios/new-town.json).

Some optional fields were added later, and files without them stay valid:

- `speedLimit` of a road segment is a
  [limit in mph](./highways-and-speed-limits.md#speed-limits) from 15 to 70 in
  steps of 5.
  Without it, the road profile sets the limit.
- `sidewalkType` of a road segment is `none`, `urban`, or `residential`, see
  [Sidewalk types](./road-editor.md#sidewalk-types).
  Without it, the sidewalk is urban. Saved files omit this default.
- `isTurningCircle` of a road segment is `true` for a part of a
  [turning circle](./road-editor.md#turning-circles).
- `parkingIds` of a traffic location lists the scenery objects where its cars
  park.
  The IDs must be unique, and an ID of a removed object has no effect.

## Scenery

Each object in `scenery` has these fields:

| Field             | Value                                                      |
| ----------------- | ---------------------------------------------------------- |
| `id`              | Unique text                                                |
| `kind`            | A name from `SCENERY_KINDS`, such as `pharmacy` or `hedge` |
| `position`        | Centre of the object, with `x` and `z`                     |
| `rotationRadians` | Rotation; at zero, the front faces negative z              |
| `variant`         | Optional; the number of the appearance, 0 by default       |

[`scenery.ts`](../../src/scenery/scenery.ts) defines the category, the bounds,
and the number of variants of each kind.
The bounds are not saved, so an object always has the size of its model.
Objects may overlap roads and each other.
Files without `scenery` were saved by earlier versions and contain none.

The object `id` identifies one instance in the map.
Its `kind` identifies a model.
The asset gallery shows it with the ID `scenery-<kind>`.
Kinds that the game had earlier, such as homes, are left out when a file is opened;
the rest of the map loads normally.
Several instances can use the same kind.
To remove an object, remove its entry from `scenery`.
To replace it, change `kind` and select a valid `variant`, retaining the instance
ID if other scenario data should keep referring to it.
Review its footprint, parking and emergency access, and any scenario references:
changing the model does not automatically repair those relationships.
Buildings and their built-in yards, markings, and plants are single objects.
Roads, depots, and traffic have separate map and simulation representations.
