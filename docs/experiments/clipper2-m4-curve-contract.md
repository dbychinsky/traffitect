# M4 Cubic Curve Contract

## Source-grounded parity

The legacy editor represents a curved road as one source segment with two
stable endpoint node identities and four absolute control points:

```text
P0 = start node
P1 = start control
P2 = end control
P3 = end node
```

The legacy authoring gesture is three clicks in the curved-road tool:

1. Click the start endpoint.
2. Click the quadratic-style bend control point.
3. Click the end endpoint.

The two cubic controls are derived from the bend point with the legacy
two-thirds construction. The preview between the second and third clicks uses
the same cubic source shape and the selected pavement width.

The current editor keeps this workflow inside Build and keeps Straight as the
default. The curve is stored as source geometry, not as a renderer-only
overlay.

## Current source contract

`RoadSegment.geometry` is optional for backward compatibility. Missing geometry
means a straight segment. A cubic geometry stores `startControl` and
`endControl` as absolute world-space X/Z points. Endpoint positions remain the
authoritative `RoadNode` positions.

The current compiler is planar. Legacy nodes and controls with nonzero Y are
rejected at the adapter boundary with a typed diagnostic instead of being
projected silently.

## Geometry strategy

The pure curve module provides deterministic evaluation, tangent/normal
sampling, projection, adaptive flattening, arc-length lookup, reversal and
De Casteljau splitting. Flattening error is tied to the current `SNAP_GRID` and
is bounded by a fixed subdivision depth to avoid unbounded work.

Curved pavement is compiled from the sampled centerline with deterministic
finite-width joins and end caps, then passed through the existing Clipper2
union and exact coverage/triangulation checks. Straight corridors retain the
existing rectangle construction unchanged.

Centerline intersections use the actual source curve and retain normalized
parameters for topology pieces. Bounded refinement uses unnormalized source
derivatives with normalized tangents reserved for direction and corridor work.
Flattened points are only a bounded numerical search structure; they are not
promoted to graph edges.

## IDs, history and future routing

Source segment IDs, endpoint node IDs and profile IDs remain stable. Compiled
piece IDs use the existing source-segment ordering and parameter ordering.
Undo/Redo snapshots clone cubic control metadata together with the source graph.
The compiled mapping remains the boundary for future lane graph and routing
work; visual lane markings are not treated as traffic topology.

## Supported and rejected geometry

Ordinary planar cubics, straight-to-curve crossings and curve-to-curve
crossings are accepted only when their bounded approximation compiles to a
positive-area corridor and passes exact union, partition and triangulation
checks. Non-finite controls, unsafe lattice coordinates, zero endpoint length,
zero endpoint tangents, ambiguous overlaps and unsupported degenerate cases
fail closed with source IDs in diagnostics.
