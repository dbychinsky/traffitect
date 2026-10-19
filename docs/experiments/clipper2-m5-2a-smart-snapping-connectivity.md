# Traffitect - M5.2a: Smart Snapping & Road Connectivity

## Context

M4-M4.2 establish road construction, native Canvas pointer ownership and RMB
cancellation. M5 provides a deterministic pure source-graph router with stable
IDs, Dijkstra, cubic arc length and closures. M5.1 implements progressive
map-click route construction; M5.1.1 confirms that geometric crossings without
shared source nodes are intentionally disconnected and fixes Close/Open toggle.

## Goal

When the player snaps a new road endpoint to the interior of an existing
straight or cubic road, show an honest connection preview. On commit, atomically
create a shared graph node and split the target road. Routing must traverse the
junction, closures and Undo/Redo must remain correct. Mere geometric crossings
without an accepted snap remain disconnected.

## Snapping Behavior

- Endpoint-to-endpoint reuses the existing source node without a duplicate.
- Endpoint-to-interior uses the nearest valid straight or curve-aware centerline
  projection within a screen-space tolerance.
- Existing endpoints have priority over interior candidates.
- Near-endpoint interior candidates are marked invalid and are not split.
- Candidate selection is deterministic by screen distance, segment ID and
  centerline parameter.
- Confirmed targets are never shifted by angle assistance.
- Optional angle assistance is limited to nearby 90-degree and straight
  continuation directions and uses source centerline tangents.
- Preview distinguishes endpoint, interior and invalid targets. Free drawing
  has no confirmed snap marker.

## Atomic Topology

- A valid interior join creates junction `J`, retains the original segment ID
  for the first child, allocates the next stable segment ID for the second
  child, and allocates the branch segment after both children.
- Straight targets split by projection. Cubic targets split with De Casteljau
  geometry and preserve the source curve within numeric tolerance.
- A closed target inherits closure to both children.
- One construction commit is one history step. Undo and Redo restore network,
  source geometry, closures and route results atomically.
- Invalid joins and cancelled previews do not publish source mutations.
- Automatic connectivity from visual crossings remains prohibited.

## Scope Boundary

M5.2a does not add full intersection meshes, seamless asphalt borders, road
marking redesign, vehicles, traffic lights, traffic simulation or M6-M9 work.
