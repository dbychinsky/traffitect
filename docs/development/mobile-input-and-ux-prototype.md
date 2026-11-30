# Cross-platform Input Foundation and Mobile UX Prototype

## Scope

This prototype adds a shared input boundary and a responsive construction HUD.

It keeps the existing road network, snapping, validation, geometry, routing,
traffic simulation, editor store, and tool registry authoritative.

The prototype does not select a final touch model or redesign every editor tool.

## Existing Input Architecture

Before this change, `RoadEditorInput` directly converted React Three Fiber
ground-plane events into road-editor store calls.

Mouse clicks committed construction points.

Pointer movement maintained hover state and construction previews.

Right-click finished or abandoned a desktop draft depending on its state.

`MapCameraControls` used CameraControls for right-button panning, middle-button
rotation, mouse-wheel zooming, and keyboard navigation.

HUD panels stopped pointer and wheel propagation, but the canvas had no
touch-specific ownership rule or `touch-action` declaration.

The desktop-specific assumptions were mouse buttons, hover previews, wheel
zooming, keyboard shortcuts, continuous pointer movement, and right-click
finish behavior.

## Shared Semantic Input Design

`src/scene/input/editorConstructionController.ts` is the construction input
boundary.

It exposes semantic preview, confirm, cancel, and finish operations and routes
them to the existing road-editor store.

The desktop ground-plane adapter now uses this controller for preview,
confirmation, and right-click finish behavior.

`TouchConstructionInput` adapts touch events or a viewport crosshair to the
same controller.

It does not contain road geometry, snapping, validation, or segment insertion
logic.

`cameraCommandStore` similarly bridges HUD camera buttons to the canvas-owned
CameraControls instance.

## Gesture Ownership

The offset-pointer adapter owns at most one touch pointer.

It captures that pointer on the canvas while the road tool is active.

A pointer release only ends physical gesture ownership.

It never confirms a construction point.

The explicit Confirm point control is the only touch confirmation path.

Introducing a second pointer releases the offset adjustment gesture without
committing, cancelling, or changing the logical draft.

Window blur, viewport resize, orientation changes, pointer cancellation, and
component unmount release physical ownership while preserving the road draft.

The fixed-crosshair model leaves one-finger panning to CameraControls.

Two-finger CameraControls gestures remain optional enhancements.

The canvas uses `touch-action: none` to prevent browser scrolling and browser
zooming only within the scene.

The HUD remains outside the canvas and preserves normal panel scrolling.

## Desktop Compatibility

Desktop mouse and keyboard bindings remain in place.

Left-click construction, hover previews, right-click finish, mouse camera
controls, wheel zooming, and keyboard movement keep their existing behavior.

The new construction actions call the same controller and do not replace
desktop input.

Camera button commands are additive and do not change desktop camera mappings.

## One-finger Camera Controls

The mobile HUD provides pan, zoom-in, zoom-out, rotate-left, and rotate-right
buttons with 44 CSS pixel targets.

One-finger touch drags pan the map when no construction adjustment owns the
gesture.

Lane Connector and Approach Priority preserve tap-to-select behavior. A drag
past the touch threshold transfers the single pointer to camera panning.

In fixed-crosshair mode, one-finger drags always pan the map underneath the
crosshair.

In offset-pointer mode, a one-finger drag adjusts the effective construction
point while construction is active.

The pan buttons remain available while that adjustment gesture is in use.

## Offset Pointer Construction

The Offset Pointer mode projects a point 72 CSS pixels above the finger onto
the ground plane by default.

The temporary development control adjusts that screen-space offset from 48 to
120 CSS pixels in eight-pixel steps before projection.

The resulting world coordinate is passed to the existing preview operation.

Existing endpoint snapping, angle assistance, invalid-preview feedback, and
road validation therefore apply unchanged.

Releasing the finger does not place a road point.

The player uses Confirm point to place the current effective point.

An overlay marker shows the effective point above the finger while it is being
adjusted.

## Fixed Crosshair Construction

The Fixed Crosshair mode displays a non-interactive crosshair at the centre of
the usable viewport.

Each rendered frame projects that screen position to the ground plane.

Camera panning, zooming, rotation, and viewport resizes update the point while
the logical construction state remains active.

The player uses Confirm point to choose the crosshair position.

No camera gesture automatically commits a road point.

## Responsive HUD

The existing category rail, catalogue, tool settings, and history controls are
reused rather than duplicated.

Portrait view moves the category rail to the bottom thumb area and places the
catalogue above it.

Construction confirmation, cancellation, and finish controls remain above the
main toolbar.

