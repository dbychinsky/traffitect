# Clipper2 Geometry Contract

This contract is the boundary for a future B1 Boolean replacement. It is not a
request to migrate the current B1-B5 pipeline.

## Coordinate Model

- World X/Z coordinates are converted to integer lattice X/Y coordinates by the
  caller.
- `SNAP_GRID` remains `1e-5` world units.
- One lattice unit represents one `SNAP_GRID` step.
- The conversion frame is explicit and shared by every operand in one Boolean
  operation. The adapter does not derive a new frame per operand.
- Clipper2 receives JavaScript `Number` values that must be safe integers. The
  adapter does not claim the full C++ signed-int64 range.
- X is copied to Clipper2 X and world Z is copied to Clipper2 Y. Results are
  mapped back to X/Z without a geometric axis change.

## Region Model

An integer region is a list of disconnected components. Each component has one
outer ring and zero or more holes.

- Rings contain at least three distinct vertices.
- Consecutive duplicate vertices are removed before the operation.
- Outer and hole winding is canonicalized by the adapter.
- Positive-area geometry is preserved as a component; holes subtract area.
- Empty successful results are valid for disjoint intersection and difference.
- A positive-area single input must not become an empty successful union. The
  adapter returns `POSITIVE_AREA_LOST` instead.
- Components and rings are canonicalized into deterministic order for stable
  tests and ownership output.

## Boolean Operations

The adapter exposes union, intersection, difference, and symmetric difference.
All operations return `Clipper2Result<T>` and never use an empty region as an
error sentinel.

The caller owns semantic validation that is outside polygon Boolean semantics:

- required corridors and required joint fills;
- retained segment bodies and cluster surfaces;
- allowed versus forbidden surface;
- cap attachment and material ownership;
- thin-feature policy.

## Ownership Partition

Ownership input is `{ ownerId, polygons }`.

- Owners are sorted lexicographically by `ownerId` before partitioning.
- The lexicographically earlier owner wins positive-area overlaps.
- Each owner receives its union minus all earlier claimed area.
- Reordering input owner records must produce byte-identical canonical output.
- The union of all output regions must equal the union of all input polygons.
- Pairwise source overlap is not itself an error; it is resolved by ownership
  priority and must not create added or missing area.

## B2/B3 Boundary

Before a B1 replacement is integrated, the legacy caller must provide one
canonical operand set in the same frame:

```text
REQUIRED   = full source corridors + required joint fills
PRODUCED   = retained segment bodies + compiled cluster surfaces
PARTITIONED = deterministic ownership partition of the material operands
```

Coverage is checked as `REQUIRED - PRODUCED`. Forbidden surface is checked as
`PRODUCED - ALLOWED`, where `ALLOWED` is the explicit corridor and joint-fill
allowance. These checks must run independently of ownership partitioning.

The material mismatch candidate proves why this separation is required:

- material owner partition added area: `0`;
- material owner partition missing area: `0`;
- legacy required coverage missing area: `0.4215177766000001`.

The missing area is therefore upstream of ownership partitioning.

## Unsupported Thin Features

The contract does not silently delete a positive-area thin polygon. The tested
`clipper2-ts@2.0.1-18` path drops the exact one-lattice-step triangle from the
material candidate. The adapter reports `POSITIVE_AREA_LOST`.

Until a deliberate policy is approved, B2/B3 must do one of the following:

1. reject the geometry with a typed diagnostic;
2. construct a geometry that does not produce the unsupported contour; or
3. use a proven alternative representation with a compatibility test.

No area threshold, silent fallback, or tolerance change is part of this
contract.

## Phase 1 Compiler Boundary

`src/geometry/roadGeometryCompiler.ts` consumes stable source IDs and emits one
authoritative `CompiledRoadGeometry` value only after all checks pass.

- Full-width corridors are derived from endpoint positions and profile width.
- Existing endpoint nodes use `junction-node-{nodeId}` when their degree is at
  least two.
- Interior crossings use `junction-crossing-{sortedSegmentIds}`.
- An endpoint landing on another centerline uses
  `junction-t-{sortedSegmentIds}`.
- Source segments remain traceable through deterministic `{segmentId}#{index}`
  pieces ordered by centerline parameter.
- Collinear overlaps, ambiguous near-parallel contacts, zero-length segments,
  missing nodes, invalid profiles, and unsafe lattice conversions reject the
  candidate without publishing partial geometry.
- Triangles are generated from `PRODUCED`, then unioned into `PARTITIONED` and
  checked in both difference directions plus symmetric difference.
- Hole and disconnected-component triangulation is accepted only when the
  exact doubled lattice triangle area matches the canonical region.
