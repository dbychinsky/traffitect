# Clipper2 Isolated Geometry Spike

## Scope

This experiment evaluates `clipper2-ts` as an isolated integer polygon Boolean
adapter. It does not migrate the road editor, renderer, B1-B5 pipeline, or B6.

The legacy repository was read from `D:/projects/traffitect` on branch
`experiment/traffic-mvp`. No files in that worktree were changed.

## Package

- Package: `clipper2-ts`.
- Version: `2.0.1-18`.
- Runtime dependencies: none.
- License: Boost Software License 1.0.
- The license permits commercial and closed-source use if the license and
  copyright notice are retained in copies and derivative works, subject to the
  license terms.
- The package uses `Number` coordinates for `Path64`, checks safe integers, and
  uses `BigInt` for selected intermediate arithmetic. It does not provide the
  full C++ signed-int64 range in JavaScript.
- The package is an ES module with TypeScript declarations and works with the
  Vite configuration used by this experiment.

## Fixtures

`src/geometry/fixtures/clipper2-spike-fixtures.json` contains data extracted
from the legacy compiler and regression tests:

- The exact `FORBIDDEN_SURFACE` browser candidate, source node and segment IDs,
  B2 owner polygons before ownership partition, source frames, and expected
  legacy measurements.
- The exact `MATERIAL_PARTITION_MISMATCH` browser candidate, source IDs, the
  `node-8` and `node-9` B2 owner polygons, the `COVERAGE_MISSING` value, and the
  thin triangle from `materialPartitionMismatch.repro.test.ts`.
- Region 01, its B2 owner polygons, and full source corridors exported through
  the legacy `createArmGeometry` boundary construction.
- The unchanged `SNAP_GRID` value of `1e-5` world units and the common lattice
  frame used by the comparison data.

The fixture stores integer lattice coordinates. No approximate polygons were
introduced.

## Adapter

`src/geometry/clipper2Adapter.ts` provides:

- union;
- intersection;
- difference;
- symmetric difference;
- deterministic owner partition by stable owner ID;
- exact doubled lattice-area measurement using `BigInt`.

The adapter maps Traffitect X/Z coordinates explicitly to Clipper2 X/Y
coordinates. It rejects non-safe integers and reports a typed failure when
Clipper2 drops a positive-area single input instead of returning an empty
success.

## Results

The targeted test is
`src/geometry/clipper2Adapter.test.ts`.

### Region 01

The exact source corridor measurements were:

- union: `67.44000000000001` world square units;
- legacy expected union: `67.44`;
- intersection of the two highway corridors with the connector: `0.72`;
- difference: `25.680000000000003`;
- symmetric difference: `35.760000000000005`.

The floating-point display difference is only the final conversion from exact
lattice area to world units. The integer lattice result is deterministic.

### Ownership

The deterministic partition preserved the input union exactly for all three
fixtures:

- exact candidate owner union: doubled area `202875613108`, added `0`, missing
  `0`;
- material candidate owner union: doubled area `119988263122`, positive
  pairwise owner overlap `0.4764725056000001`, added `0`, missing `0`;
- Region 01 owner partition: doubled area `57600000000`, added `0`, missing
  `0`.

Reversing owner input order produced byte-identical canonical output.

### Material Boolean operations

For the exact `node-8` and `node-9` owner polygons, doubled lattice areas were:

- union: `119988263122`;
- intersection: `9529450112`;
- difference: `24191138622`;
- symmetric difference: `110458813010`.

The overlap is removed by ownership partition and does not produce added or
missing surface in the Clipper2 Boolean result.

### Holes and disconnected components

A synthetic adapter-level check, independent of the legacy road data, retained
one hole and one disconnected component with doubled area `15200`.

### Thin triangle

The exact triangle has doubled positive area `193341` in the canonical legacy
lattice frame. The current legacy B1 union rejects it after snap rounding, while
the legacy `preserveInputBoundaries` option retains it.

`clipper2-ts@2.0.1-18` also returns no path for this exact integer triangle.
The adapter reports `POSITIVE_AREA_LOST` rather than accepting the empty result.
This is a real limitation of the tested package for one-lattice-step positive
features.

## Legacy comparison

On the exact Region 01 source corridors, one benchmark run with 250 unions
reported:

- legacy B1: `82.8274 ms`, `331.31 us/op`;
- Clipper2 adapter: `32.3509 ms`, `129.40 us/op`.

This is a single local measurement, not a general performance claim. A second
250-iteration measurement of material owner partitioning through the adapter
reported `45.4464 ms`, or `181.79 us/op`.

The result shows that Clipper2 is fast enough for an isolated geometry spike,
but the benchmark does not represent complete road compilation or rendering.

## Cause of `COVERAGE_MISSING`

The material candidate's legacy rejection remains `COVERAGE_MISSING =
0.4215177766000001` after the material partition mismatch is removed. The
Clipper2 owner union and partition have zero added and missing area when checked
against the same operands.

An exact read-only reconstruction of the legacy coverage operands reproduces the
same value with these measurements:

- `REQUIRED` area: `106.41471963300002`;
- `PRODUCED` area: `107.64929780030002`;
- `PARTITIONED` area: `110.86977329215003`;
- missing area: `0.4215177766000001`;
- added area: `1.6560299922500001`.

The missing result has three components:

- a `0.4215097753499961` component from the required joint fill at `node-8`;
- a `7.089500009271887e-7` edge component from the same `node-8` fill;
- a `0.000007292299999406282` thin corridor component near `node-17`, at the
  `segment-20`/`segment-21` connection.

The exact coordinates are stored in the material fixture's
`coverageDiagnosis.missingComponents` field. The result is therefore already
present in B2/B3 construction and the coverage contract, not introduced by the
replacement Boolean operation. A successful material partition alone does not
make the RoadNetwork geometry valid.

## Recommendation

**B. Clipper2 is suitable for ordinary integer Boolean operations, but B2/B3
construction and validation require additional work.**

Reasons:

- union, intersection, difference, XOR, holes, disconnected components, and
  deterministic ownership partition work on the extracted real operands;
- Region 01 union area matches the legacy B1 measurement;
- the material candidate's coverage loss is upstream of Boolean partitioning;
- the exact thin triangle is still dropped by both the legacy default B1 path
  and the tested Clipper2 package, so it cannot be accepted as a silent empty
  result;
- the thin-feature policy must be resolved before claiming a complete B1
  replacement.

## Next migration sequence

1. Keep the adapter isolated and add a shared canonical operand contract for B2
   footprints, full corridors, holes, and ownership IDs.
2. Define an explicit minimum-feature policy for positive-area thin polygons.
   Reject unsupported geometry or change B2 construction so it does not create
   one-lattice-step contours; do not add a fallback polygon.
3. Rebuild B2 operand construction against the unchanged `SNAP_GRID` and add
   exact required/allowed/forbidden coverage tests for the material candidate.
4. Replace only the B1 Boolean boundary behind a compatibility test suite for
   Region 01, the two browser candidates, holes, disconnected components, and
   deterministic owner ordering.
5. Revalidate B3 ownership, materials, caps, triangulation, and rejection
   identity before integrating any editor or renderer path.
6. Migrate road graph, routing, lanes, worker communication, and renderer only
   after the pure geometry contracts are green.

No road editor, renderer, full B1-B5 migration, or B6 work is included in this
spike.
