# Longitudinal Road Marking Management

## Scope

This submilestone (018.2) lets the player configure individual longitudinal
marking lines on a whole road segment or on a section of it.
It extends the existing semantic marking configuration, generator, and compact
HUD.

Lane changing, overtaking, lane-use arrows, traffic lights, new signs,
pedestrian simulation, European standards, and freehand painting remain out of
scope.
Vehicles, routing, lane connectivity, and junction priorities are unchanged.

## Semantic ownership

A logical line belongs to one segment and is derived from the road profile:

| Line         | Role                         | Exists on                               |
| ------------ | ---------------------------- | --------------------------------------- |
| `edge:left`  | `road-edge`                  | every profile                           |
| `edge:right` | `road-edge`                  | every profile                           |
| `center`     | `opposing-direction-divider` | two-way profiles                        |
| `divider:n`  | `lane-divider`               | boundaries between same-direction lanes |

Sides and divider numbers are relative to the segment direction from its start
node to its end node. Right is the positive XZ normal `(-z, x)`, the side lane
placement uses. Dividers are numbered from left to right.
The lines come from the lane layout, not from the regional presentation, so a
stored line keeps its identity in another region.
`getLongitudinalMarkingBoundaries` in
`src/roads/markings/longitudinalMarkingBoundaries.ts` defines them.
For asymmetric bidirectional profiles, its lane counts and pavement boundaries
come from `getRoadProfileDescriptor`; the reference path is the opposing-flow
divider and the two edges retain their signed offsets.

## Interval configuration

`RoadMarkingConfiguration.longitudinalMarkings` stores intervals:

```ts
{
    segmentId, boundary, role,
    startDistance, endDistance,   // along the segment path from its start node
    pattern,                      // dashed | solid | double-solid | solid-dashed | disabled
    solidSide?,                   // left | right, only for solid-dashed
}
```

No geometry, polygon, or world coordinate is stored.
Every edit goes through `applyLongitudinalMarkingEdit`:

- The new configuration replaces only the overlapped parts of earlier
  intervals of the same line. Other parts stay unchanged.
- `automatic` removes overrides only inside the selected interval.
- Touching intervals with the same configuration are merged.
- Intervals of one line never overlap.
- An interval shorter than 0.05 scene units, an unknown segment or line, a
  role that does not match the line, or a `solid-dashed` line without its
  solid side is rejected.
- Other marking categories are always written back unchanged.

## Resolution and geometry

`resolveSectionLongitudinalOverrides` converts segment distances to distances
along the rendered section, which starts where the junction trims the segment.
It skips an interval whose line no longer exists on the profile or whose
pattern the regional standard does not permit for the line role. Such an
interval stays stored, and the line keeps its automatic pattern.

`buildRoadMarkings` receives the section intervals.
For each line with an interval, it builds the automatic pattern of that line as
intervals: approach solid, dashed middle, and approach solid for a dashed lane
line; one double-solid interval for an opposing-direction divider; one solid
interval for an edge.
The overrides replace these intervals within the same clipping limits that the
automatic line uses:

- junction boundaries and pavement edges;
- the crosswalk inset at a junction;
- the STOP or YIELD marking inset of the approach;
- mid-block crosswalks, which split the line afterwards.

Lines without an override take the existing code path, so their geometry and
identifiers are unchanged.
Patterns reuse the existing primitives: `solid-line`, `dashed-line`, and
`double-solid-line`. A `solid-dashed` line is a solid and a dashed stroke at
the regional double-line spacing. Colours, widths, dash lengths, and gaps come
from the standard and are never exposed.

Overrides apply to road sections only. Lines inside a curved junction path or
a profile transition remain automatic.
Asymmetric lines use the same override and clipping pipeline as symmetric and
one-way lines.

## Regional marking compatibility

`RoadMarkingStandard.longitudinalPatterns` lists the permitted patterns per
role. The US profile follows MUTCD Part 3:

| Role                         | Permitted patterns                               |
| ---------------------------- | ------------------------------------------------ |
| `opposing-direction-divider` | dashed, solid and dashed, double solid, disabled |
| `lane-divider`               | dashed, solid, double solid, disabled            |
| `road-edge`                  | solid, disabled                                  |

A single solid yellow centre line and a dashed edge line are not offered.

Approach policy: the solid part of a lane line before a junction is editable.
It is an MUTCD guidance value and part of the automatic pattern, so an explicit
player action can replace it. The clipping at junctions, crosswalks, and STOP
or YIELD markings is mandatory and cannot be overridden.

## Editor interaction

The Markings catalogue has a Lines card. The contextual window offers:

- configuration icons: Automatic, Dashed, Solid, Double solid, Solid and
  dashed, No line;
- Segment or Section scope;
- the solid side of a Solid and dashed line, shown only for that pattern.

The pointer selects the logical line nearest to it on the road under it, so a
disabled line stays selectable. A green stroke highlights only that line over
the interval the next click edits; it turns red where the configuration is
not permitted. A short message above the controls explains why.

Segment scope commits the whole line with one click.
Section scope takes two clicks. After the first, the second point is projected
onto the same line, in either direction, with a continuous preview.
Escape discards the first point, then leaves the tool, then closes the
catalogue. The network does not change during a preview, and each commit is one
undo entry. The tool settings stay for the session.

## Network mutation lifecycle

