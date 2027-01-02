# Road Editor

## Status

The initial road editor is implemented in the browser prototype.

It creates two-lane, four-lane, one-lane one-way, and wide one-way straight road
segments and three-point curved roads for each profile.

The one-lane one-way road is half as wide as the two-lane road.
Wide one-way roads preserve the four-lane width.
Their travel direction follows each segment from its start node to its end node.

Straight and curved road segments record their connectivity.

It creates connected T- and X-intersections for roads at terrain level.

The road editing tools include removal of six metres from a road toward the
nearest node.
The network operation has a hard six-metre safety limit.

It also creates [highways](./highways-and-speed-limits.md), which are always
one-way, and sets the speed limit of a road.

It also creates the asymmetric three-lane (1+2) and
five-lane (2+3) roads, straight and curved, with an orientation control.
See `docs/development/asymmetric-road-profiles-020-8-1.md`.

It does not create grade-separated crossings.
The derived lane graph, vehicle routing, and traffic simulation are documented
separately and do not mutate the road network.

## Controls

1. Select a straight or curved icon from the Road Type section in the road tools
   panel.
2. Select the one-lane road type to build a one-way road at half the width of
   the narrow two-lane road.
3. Use the "Two-way road" and "One-way road" buttons in Settings to switch
   two-lane and four-lane roads between directions.
   This does not change their lane count.
   The "Three-lane 1+2" and "Five-lane 2+3" roads have
   no one-way variant; "Reverse asymmetry" switches 1+2 with 2+1 and 2+3 with
   3+2 along the construction direction.
4. Click the terrain with the left mouse button to set the start point.
   `R` selects the last road tool again.
   Without a selected tool, a click on the map does nothing.
5. Move the mouse to preview the next road section.
6. For a straight road, click the left mouse button again to commit the segment.
7. Move near a committed road endpoint or surface to show the connection snap
   indicator, then click it to start a segment from the resolved point.
   The indicator is bright green over the middle of a road and darker green over
   an endpoint.
8. Click the right mouse button without moving while drawing to cancel only the
   unfinished road.
   A short right click while idle exits the active tool.
   A right-button drag pans the camera.
