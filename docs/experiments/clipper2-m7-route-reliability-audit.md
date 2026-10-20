# Traffitect - M7.0 Route Reliability Audit

**Status:** implemented and verified

## Reported Symptom

The reported manual symptom was that route selection did not build a route
when the user clicked the road surface instead of an exact source graph node.
The referenced `20261020_110423.mp4` file was not present in the workspace.
The failure was reproduced independently with real Chromium Canvas pointer
events.

## Root Cause

`CityScene.handleRouteGroundClick` called `pickRoadNode` and ignored a click
when it was outside the node tolerance.
The same path already calculated `pickRoadSegment`, but used it only for
closure mode and ground-click completion.
Therefore a valid road hit did not produce a route endpoint selection.

The source graph and both routing implementations were not responsible for
the reported failure.

## Topology Follow-up

The second report was reproduced with four roads whose centerlines cross at a
central visual point while all four endpoints remain separate.
Magnetic snapping was enabled, but no endpoint was placed on an existing
centerline and no interior snap was confirmed.

The accepted source graph contained these components:

- `node-1`, `node-2` through `segment-1`.
- `node-3`, `node-4` through `segment-2`.
- `node-5`, `node-6` through `segment-3`.
- `node-7`, `node-8` through `segment-4`.

The lane graph contained zero connections.
The real Canvas clicks selected `node-7` and `node-6`.
The route state reported `routeExtensionFailure.kind = "unreachable"` for
the `node-7` to `node-6` leg.
This is the correct result for the source topology, not a picker defect.

The missing operation is an explicit endpoint-to-interior or
endpoint-to-endpoint snap that creates a shared source node.
The editor must not infer this connection from rendered road intersection.

The successful contrast used a branch ending on the horizontal road with
Magnetic snapping enabled.
The preview exposed `snapTarget.kind = "interior"` at `parameter = 0.5`.
The commit split `segment-1`, created `node-3`, and produced one connected
component with six lane connections.
The route from `node-4` through `node-3` to `node-1` returned `found`.

## Minimal Fix

`src/editor/roadSelection.ts` now provides `pickRouteNode`.
It first preserves exact source-node picking.
If no node is hit, it picks the nearest source segment and maps the road hit
to that segment's nearest source endpoint.
Stable node ID ordering remains the tie-break for equal distances.

`CityScene` uses the same route-node picking policy for click selection and
hover markers.
No M7 flow or signal algorithm was changed.

## RED-to-GREEN Evidence

- RED: the new road-selection regression failed because road hits were not
  converted to endpoints.
- GREEN: the route-selection regression passes after the minimal picker fix.
- A click near the first road endpoint and a click near the second road
  endpoint produced `routeResult.kind = "found"` and the expected source
  segment IDs.

## Browser Acceptance

- Straight road-surface endpoint selection: PASS.
- Curved road-surface endpoint selection after endpoint snapping: PASS.
- Source connectivity after straight and cubic construction: PASS.
- Unsnapped visual crossing remains disconnected: PASS.
- Build, Route, and Traffic switching clears transient route selection and
  allows a new route: PASS.
- Close road returns typed `unreachable`; reopening restores `found`: PASS.
- Upgrade preserves routeability: PASS.
- Delete removes affected route state without orphan IDs: PASS.
- Undo and Redo restore valid topology and route state: PASS.
- Four-road visual crossing reports `No route available` without a confirmed
  snap: PASS.
- Endpoint-to-interior snap creates a connected source junction and route:
  PASS.
- Browser application console errors: 0.
- Known browser warning: existing Three.js `THREE.Clock` deprecation.

Artifacts:

- `artifacts/m7-route-audit-success-road-hits.png`
- `artifacts/m7-route-audit-success-curved-chain.png`
- `artifacts/m7-route-audit-unreachable-closure.png`
- `artifacts/m7-route-topology-unreachable-visual-crossing.png`
- `artifacts/m7-route-topology-success-endpoint-interior-snap.png`

## UX Proposal

When a route extension fails between different source components, show the
selected node IDs and a direct explanation such as:

> No route available. These roads are visually crossing but not connected.
> Build a road endpoint onto the existing centerline with Magnetic snapping.

During Build, a visual crossing without a confirmed snap should receive an
amber "Visual crossing - no junction" marker rather than a green connected
marker.
This indication should remain non-raycastable and must not modify topology.

## M5 and M6 Boundary

M5 source routing remains a deterministic bidirectional route over accepted
source nodes and source segments.
The UI `routeResult` uses this M5 router and reports source `nodeIds` and
`segmentIds`.

M6 directed routing remains a separate lane graph query.
It reports directed `laneIds` and `connectionIds`, applies one-way movement
connectivity and closure filtering, and keeps visual crossings without a
shared source node unreachable.

The audit confirmed that the picker fix only adapts Canvas road hits to M5
source endpoints.
It does not merge the M5 source graph with the M6 directed lane graph.

## Verification

- Full Vitest: 36 files and 270 tests passed.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- Targeted Prettier: passed.
- `git diff --check`: passed.
- Repository-wide Prettier still reports pre-existing formatting drift in
  unrelated files.

No commit, push, or merge was performed.
