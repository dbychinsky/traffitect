# Clipper2 Legacy Source Adapter Contract

## Status

M1 is implemented as a pure compatibility boundary.
The adapter accepts the legacy in-memory road-network shape for straight
segments and returns the current Clipper2 source graph plus explicit profile
metadata.
It does not load a region, mutate editor state, render geometry, or run traffic
systems.

## Legacy Source Schema

The schema is grounded in:

- `D:\projects\traffitect\src\core\road-network\roadNetwork.ts`
- `D:\projects\traffitect\src\core\road-network\roadProfiles.ts`
- `D:\projects\traffitect\src\core\region\regionDefinition.ts`

The legacy `RoadNetwork` contains:

- `nodes: Readonly<Record<string, RoadNode>>`;
- `segments: Readonly<Record<string, RoadSegment>>`;
- `nextNodeIndex: number`;
- `nextSegmentIndex: number`.

Legacy nodes contain an `id` and a three-dimensional `{ x, y, z }` position.
Legacy segments contain an `id`, `startNodeId`, `endNodeId`, optional
`profileId`, optional legacy `type`, and optional geometry.

Missing segment geometry is the legacy straight-segment representation.
Explicit straight geometry uses `{ kind: 'straight' }`.
Cubic geometry uses `{ kind: 'cubic-bezier', startControl, endControl }`.

No separate serialized or persisted road-network schema was found in the
legacy source.
M1 therefore accepts the actual in-memory shape and does not invent a second
serialization format.

## Adapter API

The public entry point is:

```ts
adaptLegacyRoadNetwork(
    legacyNetwork: LegacyRoadNetworkRecord,
    options?: LegacyRoadNetworkAdapterOptions,
): LegacyRoadNetworkAdapterResult
```

The implementation is in
`src/geometry/legacyRoadNetworkAdapter.ts`.

The adapter has no runtime import from the legacy worktree.
It has no React, Three.js, worker, rendering, routing, or simulation
dependency.

### Successful result

`ok: true` contains:

- `network: RoadNetwork`, using the current source graph contract;
- `idMappings`, with deterministic identity mappings for nodes and segments;
- `profileMappings`, with width-only current profiles and preserved legacy
  lane/material metadata.

The returned current network has no `identity.networkId`.
The legacy `RoadNetwork` has no network identity field that can be preserved.

The adapter sorts record keys before conversion.
Repeated conversion and shuffled record insertion therefore produce the same
result ordering.

The adapter creates new node, position, segment, profile, and metadata objects.
Input objects are not mutated or shared with the successful output.

### Failed result

`ok: false` contains only typed diagnostics.
There is no partial `RoadNetwork` in a failure result.

The diagnostic codes are:

- `DUPLICATE_NODE_ID`;
- `DUPLICATE_PROFILE_ID`;
- `DUPLICATE_SEGMENT_ID`;
- `IDENTITY_MAPPING_CONFLICT`;
- `INCONSISTENT_PROFILE_REFERENCE`;
- `INVALID_COORDINATE`;
- `INVALID_PROFILE_METADATA`;
- `INVALID_PROFILE_WIDTH`;
- `MISSING_NODE`;
- `MISSING_PROFILE_DEFINITION`;
- `MISSING_PROFILE_REFERENCE`;
- `UNKNOWN_PROFILE`;
- `UNKNOWN_ROAD_TYPE`;
- `UNSUPPORTED_CUBIC_GEOMETRY`;
- `UNSUPPORTED_ELEVATION`.

Each diagnostic contains a code, message, explanation, and source subject IDs
where they are available.
Cubic rejection also preserves both control points in the diagnostic.

## Profile Mapping

The legacy registry contains exactly three profile identities:

