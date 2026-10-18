# Clipper2 Browser Milestone

This milestone validates the isolated geometry boundary in the browser. It is
not a road editor, renderer, worker, routing, or full B1-B5 migration.

## Scope

- Keep `src/geometry/clipper2Adapter.ts` isolated from React, Three.js, and
  simulation code.
- Expose a read-only development diagnostic for the exact material mismatch
  candidate and Region 01 fixture.
- Run the same integer operands used by the Vitest spike.
- Show operation status, component count, hole count, doubled lattice area,
  and typed adapter errors.
- Show owner IDs and stable partition order for ownership results.
- Show the unsupported thin triangle as `POSITIVE_AREA_LOST`, not as an empty
  successful region.

## Acceptance Criteria

The browser diagnostic is acceptable when:

- Region 01 union reports the existing expected area `67.44` world square
  units, subject only to final floating-point display conversion.
- Material owner partition reports zero added and missing area.
- Reversing owner input order produces the same serialized partition.
- Holes and disconnected components remain visible in the diagnostic summary.
- The thin triangle reports a typed positive-area-loss error.
- The browser output does not alter the current road network, renderer, worker,
  or B1-B5 runtime path.
- Existing targeted tests, typecheck, lint, and build remain green.

## Required Diagnostic Data

The browser view should report these sets separately:

- `REQUIRED`: full corridors plus required joint fills;
- `PRODUCED`: retained segment bodies plus cluster surfaces;
- `PARTITIONED`: material ownership output;
- `MISSING`: `REQUIRED - PRODUCED`;
- `ADDED`: `PRODUCED - REQUIRED`;
- `FORBIDDEN`: `PRODUCED - ALLOWED`.

The material candidate must show the exact legacy missing components recorded in
`src/geometry/fixtures/clipper2-spike-fixtures.json`, including the large
`node-8` joint-fill gap and the `node-17` thin corridor gap.

## Explicit Non-Goals

- No replacement of the legacy B1 implementation.
- No changes to B2/B3 construction or validation tolerances.
- No fallback to the old Boolean engine.
- No road editing or persistent save format.
- No worker protocol, routing, lane graph, or traffic simulation changes.
- No Playwright performance benchmark.
