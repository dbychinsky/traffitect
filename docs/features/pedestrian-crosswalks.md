# Urban Pedestrian Crosswalks

## Scope

The current milestone derives visual pedestrian crosswalks for eligible urban
multi-road junctions and supports manually placed mid-block crossings on urban
road segments.

Crosswalks are semantic crossing areas.
Their geometry is not stored as mutable road-network objects and is not reduced
to a collection of independent white rectangles.
Junction identity is `crosswalk:<junction-id>:<segment-id>`.
Segment-crosswalk identity is stored separately and includes the owning
segment and physical distance along its path.

The milestone does not implement pedestrians, pedestrian movement, pedestrian
signals, accessible ramps, or vehicle interaction with pedestrians.
Vehicles that wait at a junction stop just behind the crosswalk of their
approach, or behind the STOP or YIELD line in front of it, as described in
[Vehicle Routing](vehicle-routing.md).

## Generation

`src/roads/markings/crosswalkMarkings.ts` derives crosswalks from the shared
`RoadRenderLayout` and `LaneGraph`.
Only multi-road junction polygons are eligible.
Degree-two curved joins and dead ends do not generate crosswalks.

One crosswalk is considered for every physical road mouth with an incoming or
outgoing lane.
For two-way roads, all lane endpoints at the mouth determine the curb-to-curb
span, so a two-lane crossing covers both vehicle directions.
For one-way roads, an outgoing-only mouth remains eligible.

The crossing is placed outside the authoritative junction boundary.
It uses the local lane tangent and the actual lane endpoint positions, rather
than world-axis assumptions.
When several short wide-road junctions are connected in a dense cluster, their
junction trims are reduced so the visible paved areas do not merge into one
oversized intersection.
The contour of such a compact junction can overlap its road mouths and then has
no road openings.
Crosswalks are still built there and skip the sidewalk corner check, which needs
an opening.
An approach that meets the junction at an acute angle has a slanted junction
boundary.
The crossing is moved away from the junction in
steps of 0.02 until every corner keeps the regular junction clearance to the
sampled boundary, so it does not hang over the end of the lane markings.
A crossing at a perpendicular mouth keeps its regular position.
The same search also moves it until it no longer overlaps a crossing that was
already generated.
At an acute crossing, two neighbouring approaches would otherwise share the
narrow corner between them, and the later one would be dropped.
The edge, divider and arrow markings of the crossed section end at the
road-side edge of the crosswalk instead of at the junction boundary, so they do
not continue past the crossing into a slanted junction mouth.
Candidate areas are rejected when the road is too short, when no clear position
exists on the road, when either adjacent sidewalk corner is too short, or when
separate road mouths leave less than 20 degrees between their sidewalk
directions.
This prevents a crosswalk from competing with a neighbouring approach in a
narrow Y or close-angle junction.
Generated areas also cannot overlap another generated crosswalk.
Ordinary angled T junctions and curved junctions remain eligible when their
sidewalk corners have enough usable length.

## Mid-block placement

Segment crossings are placed on the existing pavement without creating nodes,
splitting segments, or changing lane connectivity.
The crossing is perpendicular to the local straight or curved path and spans
the current pavement width.
The editor rejects positions outside the rendered road section, positions
inside junction pavement, overlapping crossings, and placements that cannot
hold the standard crossing depth or stripe width.
Multiple crossings may share one segment.

Segment placement is semantic: the configuration stores a segment ID, stable
crossing ID, and physical path distance rather than world coordinates.
When a segment is split, the crossing is assigned to the replacement piece
using measured path lengths, including for curves.
Road deletion prunes orphaned records.
These checks are prototype geometry checks; real-world engineering suitability,
visibility, accessibility, and pedestrian demand require additional evaluation.

## US presentation

The US road-marking standard defines the continental-style presentation:

- white rectangular bars;
- bars parallel to the local vehicle direction;
- 18 in bars with 24 in gaps;
- a crossing depth of 6 ft, the MUTCD minimum;
- at least three full bars, and no terminal fragments.

A road that cannot hold three bars, or an approach too short for the 6 ft
depth, gets no crosswalk; bars are never narrowed below the standard.
The dimensions and their scene scale are listed in
[Road Markings](road-markings.md).

Stripe quads are derived from the semantic crossing area and rendered in one
batched white mesh.
The geometry is raised by the existing road-marking elevation and does not
modify asphalt geometry.

## Sidewalk relationship

Crosswalk generation is currently enabled only for the `sidewalk` roadside
treatment.
`curb` and `none` explicitly produce no automatic crosswalks because this
milestone does not provide a pedestrian-edge connection for those treatments.

For sidewalk maps, semantic connection points are placed on both pavement
edges.
Stripe bars stop short of the raised sidewalk and curb boundary.
At a [residential sidewalk](./road-editor.md#sidewalk-types), a paved way leads
across the curb and the lawn.

An automatic crossing of a road without a sidewalk is painted only when both
neighbouring roads have one. Its pedestrian signs follow the same rule.
Crossings that the player has placed always stay.
Vehicles stop at the same place for every sidewalk type.
`src/roads/markings/servedCrosswalks.ts` contains this rule.

The current limitation is that curb ramps and detailed sidewalk transition
geometry are not implemented.

## STOP and YIELD

Crosswalks are derived independently from signs: adding, moving or removing a
sign does not move or remove a crosswalk.
A STOP line or YIELD row is drawn at the sign projection onto the approach
lanes. When that position is less than 4 ft before the crosswalk, the marking
is moved back so that it keeps 4 ft behind the road-side edge of the crosswalk.
The resulting order in vehicle travel direction is:

1. STOP line or YIELD shark teeth;
2. crosswalk bars;
3. junction conflict area.

Vehicles do not react to pedestrians in this milestone.
A vehicle that waits at the junction stops behind the crosswalk of its
approach.
At a STOP or YIELD sign it stops behind the painted line instead.

## Editing and lifecycle

The semantic layout is rebuilt from the current road network after road
construction, deletion, junction reconstruction, and undo/redo.

The Markings tool group provides three operations for an eligible road mouth:

- "Place crosswalk" stores a `custom` override.
- "Remove crosswalk" stores a `disabled` override.
- "Restore automatic crosswalk" removes the override.

The default has no stored override and remains automatic.
An override records only the crosswalk owner, the junction node and segment.
The effective layout always reuses the automatic generator and its geometry
validation.
An override may therefore remain stored while a temporary road configuration
makes geometry invalid.

For a segment crossing, "Place crosswalk" creates a new placement.
"Move crosswalk" first selects a persisted segment crossing and then selects
its new eligible position.
"Remove crosswalk" deletes the selected persisted placement even when its
current geometry is temporarily invalid, so a stale record remains recoverable.

When a segment splits, the override moves to the replacement segment that
retains the original junction endpoint.
When the owner node or segment is deleted, the override is removed.
Network import and export include overrides and validate that a junction
override owns an endpoint of its referenced segment.
Older files without the field retain automatic behavior.

Crosswalk editing does not change road geometry, lane connectivity, signs,
junction priority, or pedestrian rules.

Segment crossings do not create vehicle stops.
W11-2 pedestrian warning signs with W16-7P diagonal-arrow plaques are derived
automatically for effective crossings in the US preset.
Junction crossings receive one assembly for their incoming approach.
Segment crossings receive one assembly on a one-way road and one for each
vehicle direction on a two-way road.
Sign positions use the actual signed pavement boundary for their travel
direction, including asymmetric road profiles.
They are warning signs, not STOP signs, and are not persisted as manual
traffic signs.