Camera controls move above the bottom tools or to an unobstructed upper area
while constructing.

Landscape keeps the modular desktop HUD arrangement where space allows and
keeps touch-sized camera, history, and construction controls available.

The temporary development-only touch mode selector remains available during
mobile testing, including while a tool category or road construction is active.
Mode changes are blocked while a physical touch gesture owns the pointer.

Safe-area insets are applied to the mobile edge controls.

## Orientation Preservation

The road editor, camera, network, history, and simulation remain in their
existing stores or canvas instances.

They are not recreated on viewport resize.

Only an interrupted physical touch gesture is cleared.

The fixed-crosshair projection is recalculated using the current canvas bounds
on every frame.

Browser verification confirmed that an unfinished fixed-crosshair draft
survives a portrait-to-landscape resize.

## Verification

Targeted automated coverage:

- `editorConstructionController.test.ts` verifies shared preview, confirmation,
  cancellation, and finish behavior through the existing editor state machine.
- `touchConstructionProjection.test.ts` verifies ground-plane projection and
  screen-space offset behavior.
- `touchGestureOwnership.test.ts` verifies single ownership, second-pointer
  interruption, and interruption reset behavior.
- `MobileEditorControls.test.tsx` verifies touch confirmation, camera commands,
  and fixed-crosshair visibility.

The targeted run passed 13 tests.

Browser review used a Chromium browser viewport emulation rather than mobile
hardware.

Reviewed viewports were 320 x 568, 390 x 844, and 844 x 390 CSS pixels.

The portrait review verified 44 CSS pixel essential controls, non-overlapping
bottom controls, Offset Pointer selection, Fixed Crosshair selection, explicit
construction actions, and the compact camera controls.

The fixed-crosshair browser review confirmed a Confirm point action, camera
zoom during an unfinished draft, and preservation of that draft after a
portrait-to-landscape resize.

Screenshots:

- `artifacts/mobile-portrait-offset-pointer.png`
- `artifacts/mobile-portrait-fixed-crosshair.png`
- `artifacts/mobile-landscape-fixed-crosshair.png`

The reviewed browser page had no application console errors.

The existing Three.js `THREE.Clock` deprecation warning remained.

## Performance Observations

No renderer or simulation quality policy changed in this prototype.

Device pixel ratio, antialiasing, shadows, vehicle count, draw calls, and
traffic demand keep their existing behavior.

The development HUD reported approximately 28 to 32 FPS during browser
viewport emulation with no active demo vehicles.

This is an observation from a development browser only.

It is not a mobile hardware benchmark and must not be used to claim mobile
performance.

Future quality-profile work should measure rendering resolution, shadow cost,
vehicle rendering, road regeneration, GPU timings, and fixed-step simulation
time on representative physical devices.

## Known Limitations

The touch models require real-phone acceptance before a default is selected.

The browser verification environment did not provide a physical touch device or
a touch-enabled Playwright context.

Consequently, physical pointer capture, pinch zoom, two-finger transitions,
browser interruption behavior, and one-handed reach need manual testing.

Only the road construction prototype and its essential camera controls are
adapted.

Marking and sign placement retain their current desktop interaction model.

There is no graphics quality profile in this milestone.

## Manual Mobile Acceptance Checklist

- Test Offset Pointer and Fixed Crosshair on a physical phone in portrait.
- Test both modes on a physical phone in landscape without requiring rotation.
- Select a road tool, pan, zoom, rotate, choose a start point, choose an end
  point, and undo the completed segment using one finger.
- Confirm that pointer release never constructs a road in Offset Pointer mode.
- Confirm that panning never constructs a road in Fixed Crosshair mode.
- Test straight, curved, continuing, one-way, and two-way construction.
- Verify endpoint snapping, angle snapping, invalid previews, cancellation,
  finishing, undo, and redo.
- Add a second finger during each mode and confirm that no point is committed
  or cancelled.
- Interrupt gestures with browser focus changes, incoming browser UI, and an
  orientation change.
- Verify that the draft, camera, selected tool, profile, history, and traffic
  state survive orientation changes.
- Check the requested portrait and landscape viewport matrix on physical
  devices where possible.
- Verify that HUD panel scrolling does not scroll or zoom the canvas.

## Road Marking Development Checkpoint

- 018.1 - STOP and YIELD marking management: completed.
- 018.2 - Longitudinal marking management: completed.
- 018.3 - Lane-use arrows and movement restrictions: completed and accepted.
- 018.4 - Pavement symbols and text: pending.
- 018.5 - Final road marking integration and verification: pending.

Road marking work resumes at 018.4 after acceptance of this mobile prototype.