9. Press `Escape` to cancel a draft, or deactivate the tool while idle.
10. Select "Upgrade existing road" beside the road shapes, choose a road type, and
    click a road to change one section of it, see [Upgrading](#upgrading).
11. Select "Remove road section", move over a road, and click to remove six
    metres toward the nearest node.
12. Use the left and right buttons in the History section, or press `Ctrl+Z` to
    undo the latest committed road construction or removal and `Ctrl+Y` or
    `Ctrl+Shift+Z` to redo an undone action.

The straight road tool remains selected and active after each committed segment.
The editor returns to an idle state, and the next click starts a new segment.

The removal tool remains active after each removal.
If the nearest node is less than six metres away, only the available section is
removed.
If the selected segment is six metres or shorter, the whole segment is removed.

## Upgrading

The upgrade mode gives a part of an existing road another type.

- A click changes eight units (about 47 m) around the pointer, and the highlight
  shows this section with its new width.
  When less than five units would remain at an end of the road, the section
  reaches to that end.
- The rest of the road keeps its type, and the width changes along an S-shaped
  curve between them, see [Width transitions](#width-transitions).
  The upgrade is rejected when there is not enough room for that curve.
  A neighbouring section of the same type becomes one road with the new one.
- Signs, crosswalks, line changes, and the speed limit stay.
  Settings for a lane that no longer exists are removed.
- Traffic signals whose phases do not fit the new lanes get a new automatic
  program. Manual phases of such a junction are lost.
- The [rules for buildings](./adaptive-landscaping.md) apply as for a new road.
- A road keeps its directions: one-way roads, two-way roads, and highways do not
  become each other.
- An asymmetric type follows the direction in which the road was built. Use
  "Reverse asymmetry" when the highlight shows the wide side on the wrong side.

`changeRoadSectionProfile` in `src/roads/network.ts` changes the network, and
`src/state/roadUpgrade.ts` checks the result and updates the signals.

The signs at both ends of the section move to the new edge of the pavement.

### Hints before a click

While the pointer is over a road, the upgrade and removal tools try the click and
explain its result:

- A refused change shows the road in red with the reason and, where there is one,
  what to do instead, such as the road direction button to select.
- A click that would change nothing says that the road already has the chosen
  type, sidewalk, or turn lane.

A click shows the same text, so touch screens get it too.
`createRoadEditPreview` in `src/state/roadEditorStore.ts` builds the preview,
and `src/state/roadEditMessages.ts` holds the wording.

### Turn lanes

The upgrade mode also adds turn lanes in front of an intersection.
Select "Add left-turn lane" or "Add right-turn lane" and click the road near the
intersection. "Remove turn lanes" gives a road its old width again.

- Only two-way roads with two or four lanes can have turn lanes.
  The intersection needs a road on the side of the turn.
- A turn lane is a part of the road with its own
  [profile](#width-transitions), such as `two-lane-left-turn-forward`.
  The last word names the travel direction that uses the lane.
  The queue is 4.7 units (about 27 m) long, which is room for about five cars.
- A right-turn lane widens the right side by one lane.
- A left-turn lane lies in the middle. Both sides move outwards by half a lane,
  and a painted island leads the traffic around the new lane.
- The approach straight across the intersection gets a left-turn lane as well, so
  that the through lanes of both roads face each other. "Remove turn lanes" removes
  this pair again.
- Where the other approach has no left turn, such as at a T-intersection, or no
  room for the queue, it gets a painted island in place of the turn lane
  (`two-lane-median-turn-forward`).
  Without room for the island, only the clicked approach changes.
- Both turn lanes can be combined. Each approach has its own turn lanes.
- Each turn has its own lane then, and the other lanes lose this turn.
  Settings of the lane tools for this approach return to automatic, and the player
  can change them again.
- A four-lane section that is too short becomes up to 24 units longer when a
  two-lane road continues it.
- The click must be within 16 units of the intersection.
- The pointer shows in green every part of the roads that a click would change.
  A road that cannot change is red, and a notice gives the reason.
- An edit is rejected when the road is too short for the queue and its
  transition, or when the wider road would take the land of a building.
- The narrow road beside a turn lane cannot get another type before the turn lanes
  are removed.
- Turn lanes disappear when the road that they lead to is removed.

`src/roads/turnLanes.ts` plans the change, and `src/state/turnLaneEditing.ts`
checks and applies it.

## Sidewalk types

The sidewalk of a road does not depend on its profile, number of lanes, or
direction. Road settings offer three types:

| Type                 | Beside the asphalt                                            |
| -------------------- | ------------------------------------------------------------- |
| No sidewalk          | The landscape, without a curb. For outskirts and countryside. |
| Urban sidewalk       | A sidewalk directly at the asphalt. This is the default.      |
| Residential sidewalk | A curb, a lawn of 0.39 units (about 2.3 m), and a sidewalk.   |

- While building, the buttons select the sidewalk of new roads.
- In the upgrade mode, they select a tool. A click gives the highlighted road
  the sidewalk, from one node to the next one.
  Undo and Redo restore it.
- The type applies to both sides of the road.
  Separate sides and free widths are not supported.
- A road keeps its sidewalk when it is divided or gets another profile.
  Two pieces with different sidewalks do not join into one road.
- A highway never has a sidewalk.
- A sidewalk changes no node, lane, route, or vehicle position.
- A residential sidewalk needs more land. It is rejected where it would reach a
  building or its yard.

Where two types meet:

- At a corner, the urban sidewalk has priority over the residential one. A road
  without a sidewalk does not interrupt the corner of the other road.
- From an urban road, the residential sidewalk leaves the asphalt along a smooth
  curve of 3 units within the residential road.
  A road shorter than 6 units between two urban sidewalks keeps an urban
  sidewalk, because the curves would meet and form a wave.
- At a road without a sidewalk, curb and sidewalk end straight.

Driveways and crosswalks pave the curb and the lawn. The residential sidewalk
continues across driveways.
The lawn leaves room for trees, lamps, and mailboxes, and for a wider road later.
None of them is placed there automatically yet.

`src/roads/sidewalkTypes.ts` owns the types and their widths, and
`src/state/sidewalkEditing.ts` changes an existing road.

## Undo and Redo

Undo and redo operate on committed road actions and on
[depots](./road-service-depot.md).
Undo restores the previous road network snapshot, including its nodes and
connections.
A new road action after undo clears the redo history.
Undo and Redo each keep at most 200 snapshots; the oldest are dropped.

The curved road tool uses three clicks for one road: the first sets the start,
the second sets the control point, and the third sets the end and commits the
road.
During the final preview, a thin white dashed trajectory and a numeric turn
angle are shown.
Curved roads do not display circular guides.

## Build Area

Roads can be built only inside the square build area.
It is 200 by 200 units, or about 1170 by 1170 meters (`SCENE_SURFACE_SIZE`).
A thin white line outlines its border, so the limit stays visible while drawing.

## Angle Snap

90 degree angle snapping is enabled by default.

The road direction magnet is also enabled by default.
Use the snapping switch in the Settings section to disable or enable it without
changing 90 degree angle snapping.

For every segment after the first, the preview snaps to the nearest direction
that is parallel or perpendicular to the preceding segment when the pointer is
within ten degrees of that direction.

An allowed preview is rendered in green.
A preview that cannot be inserted or routed is rendered in red.
The same applies to a road that would hit a building or a parking, or leave no
room for a sidewalk, see [Adaptive Landscaping](./adaptive-landscaping.md).

The first segment remains freeform so that a road can start at any direction.
For curved roads that continue from an existing road, the magnet aligns the
control point with the existing tangent to create a smooth initial transition.
During control-point editing, the nearest road under the control point is used
as the reference when available.
The start-road reference is used as a fallback when the control point is not
near another road.
The cursor selects either parallel tangent of the reference segment, including
when the curve starts directly on its surface.
The selected tangent remains locked while the control point is edited.
The final endpoint remains free to shape the curve.
If a curved road starts near an existing road, its direction is retained as the
magnet reference even when the final endpoint is farther away.
This reference controls the initial tangent only and does not force the final
endpoint to reuse the start-road direction.
The magnet marker is shown while choosing the control point and is hidden after
the control point is confirmed.
It is rendered on the side of the reference road where the pointer is located.

When drawing a straight road near an existing road, the endpoint magnet snaps
the new road parallel or perpendicular to the nearby road within the same
ten-degree threshold.
The magnet activates within four metres of the edge of the reference road.
It changes direction only and does not change the distance between roads.
After it activates, a small magnet marker remains beside the reference road and
the parallel direction remains locked until the current road is completed or
cancelled.
If the pointer direction deviates by more than fifteen degrees, or the pointer
is more than 0.75 metres to the side of the locked line, the magnet is released
early so the road can continue at an angle.
The distance limit matters on a long road, where a small angle already means a
large distance.
It can activate again when the pointer returns to the stored parallel direction.

Connection snapping takes priority over angle snapping for road endpoints.
Preview and placement use the same resolved point, so angle snapping cannot move
a connection away from its shared node.
The curve control point remains independent of road connection snapping.

## Construction States

Only the current, unconfirmed section is a transparent blueprint.
Straight road previews retain their centre line.
Curved previews use the white dashed construction trajectory instead.

Before a preview can be committed, the editor inserts it into a candidate road
network and builds the lane graph.
The preview is allowed only when the new lane graph has at least one usable
lane-level route entering or leaving every inserted lane that touches the
existing network.
Optional turn movements with no usable trajectory do not invalidate a different
usable route.

A new road must meet every other road at 20 degrees or more, measured by the
direction of each road at the junction.
Sharper junctions make vehicles block each other or overlap.
Existing sharp junctions, including imported ones, stay in place.
Curves whose start and end points lie on the same road segment are rejected.
They would create an unsupported loop or U-turn in the current lane model.
An endpoint on a node counts as lying on every segment of that node.
Invalid previews are shown in red and clicking the endpoint does not change the
committed network.

Preview validation rebuilds the lane graph for the candidate network, so the
editor reuses the last result while the network and the snapped candidate
endpoints are unchanged.
Hovering a node or confirming the previewed point does not validate again.
While the pointer moves, the preview follows every move but validation runs at
most once per 100 ms.
Between runs the preview keeps the previous result, and a trailing run validates
the latest position after the pointer stops.
Placing a point always validates the final candidate.

The second left click confirms a straight-road preview and renders it as an
opaque asphalt road.
The draft is then cleared so the next left click starts a new road.

`Enter` is not required for road construction.

The confirmed road becomes an opaque textured surface.

## Road Connectivity

Each committed road creates segments with stable endpoint nodes.
Each segment keeps its selected road profile when it is split at a connection or
intersection.
Starting a road near an existing endpoint reuses that node ID.
Clicking another existing endpoint reuses both nodes and creates a connected
segment.

A connection to the middle of a segment splits that segment at a new shared
node.
A road end on another road within 0.85 of its junction uses that junction.
Crossing straight roads are split automatically and form a connected
intersection.
Straight/curve crossings work in either construction order, including two
crossings with the same road and tangent contacts.
Curves are split with De Casteljau subdivision to preserve their exact shape.
Connection snapping projects onto the actual curve rather than its chord.
Straight and curved road endpoints can connect to the middle of a curved road.
The first piece of a split segment keeps the original segment ID.
Signs and traffic light programs of both ends move to the piece that touches
their junction.

Overlapping collinear roads are rejected to prevent duplicate surfaces.
This includes curves whose control point lies on their endpoint line.
Overlapping intervals of the same quadratic curve are also rejected, including
roads previously split at intersections and roads drawn in reverse.
Endpoint-only contacts and distinct curved paths between shared nodes remain
allowed.
Invalid zero-length and duplicate segments do not change the network.

Removal keeps the remaining road segment, its profile, and its curve shape.
An unused endpoint node is removed from the network after the operation.
When a removed road leaves exactly two roads at a node that continue each other
with the same profile and direction, they become one road again.
Its markings and signs are then the same as before the side road was built.
Corners and changes of the profile stay separate roads.

Vehicles on a road that an edit splits or joins keep driving toward their
destination.
A vehicle on a removed road disappears with the road.
This includes a vehicle that is turning into or out of that road.
A vehicle whose destination cannot be reached any more drives to the nearest
road end instead.
It disappears when it cannot reach a road end.
Undo restores the road, but neither removed vehicles nor previous destinations.

## Rendering

Connected road segments are trimmed at shared nodes.
Two-segment straight-road corners use a constant-radius curved surface and
marking.
Connections involving a curve use a cubic transition aligned with the actual
trimmed section endpoints and directions.
T- and X-intersections use one junction polygon between trimmed sections, so
road surfaces do not stack at intersections.
The multiway junction contour uses ordered line joins and bounded circular or
Bezier corner returns derived from the trimmed approach boundaries.
Where a road continues another road with a different width, the outer edge and
its sidewalk change width along one smooth curve inside the junction.
Trim distances are limited symmetrically on short sections.
Sharp path offsets use a bounded miter to prevent long spikes.

Four-lane roads are twice as wide as two-lane roads and render a double solid
centre line between opposing directions plus one dashed divider for each
direction.
One-lane one-way roads are half as wide as two-lane roads and have no lane
divider.
Wide one-way roads use the four-lane width without the opposing- direction
centre line.
All one-way roads show arrows from the segment start node toward its end node.
Mixed-width roads retain their own widths at connections and intersections.
All road profiles render two solid edge lines inset from the asphalt boundary.
Dashed lane dividers use standard-defined, evenly spaced dashes and omit
terminal fragments on long rendered paths.
New maps use the US region and US road-marking standard.
Europe is reserved as a future regional preset and is not selectable.
The US standard renders white edges and same-direction dividers, plus yellow
opposing-direction centre lines and one-way left edges.
The left edge is the left side of the direction of travel.
At multiway junctions, section-owned edge lines, dividers, centre lines, and
one-way arrows terminate against the shared rounded pavement boundary.
Offset edge lines follow their own valid pavement boundary, while paired
yellow centre strokes share one conservative termination interval.
Very short dashed fragments are omitted only on junction-facing intervals;
ordinary short roads keep the standard short-road behavior.

### Turning circles

A turning circle is one paved area without an island, lane markings, or signs.
In the road network it is a ring of short one-way segments with
`isTurningCircle`, so vehicles use it like every other road and drive around it
counterclockwise.
When a player removes a part of the ring, the rest is an ordinary curved road.
There is no tool to build a turning circle yet, and the bundled map has none.

### Width transitions

Two roads of different widths meet in a transition, in which every edge follows a
reverse curve: two equal curves that meet in the middle.
The rules are the same for a road that becomes wider and for one that becomes
narrower, and for straight, curved, and angled connections.

- The reference path of a road is the middle of its pavement.
  The line between both directions is a separate line with its own curve.
  It lies beside the middle when the directions have different numbers of lanes.
- Two roads of the same width have the same edges. Between 2+3 and 3+2 lanes, for
  example, only the line between both directions moves, by one lane.
  Curbs, sidewalks, and plants keep their place, and the outer lanes stay straight.
  This curve lies in the middle of the connection and uses both roads.
- Every change of the width is symmetric: both sides move by the same distance.
  When the line between both directions moves as well, all three lines share one
  curve.
- A change of the width lies beside the narrower road, so a wide section has its full width
  from end to end.
  It uses a part of the wide road only when the narrow one is too short.
- A lane opens over 8 units of length for each unit of width up to 30 mph, and
  over 15 units from 50 mph.
  A lane that ends uses the US merging taper: `L = W * S^2 / 60` below 45 mph and
  `L = W * S` from 45 mph.
  The higher speed limit of the two roads counts.
- A transition becomes shorter when a junction, a road end, or another
  transition is near.
  An edit that leaves less than 5 units of length for each unit of width is
  rejected. Older maps with such a place still open.
- A point every 0.2 units describes the curve, however few points the road has.
- At an angled connection the roads first turn and then change their width.
- In front of [turn lanes](#turn-lanes) the width changes in two steps.
  Both directions first move apart over the length of a merging taper, which only a
  left-turn lane needs. The turn lanes then open.
  Both steps lie in the narrow road, so the queue keeps its length.
- A change of the width that would take the land of a building is rejected, see
  [Adaptive landscaping](./adaptive-landscaping.md#road-validation).

`src/roads/widening/roadTransition.ts` plans both edges of a transition and
the line between both directions.
The asphalt, curbs, sidewalks, [markings](./road-markings.md#width-transitions),
traffic overlay, and [vehicle paths](./vehicle-routing.md#width-transitions) all
read this one description.

Two lanes cannot be added on one side only.
Only turn lanes move a road sideways on purpose: a right-turn lane widens its own
side, so the through lanes stay in line with the road behind the intersection.
Asymmetric roads of maps that were saved before the reference path became the
middle of the pavement lie half a lane beside their old place.
There is no road type with 1+3 lanes.
When the opposite approach has room for neither a left-turn lane nor an island,
through traffic moves sideways by half a lane inside the intersection, and dotted
lines lead it.

Committed road surfaces use the scanned `Clean Asphalt` material from Poly Haven
(CC0), stored as a 2K JPG colour map in `public/textures/asphalt/`.
The map tiles every 2.1 scene units (about 12 m, since one unit is about
5.85 m), so the scanned grain is magnified compared with real asphalt.
It uses mipmaps with anisotropic filtering.
The `roadAsphaltTint` scene colour token tints the colour map.
The scan is very dark, so `ASPHALT_BRIGHTNESS` in
`src/scene/roads/asphaltTexture.ts` multiplies the tint above white to reach a
mid-grey road; raise or lower it to adjust the road brightness.
The surface is matte and has no relief or gloss.
Blueprint previews remain untextured and use the `road` colour token.
Limitations: the texture loads asynchronously, so road surfaces render without
detail for a moment after start-up; the map is about 3.3 MB;
the short tile can repeat visibly on very large paved areas.
Sidewalks and curbs use procedural textures generated in code.
Sidewalk tops show long paving slabs.
Slab joints run only across the sidewalk, about every 0.8 scene units along the
road edge.
Curb tops and every vertical roadside face show curb stones with a joint every
0.1 scene units along the road edge.
Top textures follow the asphalt boundary, so joints stay perpendicular to the
road on rotated and curved roads and fan out around rounded corners.
Limitations: at concave corners and at the start of a boundary ring the
pattern can jump or bend because those triangles use a single straight edge;
adaptive triangle splitting increases the roadside vertex count (a rounded end
cap alone adds hundreds of triangles; an ad-hoc test on a 9 by 9 grid of 144
road segments built the sidewalk geometry in about 0.9 s with about 280 thousand
vertices on the development machine, which is not a benchmark); the textures
have colour only, without normal or roughness maps; the sidewalk has no separate
curb stone row next to the asphalt.
The centre marking is dashed and stops before a junction.
Construction previews use the same road-marking layout as committed roads with a
translucent material.
Both layouts receive the map's active regional marking standard explicitly.
Dead ends retain rounded caps.

Curved road points are transformed into a smooth quadratic visual path without
altering the input points stored in the editor state.
Curved roads also retain their selected road profile.
Curved roads are network segments with a quadratic control point.
Their endpoints can reuse road nodes or split a straight or curved segment.
They render with the same mixed-width junction surfaces.

## Limitations

The contextual editor work in milestone 020.0 is in progress. The Junctions
category derives available selection outlines and hit regions from the current
rendered junction polygons. Junction selection is transient and does not alter
the road network or persisted data. Lane Connector and Approach Priority tools
reuse their existing stores and preserve the selected junction when switching
between those tools. Contextual selection for signs, markings, and roads is not
implemented yet.

In the Junctions category, a short touch selects a junction.
Dragging one finger moves the camera, and multi-touch gestures control the camera
without selecting a junction.

Interior curve-to-curve crossings are not supported.
Endpoint connections are supported.
A curved road chord is never treated as a road crossing.
Road crossings at different elevations are not supported.
