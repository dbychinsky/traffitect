# Road Editor

## Status

The initial road editor is implemented in the browser prototype.

It creates straight road segments and records their endpoint connectivity.

It does not create lanes, intersections, routes, or traffic simulation.

## Controls

1. Select the straight road icon and the two-way icon in the road tools panel.
   The curved and one-way icons are placeholders for future road types.
2. Click the terrain with the left mouse button to set the start point, or press
   `R` and then click.
3. Move the mouse to preview the straight road.
4. Click the left mouse button again to commit one road segment immediately.
5. Move near a committed road endpoint to show the endpoint snap indicator, then
   click it to continue from the exact stored endpoint.
6. Click the right mouse button without moving while drawing to cancel only the
   unfinished road. A short right click while idle exits the active tool; a
   right-button drag pans the camera.
7. Press `Escape` to cancel a draft, or deactivate the tool while idle.

The straight road tool remains selected and active after each committed segment,
but the editor returns to an idle state instead of continuing automatically.

## Angle Snap

90 degree angle snapping is enabled by default.

For every segment after the first, the preview snaps to the nearest direction
that is parallel or perpendicular to the preceding segment when the pointer is
within ten degrees of that direction.

A snapped preview is rendered in a darker blue.

The first segment remains freeform so that a road can start at any direction.

## Construction States

Only the current, unconfirmed section is a transparent blueprint with an opaque
centre line.

The second left click confirms the current preview and renders it as an opaque
black road. The draft is then cleared so the next left click starts a new road.

`Enter` is not required for straight road construction.

The confirmed road becomes an opaque black surface.

## Road Connectivity

Each committed straight road creates a segment with two stable endpoint nodes.
Starting a road near an existing endpoint reuses that node ID. Clicking another
existing endpoint reuses both nodes and creates a connected segment.

Roads that only cross visually in their middle remain disconnected. Invalid
zero-length and duplicate segments do not change the network.

## Rendering

Straight road segments remain represented and rendered between their stored
endpoint nodes.

When two straight segments share an endpoint, the renderer adds only a local
pavement connector at that node.
The connector changes neither the stored node positions nor the segment
centerlines.

The current surface is a visual prototype with a centre marking and rounded end
caps.

It does not split mid-segment crossings or construct intersection geometry.
