# Asymmetric Road Profiles 020.8.1

## Status

The 020.8.1a profile model is implemented.
The wider 020.8.1 feature remains incomplete.
Asymmetric road profiles are not available for construction or import.

## Profile model

`getRoadProfileDescriptor` in `src/roads/model.ts` describes the lane counts,
lane width, directional paved widths, total paved width, signed boundary offsets,
lane center offsets, direction mode and asymmetric orientation.
Road width lookup, lane graph offsets and longitudinal marking boundaries use
this descriptor.
The existing lane width is 0.625 world units.

The model-only `AsymmetricRoadProfile` type defines four identifiers.
The first count is forward and the second is backward.

- `asymmetric-1-forward-2-backward`
- `asymmetric-2-forward-1-backward`
- `asymmetric-2-forward-3-backward`
- `asymmetric-3-forward-2-backward`

`RoadProfileDefinition` includes the model-only identifiers, but `RoadProfile`,
road network segments, the editor and the JSON parser do not accept them.
The exhaustive reversal mapping exchanges the counts within each pair.
Reversing twice restores the original identifier.

## Reference path and offsets

The positive normal points right when looking from the segment start to its end.
For bidirectional profiles, the reference path is the boundary between the two
traffic directions.
The left boundary is negative backward lane width and the right boundary is
positive forward lane width.
Bidirectional lane center offsets are ordered from the outermost lane toward
the center in each direction.

Existing one-way profiles retain their centered reference path.
Their lane centers can lie on either side of the path even though all lanes
travel forward.
Their lane centers are ordered from right to left.
Existing profile identifiers, dimensions and offsets are unchanged.

## Remaining work

Road surfaces, junctions, curbs, markings, crossings and traffic control
infrastructure must use those offsets consistently.
The road network, lane connectivity, preview rendering, editing and import
validation also need support for the new profiles and orientations.
The implementation must be tested with actual vehicle movement, mixed-profile
junctions, persistence and desktop and mobile construction before exposure.
