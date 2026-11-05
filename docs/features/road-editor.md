# Road Editor

## Status

The initial road editor is implemented in the browser prototype.

It creates visual road segments only.

It does not create a road network, lanes, intersections, routes, or traffic
simulation.

## Controls

1. Select the straight road icon and the two-way icon in the road tools panel.
   The curved and one-way icons are placeholders for future road types.
2. Click the terrain with the left mouse button to start a road, or press `R`.
3. Click additional points with the left mouse button to extend the road.
4. Click the terrain with the right mouse button without moving to confirm
   placed sections and discard only the current preview section. A right-button
   drag pans the camera instead.
5. Press `Enter` to retain every section of a road with at least two points.
6. Press `Escape` to discard the road currently
   being edited.

While the tool is active, orbit camera controls are disabled to reserve primary
pointer input for road construction.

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

Each left click confirms the current section and renders it as an opaque black
road before starting the next blueprint section.

Select **Finish road** or press `Enter` to confirm construction.

The confirmed road becomes an opaque black surface.

## Rendering

Committed road points are transformed into a rounded visual path.

This rounds visible corners without altering the input points stored in the
editor state.

The current surface is a visual prototype with a centre marking and rounded end
caps.

It does not validate overlaps, join roads, or construct an intersection.
