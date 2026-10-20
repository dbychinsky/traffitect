# M5 Source Routing Contract

## Scope

M5 ports the legacy deterministic source-graph route behavior into the current
Clipper2 editor without introducing a second mutable road graph. Routing reads
the accepted `RoadNetwork` from the editor and never reads compiled triangles,
Clipper boundaries, compiled junctions, or lane markings.

## Legacy Parity

The legacy `RoadRouter` exposes bidirectional shortest routes, ordered node
waypoints, unavailable source segment filtering, stable node and segment IDs,
zero-distance routes, and typed `found`, `unreachable`, and `invalid-endpoint`
outcomes. Its cost is physical road geometry length, and its deterministic tie
break compares node and segment ID sequences after distance.

The current router preserves these behaviors and adds separate typed outcomes
for an unknown origin, destination, or waypoint, invalid source networks, and
invalid closure IDs. A failed waypoint leg is included in the result with its
ordered leg index and endpoint IDs. Adjacent repeated stops are coalesced, but
non-adjacent repeated stops remain valid and may produce a loop.

## Current Source Policy

Every accepted source segment is traversable in both directions in M5. A route
edge exists only when a segment explicitly references both endpoint node IDs.
Coincident coordinates, asphalt overlap, compiled crossings, and compiled
junctions do not create source graph connections. Endpoint snapping reuses a
source node ID. An explicit endpoint-to-interior snap creates a source junction
and atomically splits the target segment; the same visual position without a
confirmed snap remains disconnected.

Straight length uses Euclidean endpoint distance. Cubic length uses the existing
deterministic `calculateCenterlineLength` helper and therefore follows the
source centerline rather than its endpoint chord or renderer tessellation.

## Closures And History

The editor stores unavailable source segment IDs separately from `RoadNetwork`.
Closing a segment does not change pavement, markings, compilation, or source
geometry. Closure toggles are UI state, not entries in the existing road edit
history. Successful source mutations, undo, redo, region loading, and reset
reconcile the set against the accepted segment IDs. A deleted segment loses its
closure; if undo reintroduces it, the segment returns available. Rejected edits
do not change closures or the current route.

The pure router rejects a caller-supplied closure set containing unknown IDs.
The editor prevents that state by reconciling IDs at every accepted network
boundary. This makes stale external requests visible without allowing stale UI
state to persist.

## Route Presentation

Route selection stores an optional origin, destination, and ordered user control
point ID list. The pure router may include additional intermediate graph nodes
in its result, but those nodes are not user-selected points and are not shown as
route markers.

The scene draws a non-raycastable overlay sampled from each source centerline in
the actual traversal direction. A reversed cubic is rendered by reversing its
sample order, not by drawing an endpoint chord.

## M5.1 Map-First UX

The Route tool is a fourth editor tool alongside Build, Upgrade, and Edit. It
does not start construction, upgrade roads, or change source geometry. Entering
Route clears the previous route selection; leaving Route clears the selection,
result, and route-specific visual state while preserving the accepted graph and
closures.

Route construction uses only existing source nodes. The first map click selects
the start. The second click creates the first shortest route. Every later node
click extends the user control-point sequence and routes only the new leg from
the previous control point. Intermediate graph nodes returned by the pure
router remain automatic traversal nodes.

An LMB click on empty ground completes construction without removing the last
successful overlay. After completion, node clicks are ignored until Clear route
starts a new sequence. If a new leg is unreachable, the previous user points
and successful route remain unchanged; the failed leg is shown as No route
available and the next node click retries from the previous successful point.

The panel exposes only construction status, route result, distance, road count,
user control-point count, a hint, and Clear route. Green, orange, and red
markers represent the start, intermediate user points, and latest user point.
A hover marker identifies the available node under the cursor while
construction is active.

The Route selection and Close roads submodes share the existing ground pointer
boundary. Close roads picks the nearest source centerline and toggles its
availability without using Edit or Upgrade. Route overlays are not raycastable,
so they never swallow node clicks. A click within road-selection tolerance of
any source centerline selects a node when one is hit and otherwise does not
complete construction; only a click away from every road does.
UI, overlay, and outside-canvas clicks do not complete route construction. RMB
construction cancellation remains limited to Build and retains the M4.1-M4.2
native pointer/context-menu contract.

## M5.2a Explicit Interior Connectivity

M5.2a adds intentional endpoint-to-interior snapping for straight and cubic
source segments. A valid confirmed snap creates one shared source node and
atomically splits the target segment. The original segment ID is retained for
the first child, the second child and new branch receive deterministic IDs, and
closures are inherited by both replacement children. Undo and Redo restore the
network, closures and route state as one edit transaction.

A split is rejected when the parameter lies within the endpoint margin or when
either child centerline would be shorter than the target road width.

Interior projection and splitting are never inferred from a visual crossing.
No confirmed snap means no source graph connection.

## M5.2b Geometry Assistance And Marking Lineage

M5.2b does not infer routing connections from pavement overlap or from the
smooth-continuation preview. Tangent assistance changes only cubic control
handles before source transaction validation. It is applied at degree-two
endpoint nodes; degree-three and higher nodes remain explicit branch points
unless a separate source join is intentionally confirmed.

When an accepted source segment is split, both children retain the source
marking lineage and carry cumulative arc-length phase offsets. Markings use
those offsets for visual dash continuity only. They do not create graph edges,
change route costs, or alter the canonical compiled pavement union.

M5 does not add traffic demand, signals, vehicles, or persistence. M6 adds a
separate pure directed lane graph and lane route query derived from the same
accepted `RoadNetwork`; it does not replace M5's bidirectional source-router
behavior or change the visible M5 Route tool.
