# Road Editor

## Status

The initial road editor is implemented in the browser prototype.

It creates straight road segments and records their connectivity.

It creates connected T- and X-intersections for roads at terrain level.

It does not create lanes, grade-separated crossings, routes, or traffic
simulation.

## Controls

1. Select the straight road icon and the two-way icon in the road tools panel.
   The curved and one-way icons are placeholders for future road types.
2. Click the terrain with the left mouse button to set the start point, or press
   `R` and then click.
3. Move the mouse to preview the straight road.
4. Click the left mouse button again to commit one road segment immediately.
5. Move near a committed road endpoint or surface to show the connection snap
   indicator, then click it to start a segment from the resolved point.
   The indicator is bright green over the middle of a road and darker green
   over an endpoint.
6. Click the right mouse button without moving while drawing to cancel only the
   unfinished road. A short right click while idle exits the active tool; a
   right-button drag pans the camera.
7. Press `Escape` to cancel a draft, or deactivate the tool while idle.

The straight road tool remains selected and active after each committed segment.
The editor returns to an idle state, and the next click starts a new segment.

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
asphalt road. The draft is then cleared so the next left click starts a new
road.

`Enter` is not required for straight road construction.

The confirmed road becomes an opaque textured surface.

## Road Connectivity

Each committed straight road creates a segment with two stable endpoint nodes.
Starting a road near an existing endpoint reuses that node ID. Clicking another
existing endpoint reuses both nodes and creates a connected segment.

A connection to the middle of a segment splits that segment at a new shared
node.
Crossing straight roads are split automatically and form a connected
intersection.
The first piece of a split segment keeps the original segment ID.

Overlapping collinear roads are rejected to prevent duplicate surfaces.
Invalid zero-length and duplicate segments do not change the network.

## Rendering

Connected straight segments are trimmed at shared nodes.
Two-segment corners use a constant-radius curved surface and marking.
T- and X-intersections use one junction polygon between trimmed sections, so
road surfaces do not stack at intersections.

Committed road surfaces use a deterministic repeating asphalt texture.
The centre marking is dashed and stops before a junction.
Dead ends retain rounded caps.

Legacy multi-point road points are transformed into a rounded visual path.

This rounds visible corners without altering the input points stored in the
editor state.

## Limitations

Only straight roads participate in network intersections.
The curved road tool remains unavailable.
Intersections currently use one road width and do not include turn lanes,
crosswalks, stop lines, or traffic-light geometry.
Road crossings at different elevations are not supported.
