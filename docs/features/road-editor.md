# Road Editor

## Status

The initial road editor is implemented in the browser prototype.

It creates two-lane and four-lane straight road segments and three-point curved
roads.

Straight road segments record their connectivity.

It creates connected T- and X-intersections for roads at terrain level.

It does not create lanes, grade-separated crossings, routes, or traffic
simulation.

## Controls

1. Select a straight or curved icon from the narrow two-lane or wide four-lane
   road group in the road tools panel.
2. Click the terrain with the left mouse button to set the start point, or press
   `R` and then click.
3. Move the mouse to preview the next road section.
4. For a straight road, click the left mouse button again to commit the segment.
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

The curved road tool uses three clicks for one road: the first sets the start,
the second sets the control point, and the third sets the end and commits the
road. During the final preview, a thin white dashed trajectory and a numeric
turn angle are shown. Curved roads do not display circular guides.

## Angle Snap

90 degree angle snapping is enabled by default.

For every segment after the first, the preview snaps to the nearest direction
that is parallel or perpendicular to the preceding segment when the pointer is
within ten degrees of that direction.

A snapped preview is rendered in a darker blue.

The first segment remains freeform so that a road can start at any direction.

## Construction States

Only the current, unconfirmed section is a transparent blueprint. Straight
road previews retain their centre line; curved previews use the white dashed
construction trajectory instead.

The second left click confirms a straight-road preview and renders it as an
opaque asphalt road. The draft is then cleared so the next left click starts a
new road.

`Enter` is not required for road construction.

The confirmed road becomes an opaque textured surface.

## Road Connectivity

Each committed straight road creates a segment with two stable endpoint nodes.
Each segment keeps its selected two-lane or four-lane profile when it is split
at a connection or intersection.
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
The multiway junction contour uses the outer hull of all trimmed approach
boundaries, so narrower approaches remain connected to a wider road surface.

Four-lane roads are twice as wide as two-lane roads and render a double solid
centre line between opposing directions plus one dashed divider for each
direction.
Mixed-width straight roads retain their own widths at connections and
intersections.

A degree-two connection between a two-lane and four-lane straight road uses a
centred variable-width transition. Collinear connections taper along the common
centre line. Angled connections combine the width transition with the rounded
centre path, so both road edges meet their segment widths without overlapping.
The four-lane dividers merge into the centre marking inside the transition.

Committed road surfaces use a deterministic repeating asphalt texture.
The centre marking is dashed and stops before a junction.
Dead ends retain rounded caps.

Curved road points are transformed into a smooth quadratic visual path without
altering the input points stored in the editor state. Curved roads also retain
their selected road profile.

## Limitations

Only straight roads participate in network intersections.
Curved roads currently remain separate multi-point roads and do not split the
transport network at crossings. Their endpoints can be used as construction
snap points, but they are not transport-network nodes.
Intersections do not include turn lanes, crosswalks, stop lines, or traffic
light geometry.
Road crossings at different elevations are not supported.