- Segment split: an interval moves to the piece that contains it. An interval
  across a split point becomes one interval per piece. Distances follow the
  physical path lengths of the pieces, including curves. Pieces keep the
  original direction, so line identities and solid sides are unchanged.
- Partial road removal: intervals are clipped to the retained range and shifted
  to its start, so the edited section keeps its physical place.
- Road extension and junction reconstruction keep the segment, so intervals
  stay. The rendered section start is recalculated, so the intervals keep their
  segment position.
- Deletion and profile changes: pruning removes intervals whose segment is gone
  or whose line or role no longer exists on the profile. An interval is never
  moved to another line.
- Undo and redo restore full network snapshots.
- JSON export contains the intervals. Import validates segment, line, role,
  pattern, solid side, distances, and overlap. Older files keep automatic lines.

A marking edit changes only the marking configuration, so running vehicles
keep going (see the 018.1 report).

## Lane-changing semantics

`getLongitudinalMarkingSideLines` describes the line a vehicle sees from each
side: none, dashed, solid, or double solid. `getLongitudinalCrossingIntervals`
returns the configured intervals of one line with these side lines.
These configured intervals do not include automatic patterns.
`resolveSectionLaneDividerIntervals` exposes effective automatic and overridden
same-direction divider intervals from the existing marking construction path.
They use section reference-path distances and exclude clipped or crosswalk
areas.
`evaluateLaneChangeMarkingEligibility` uses the network, graph, layout,
effective crosswalks and standard to evaluate a point in untrimmed segment
distance.
The input snapshots must describe the same network.
The query rebuilds marking descriptions and is not designed as a per-frame
traffic simulation operation.
Dashed and disabled permit a crossing on an otherwise eligible section.
Solid and double-solid prohibit it.
Unknown geometry and opposing or non-adjacent lanes fail closed.
At a transition, a prohibited neighboring interval takes precedence.
Single-solid prohibition is a conservative simulator policy, not a universal US
legal claim.
The point query itself does not validate a full crossing.
Experimental simulations receive an immutable precomputed marking snapshot.
They check the complete piecewise-linear maneuver against divider intervals
using a circumscribed disk that contains the vehicle footprint.
Prohibited and unknown intervals fail closed, including narrow intervals
between trajectory samples.
The conservative disk can reject an otherwise permissible maneuver.
Admission is rechecked on the rebuilt trajectory after signaling.
The snapshot must match the lane graph and layout and must be rebuilt after
network or marking changes.
Autonomous gameplay does not use this experiment.

## Test results

New tests:

- `longitudinalMarkingManagement.test.ts`: profile lines, whole and partial
  intervals, overlap replacement, partial restore, merging, both orientations,
  invalid edits, split through and outside an interval, partial removal,
  deletion and profile-change pruning, preservation of crosswalk, STOP, and
  YIELD configuration, unchanged automatic markings, regional colours, partial
  rendering, solid side geometry, disabled edge, independent dividers, junction
  and STOP clipping, crosswalk splitting, forbidden pattern fallback, curved
  one-way road, unchanged geometry and lane graph, and side lines.
- `longitudinalMarkingEditing.test.ts`: line selection, disabled line
  selection, fixed second point, segment edit with undo and redo, section edit
  in both directions, discarded section start, forbidden pattern, solid side,
  and tool switching.
- `devNetworkExport.test.ts`: round trip and invalid intervals.
- `EditorHud.test.tsx`: catalogue entry, controls, and Escape order.

The full Vitest suite, TypeScript checking, ESLint, Prettier, and the
production build passed. The delivery report lists the final count.

Browser check on the development server with the curved four-lane junction
fixture, using real canvas clicks:

![Whole-segment double solid centre line](images/marking-0182-segment-double-solid.jpg)
![Section preview on a curved road](images/marking-0182-section-preview-curved.jpg)
![Solid and dashed sections with both orientations](images/marking-0182-asymmetric-orientation.jpg)
![Pattern not permitted for a lane divider](images/marking-0182-not-permitted.jpg)
![One lane divider disabled](images/marking-0182-disabled-divider.jpg)
![Lane divider restored](images/marking-0182-restored-divider.jpg)

The double solid centre line stops at the crosswalk in the first image.
The catalogue with the Lines card is visible in every image.

Verification limitations: the orientation change is small at the default
camera distance, so the solid side was verified by automated geometry tests.
No Playwright suite exists.

## Known limitations

- Lines inside curved junction paths and profile transitions stay automatic.
- A pattern the region does not permit stays stored but has no effect.
- Section points snap to the pointer projection, not to dash boundaries.
- Lane changing does not read the configuration yet.

## Manual acceptance checklist

- [ ] Replace a whole centre line and a whole lane divider.
- [ ] Edit a section in both pointer directions and cancel one with Escape.
- [ ] Apply both solid and dashed orientations and check the solid side.
- [ ] Disable a road edge, select it again, and restore it.
- [ ] Edit two parallel dividers independently.
- [ ] Confirm lines stop at junctions, crosswalks, and STOP or YIELD markings.
- [ ] Split a road through an edited section and remove part of a road.
- [ ] Verify undo, redo, export, and import.
- [ ] Confirm crosswalk, STOP, and YIELD settings stay unchanged.
- [ ] Confirm traffic keeps running while lines are edited.
