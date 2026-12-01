# Road Marking Management Foundation

## Scope

This milestone introduces semantic road-marking configuration and implements
crosswalk editing at eligible junction road mouths and urban mid-block road
segments.
It preserves the existing US automatic crosswalk generator, road geometry,
lane graph, traffic signs, and traffic priority behavior.

Traffic lights, pedestrians, manual lane markings, directional arrows, and
pedestrian interaction remain out of scope.

## Architecture

`RoadMarkingConfiguration` is persisted in `RoadNetwork`.
It contains junction overrides and segment-owned placements while keeping the
semantic configuration layer separate from future marking types.

Pavement word placements extend the same configuration with a stable word ID,
template ID, directed lane owner, and distance along the segment.
Their glyph polygons remain derived presentation data.

The supported resolved modes are:

- `automatic` when no override exists
- `custom` when the player explicitly enables an eligible crosswalk
- `disabled` when the player suppresses an automatic crosswalk

Persisted junction overrides contain `{ nodeId, segmentId, mode }`.
Segment placements contain `{ id, segmentId, distanceAlongSegment }`.
They do not contain mesh identifiers, polygons, stripe geometry, dimensions,
or absolute positions.

`resolveRoadCrosswalks` first invokes the existing automatic generator.
It then filters disabled owners to produce the effective layout.
Custom and automatic eligible crossings share the same generator and regional
validation rules.
Segment crossings use the same US stripe generator and pavement width, while
their longitudinal position is resolved from the current road path.

## Ownership and lifecycle

The stable junction owner is `crosswalk:<junction-id>:<segment-id>`.
Segment placements retain a stable ID and physical distance along their
segment path.
Pavement words retain their stable ID while moving to the replacement segment
that contains their physical centre during a split.

Road insertion and removal use the existing `RoadNetwork` mutation pipeline.
During a segment split, an override moves to the replacement segment retaining
the original junction endpoint.
Segment placements move to the replacement containing their measured physical
path distance, including curved segments.
The same pipeline prunes overrides when their node or segment no longer
exists.

Undo and redo restore full immutable network snapshots.
Network JSON import and export include marking configuration.
Import rejects duplicate node and segment IDs, duplicate marking owners and
IDs, and approach controls that do not reference an endpoint of their segment.
Older JSON files without `markingConfiguration` parse without overrides and
therefore retain automatic behavior.

## Editor behavior

The Road tools toolbar has a Markings group with:

- Place crosswalk
- Move crosswalk
- Remove crosswalk
- Restore automatic crosswalk

Pointer movement selects and highlights a junction road mouth or snaps to a
segment path without mutating the network.
Eligible crossings show a translucent placement preview.
Moving a segment crossing uses two clicks: first select the existing crossing,
then select a new eligible position.
An invalid persisted segment crossing remains selectable for removal or moving.
Invalid new approaches cannot commit placement.
A click is the only operation that changes the network and creates history.

## Rendering and traffic integration

`buildMapCrosswalks` now resolves effective crosswalks using the current
network configuration.
The road renderer, crosswalk stripe mesh, longitudinal marking insets,
STOP and YIELD markings, and vehicle crossing-stop construction use that one
result.

Disabling a junction crosswalk removes its stripes and associated crosswalk
insets.
Segment crossings remove longitudinal paint through the crossing area and
resume the same marking after it.
No traffic sign, junction priority rule, lane, or asphalt geometry is removed.
Restoring or custom-placing an eligible crossing restores the same generated
layout and stopping offsets.
Segment crossings do not create vehicle crossing stops.
The US preset derives one W11-2/W16-7P assembly on a one-way crossing and one
for each vehicle direction on a two-way crossing.
These are warning signs, not STOP signs, and are not persisted manual signs.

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
- straight and curved segment placement
- multiple crossings, overlap suppression, and one-way/two-way sign counts
- segment removal, multiple-crossing movement, split remapping, and topology
  stability
- longitudinal marking continuity

Existing crosswalk geometry tests cover one-way approaches, curved and angled
junctions, short approaches, sidewalk constraints, overlap prevention, and
US dimensions.

## Verification

The full Vitest suite passed with 68 files and 752 tests.
TypeScript checking, ESLint, Prettier formatting checks, and the production
build passed.

No repository Playwright suite is configured.
A browser smoke check imported a real three-road junction, activated the
Markings tools, removed one crosswalk through canvas interaction, and restored
automatic behavior.
The rendered stripe disappeared and returned as expected.
The browser reported no console errors.

## Known limitations

Only crosswalk placement is editable; custom dimensions, free rotation, and
non-US standards are not exposed.
There are no pedestrians or pedestrian right-of-way rules.
The prototype does not evaluate visibility, curb ramps, accessibility,
pedestrian demand, or other real-world engineering suitability.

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
- Place crossings on straight and curved roads, including multiple crossings.
- Move one of several crossings on the same segment without creating another.
- Remove an invalid imported segment crossing.
- Confirm signs move/disappear with segment crossings and vehicles do not stop
  solely because a mid-block crossing or W11-2 sign exists.

## Next integration points

STOP and YIELD overrides now extend `RoadMarkingConfiguration`, see
[STOP and YIELD Marking Management](stop-yield-marking-management.md).
Longitudinal line intervals extend it as well, see
[Longitudinal Road Marking Management](longitudinal-marking-management.md).
Future arrow, symbol, text, and signal-controlled marking overrides can extend
it in the same way.
They should follow the same semantic owner, lifecycle remapping, effective
resolution, regional presentation, and shared traffic-consumer flow.

## Pavement word extension

Milestone 019.7 adds the supported pavement word templates STOP, STOP AHEAD,
YIELD AHEAD, SLOW, and ONLY.
The editor resolves lane ownership through the existing lane graph.
STOP and YIELD messages validate against existing traffic-control markings.
ONLY validates against the effective lane movement set.
The messages do not change routing, vehicle behavior, or right-of-way rules.

The existing batched `pavement-symbol` renderer paints the resolved glyph
polygons.
The desktop pointer and mobile target-confirmation paths use the same
selection and validation functions.
SCHOOL, BUMP, and HUMP remain non-editor catalog templates.

## Road Marking Development Checkpoint

- 018.1 - STOP and YIELD marking management: completed.
- 018.2 - Longitudinal marking management: completed.
- 018.3 - Lane-use arrows and movement restrictions: completed and accepted.
- 018.4 - Pavement symbols and text: pending.
- 018.5 - Final road marking integration and verification: pending.

Road marking development resumes at 018.4 after the mobile input prototype is
accepted.
