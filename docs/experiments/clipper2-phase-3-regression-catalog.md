# Clipper2 Phase 3 Regression Catalog

This catalog records deterministic new-model `RoadNetwork` fixtures used by
Phase 3. Areas are world square units converted from exact doubled lattice
areas with `SNAP_GRID = 1e-5`.

## Supported Fixtures

All listed fixtures compile as `valid`. `REQUIRED`, `PRODUCED`, and
`PARTITIONED` have identical exact lattice area, with zero area in both
coverage differences and the symmetric difference. Triangle winding is
positive, triangles are unique, and no degenerate triangles are produced.

| Fixture                           | Required / produced / partitioned area | Triangles | Junctions |
| --------------------------------- | -------------------------------------: | --------: | --------: |
| `short-positive-road`             |                                `0.002` |         2 |         0 |
| `orthogonal-crossing`             |                                   `76` |        10 |         1 |
| `diagonal-crossing`               |                       `109.1375635832` |        10 |         1 |
| `acute-crossing`                  |                   `60.398041188200004` |         8 |         1 |
| `close-junction-chain`            |                                   `22` |        10 |         2 |
| `two-by-two-grid`                 |                                  `224` |        32 |         4 |
| `closed-rectangular-loop`         |                                  `116` |        16 |         4 |
| `crossing-with-nearby-t-junction` |                                   `90` |        12 |         2 |
| `disconnected-diverse-directions` |                             `56.97064` |         6 |         0 |

The fixture source is `src/geometry/phase3Fixtures.ts` and the assertions are
in `src/geometry/phase3GeometryRobustness.test.ts`.

## Determinism

The `two-by-two-grid` fixture is compiled after reversing segment directions
and record insertion order. Produced regions, partitioned regions, junctions,
and source-to-compiled mappings are byte-identical.

## Explicit Rejections

- A crossing pair whose distinct world intersections round to one lattice key
  is rejected as `AMBIGUOUS_INTERSECTION`.
- Zero-length segments are rejected as `ZERO_LENGTH_SEGMENT`.
- Non-finite coordinates are rejected as `INVALID_COORDINATE`.
- Collinear overlap remains rejected as `UNSUPPORTED_PARALLEL_OVERLAP`.
- Duplicate editor construction is rejected as `DUPLICATE_SEGMENT` before
  publishing a candidate.
- The exact thin triangle with positive doubled lattice area `193341` remains
  rejected by `clipper2-ts@2.0.1-18` as `POSITIVE_AREA_LOST`.

## Legacy Fixture Status

The original `FORBIDDEN_SURFACE` candidate and
`MATERIAL_PARTITION_MISMATCH` candidate remain preserved in
`src/geometry/fixtures/clipper2-spike-fixtures.json` with their original IDs
and measurements. They are adapter and historical regression evidence, not
new-model compiler acceptance fixtures.

The material candidate retains 17 nodes, 21 segments, and the exact legacy
coverage diagnosis `0.4215177766000001`, split into the two `node-8` components
and the `node-17` thin-corridor component. Its legacy required, produced, and
partitioned areas remain `106.41471963300002`, `107.64929780030002`, and
`110.86977329215003`; these values are not pass/fail expectations for the new
compiler.

## Benchmark

The bounded benchmark uses five warmup iterations and 25 measured samples per
fixture on Node `v22.23.2`, Windows `win32`, `x64`. It records timing only and
does not enforce a speed target.

| Fixture                   | Average ms |   P95 ms | Successful samples |
| ------------------------- | ---------: | -------: | -----------------: |
| `short-positive-road`     | `0.425764` | `0.8508` |              25/25 |
| `orthogonal-crossing`     | `1.125008` | `1.6028` |              25/25 |
| `two-by-two-grid`         | `1.390884` | `2.0913` |              25/25 |
| `closed-rectangular-loop` |  `0.50428` | `0.7918` |              25/25 |

These local measurements are regression evidence, not a general performance
claim or an FPS benchmark.
