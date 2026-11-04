# Road Editor

## Status

The initial road editor is implemented in the browser prototype.

It creates visual road segments only.

It does not create a road network, lanes, intersections, routes, or traffic
simulation.

## Controls

1. Select **Build road** or press `R`.
2. Click the terrain to place a start point.
3. Click additional points to extend the road.
4. Select **Finish road** or press `Enter` to retain a road with at least two
   points.
5. Select **Cancel draft** or press `Escape` to discard the road currently
   being edited.

While the tool is active, orbit camera controls are disabled to reserve primary
pointer input for road construction.

## Angle Snap

The **90 degree angle snap** checkbox is enabled by default.

For every segment after the first, the preview snaps to the nearest direction
that is parallel or perpendicular to the preceding segment when the pointer is
within ten degrees of that direction.

A snapped preview is rendered in a darker blue.

The first segment remains freeform so that a road can start at any direction.

## Construction States

A road in the current draft is a transparent blueprint with an opaque centre
line that shows its planned route.

Select **Finish road** or press `Enter` to confirm construction.

The confirmed road becomes an opaque black surface.

## Rendering

Committed road points are transformed into a rounded visual path.

This rounds visible corners without altering the input points stored in the
editor state.

The current surface is a visual prototype with a centre marking and rounded end
caps.

It does not validate overlaps, join roads, or construct an intersection.
