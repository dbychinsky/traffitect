# Urban Pedestrian Crosswalks

## Scope

The current milestone derives visual pedestrian crosswalks for eligible urban
multi-road junctions.

Crosswalks are semantic crossing areas.
They are not stored as mutable road-network objects and are not reduced to a
collection of independent white rectangles.
The derived identity is `crosswalk:<junction-id>:<segment-id>`.

The milestone does not implement pedestrians, pedestrian movement, pedestrian
signals, accessible ramps, or vehicle interaction with pedestrians.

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
Candidate areas are rejected when the road is too short or the generated area
would overlap another generated crosswalk.

## US presentation

The US road-marking standard defines the continental-style presentation:

- white rectangular bars;
- bars parallel to the local vehicle direction;
- deterministic bar width and lateral gap;
- a fixed crossing depth;
- no terminal fragments.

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
No sidewalk mesh or additional asphalt is created for the crossing.

The current limitation is that curb ramps and detailed sidewalk transition
geometry are not implemented.

## STOP and YIELD

Crosswalks are derived independently from signs and remain after a sign is
removed.
When a STOP or YIELD sign exists, its shared approach anchor reserves a
clearance before the crosswalk.
The resulting order in vehicle travel direction is:

1. STOP line or YIELD shark teeth;
2. crosswalk bars;
3. junction conflict area.

Vehicles do not react to crosswalks in this milestone.
Existing STOP, YIELD, routing, and junction-admission behavior is unchanged.

## Lifecycle and future editing

The semantic layout is rebuilt from the current road network after road
construction, deletion, junction reconstruction, and undo/redo.
No generated crosswalk state is stored in `RoadNetwork`.

Future marking management can use the stable semantic identity to enable,
disable, move, replace, or manually add crossings without coupling those
operations to the US stripe geometry.
