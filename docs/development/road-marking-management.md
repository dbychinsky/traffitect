# Road Marking Management Foundation

## Scope

This milestone introduces semantic road-marking configuration and implements
crosswalk editing at eligible junction road mouths.
It preserves the existing US automatic crosswalk generator, road geometry,
lane graph, traffic signs, and traffic priority behavior.

Traffic lights, pedestrians, manual lane markings, directional arrows, and
mid-block crossings remain out of scope.

## Architecture

`RoadMarkingConfiguration` is persisted in `RoadNetwork`.
It currently contains crosswalk overrides only, but separates the semantic
configuration layer from future marking types.

The supported resolved modes are:

- `automatic` when no override exists
- `custom` when the player explicitly enables an eligible crosswalk
- `disabled` when the player suppresses an automatic crosswalk

Persisted overrides contain `{ nodeId, segmentId, mode }`.
They do not contain mesh identifiers, polygons, stripe geometry, dimensions,
or absolute positions.

`resolveRoadCrosswalks` first invokes the existing automatic generator.
It then filters disabled owners to produce the effective layout.
Custom and automatic eligible crossings share the same generator and regional
validation rules.

## Ownership and lifecycle

The stable owner is `crosswalk:<junction-id>:<segment-id>`.
The node and segment identify the physical road mouth.

Road insertion and removal use the existing `RoadNetwork` mutation pipeline.
During a segment split, an override moves to the replacement segment retaining
the original junction endpoint.
The same pipeline prunes overrides when their node or segment no longer
exists.

Undo and redo restore full immutable network snapshots.
Network JSON import and export include marking configuration.
Older JSON files without `markingConfiguration` parse without overrides and
therefore retain automatic behavior.

## Editor behavior

The Road tools toolbar has a Markings group with:

- Place crosswalk
- Remove crosswalk
- Restore automatic crosswalk

Pointer movement selects and highlights a junction road mouth without mutating
the network.
Eligible disabled crossings show a translucent placement preview.
Invalid approaches use an invalid marker and cannot commit an edit.
A click is the only operation that changes the network and creates history.

## Rendering and traffic integration

`buildMapCrosswalks` now resolves effective crosswalks using the current
network configuration.
The road renderer, crosswalk stripe mesh, longitudinal marking insets,
STOP and YIELD markings, and vehicle crossing-stop construction use that one
result.

Disabling a crosswalk removes its stripes and associated crosswalk insets.
No traffic sign, junction priority rule, lane, or asphalt geometry is removed.
Restoring or custom-placing an eligible crossing restores the same generated
layout and stopping offsets.

## Automated coverage

Regression coverage includes:

- default automatic resolution
- disabled suppression across geometry rebuilds
- custom restoration
- independent owners
- invalid-owner rejection
- split migration
- orphan cleanup after deletion
- undo and redo
- import and export round-trip
- backward-compatible imports
- shared rendered and simulation crosswalk stop resolution

Existing crosswalk geometry tests cover one-way approaches, curved and angled
junctions, short approaches, sidewalk constraints, overlap prevention, and
US dimensions.

## Verification

The full Vitest suite passed with 67 files and 743 tests.
TypeScript checking, ESLint, Prettier formatting checks, and the production
build passed.

No repository Playwright suite is configured.
A browser smoke check imported a real three-road junction, activated the
Markings tools, removed one crosswalk through canvas interaction, and restored
automatic behavior.
The rendered stripe disappeared and returned as expected.
The browser reported no console errors.

## Known limitations

Only crosswalk overrides are editable.
The UI does not expose custom dimensions, free positioning, rotation,
mid-block crossings, or non-US standards.
There are no pedestrians or pedestrian right-of-way rules.

## Manual acceptance checklist

- Build an eligible multi-road junction with sidewalks.
- Remove one automatic crosswalk and confirm it remains absent after a road
  geometry regeneration.
- Restore automatic behavior and confirm the crossing returns.
- Disable a crossing next to a STOP or YIELD sign and confirm its marking and
  stop position update with the rendered layout.
- Split the approach road and confirm the override remains at the original
  junction mouth.
- Verify undo, redo, export, and import.

## Next integration points

Future STOP, YIELD, lane-line, arrow, symbol, text, and signal-controlled
marking overrides can extend `RoadMarkingConfiguration`.
They should follow the same semantic owner, lifecycle remapping, effective
resolution, regional presentation, and shared traffic-consumer flow.
