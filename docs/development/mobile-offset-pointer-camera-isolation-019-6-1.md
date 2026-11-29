# Milestone 019.6.1 Offset Pointer and Camera Gesture Isolation

## Scope

This milestone stabilizes Offset Pointer input when a physical touch sequence
changes from one finger to multi-touch camera navigation.

It preserves the existing road construction stages, road geometry, HUD layout,
Fixed Crosshair behavior, and desktop controls.

## Root cause

`MapCameraControls` changed `TouchGestureOwnership` to `multi-camera`
synchronously, but `TouchConstructionInput` cleared its active pointer through
a React effect. A queued pointer movement could therefore still update the
offset target after camera ownership had changed.

The first finger also moved the target before the second finger arrived. The
previous target was not captured and restored when the sequence became
multi-touch, so camera navigation could leave the editor target at the first
finger's position.

## Implementation

- Capture the Offset Pointer world target before the first touch can move it.
- Restore that target synchronously when ownership changes to `multi-camera`.
- Restore the construction preview together with the target.
- Check the authoritative `touchGestureStore` owner directly on every editor
  pointer movement.
- Do not initialize an Offset Pointer target while multi-touch or
  `waiting-for-release` ownership is active.
- Keep the restored target in world coordinates while the camera reprojects its
  presentation screen position.
- Keep `waiting-for-release` ownership until every pointer has ended.
- Restore the target on interrupted multi-touch sequences and clear the
  snapshot only after the sequence is idle.

## Regression coverage

Unit tests cover gesture ownership transitions, waiting-for-release behavior,
target snapshot restoration, two-finger panning, pinch zoom, rotation, and
screen/world reprojection.

Browser smoke verification covers the mobile Offset Pointer surface and
application console errors. Physical-device acceptance is still required for
actual touch hardware, especially rapid first-finger-to-second-finger
transitions, pointer cancellation, and camera movement latency.