| Legacy ID | Directional lanes | Total lanes | Lane width | Full width | Material role |
| --------- | ----------------: | ----------: | ---------: | ---------: | ------------- |
| `local`   |                 1 |           2 |        0.6 |        1.2 | `road`        |
| `wide`    |                 2 |           4 |        0.6 |        2.4 | `road`        |
| `highway` |                 1 |           2 |        0.6 |        1.2 | `highway`     |

Widths are already legacy world units.
M1 performs no unit conversion.
The current compiler receives the exact full pavement width from the legacy
profile definition.

`profileMappings` preserves lane counts, lane width, label, and material role
outside the current width-only `RoadProfile`.
This avoids adding unused traffic or rendering fields to the geometry compiler.

The current editor profile catalog is not changed.
In particular, current user-created profiles and the current editor widths are
not replaced by legacy values.

### Profile and type resolution

The legacy model defines `RoadProfileId` as `local`, `wide`, or `highway`.
It defines legacy `RoadType` as `highway`, `local`, or `street`.

- An explicit valid `profileId` is preserved.
- Without `profileId`, `highway` falls back to `highway`.
- Without `profileId`, `local` and `street` fall back to `local`.
- The legacy `street` alias may accompany an explicit profile because the old
  resolver treats the explicit profile as authoritative.
- A named `local` or `highway` type that conflicts with an explicit profile is
  rejected as `INCONSISTENT_PROFILE_REFERENCE`.
- Unknown profile IDs and unknown road types are rejected.
- A segment without either profile identity or legacy type is rejected.

## Geometry Policy

M1 supports straight segments only.
The current `WorldPoint` stores X/Z coordinates on a flat plane.
Finite non-zero legacy elevation is rejected as `UNSUPPORTED_ELEVATION` rather
than silently discarded.

Every cubic segment is rejected as
`UNSUPPORTED_CUBIC_GEOMETRY`.
This applies to a cubic-only network and to mixed straight-plus-cubic input.
The adapter never:

- substitutes the endpoint chord;
- samples a curve into straight segments;
- drops the cubic record;
- returns a successful partial network.

The adapter does not call `compileRoadGeometry`.
The caller must pass a successful `network` to the current compiler as a
separate integration step.
Compiler rejection remains distinct from adapter rejection.

## Validation Policy

The adapter rejects:

- node or segment record keys that do not match their IDs;
- duplicate source identities represented under different record keys;
- missing segment endpoint nodes;
- non-finite coordinates;
- non-zero elevation that cannot be represented by `WorldPoint`;
- unknown or missing profile definitions;
- invalid or inconsistent profile widths and lane metadata;
- missing, unknown, or conflicting profile references;
- unsupported cubic geometry.

An empty network is valid.
It returns an empty current source graph and the complete validated legacy
profile registry.

## Evidence

The tests in `src/geometry/legacyRoadNetworkAdapter.test.ts` cover:

- straight source mapping and direction preservation;
- all three profile identities and legacy type fallback;
- deterministic repeated and shuffled conversion;
- direct compilation of a source-grounded Region 01 straight subset;
- cubic-only and mixed cubic rejection with source control-point metadata;
- unknown profiles, missing nodes, duplicate IDs, invalid coordinates, invalid
  widths, missing references, inconsistent profile/type data, and elevation;
- empty input and input/output reference isolation.

The Region 01 subset uses the six straight records and seven nodes defined by
the legacy `REGION_01` construction.
It demonstrates source compatibility only.
It does not migrate Region 01 bounds, scenery, camera, routing, or traffic.

## M2 Boundary

M2 is implemented through `src/region/regionDefinition.ts`,
`src/region/regionNetwork.ts`, and the current editor store. The region loader
calls this adapter for the initial straight road network and feeds the
successful result through the current compiler boundary. It does not create a
second road graph or mount legacy scene components.

The current region definition preserves the seven source nodes, six source
segments, stable IDs, and legacy profile metadata while the editor uses
namespaced region profile IDs. Cubic region records remain rejected and must
wait for an explicit curve-support milestone.
