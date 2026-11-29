# Native-like Multi-touch Camera Controls

## Scope

Milestone 019.5.1 restores touch camera navigation without changing road
geometry, editor semantics, desktop controls, or the mobile HUD layout.

## Root cause

In 019.5, `TouchConstructionInput` installed a capture-phase listener for
Offset Pointer.

The first touch claimed and captured the editor pointer, then stopped event
propagation.

When a second touch arrived, it only interrupted the editor pointer.

`CameraControls` therefore did not receive a coherent two-pointer sequence.

The separate `TwoFingerRotation` listener also received a different pointer
set from the pan and zoom handler.

The conflicting handlers caused touch camera navigation to stop or behave
unpredictably while an editor tool was active.

## Gesture ownership

`TouchGestureOwnership` is the single authoritative physical gesture state
machine.

It uses these states:

- `idle`;
- `single-camera`;
- `editor-targeting`;
- `multi-camera`;
- `waiting-for-release`.

The first pointer uses editor targeting only for an active Offset Pointer
operation.

Every other first pointer pans the camera.

The second pointer always transfers the sequence to multi-touch camera
navigation.

When one pointer leaves a multi-touch sequence, the remaining pointers wait
until all are released.

They cannot become an editor gesture or place an editor target.

Additional pointers keep camera ownership.

The first two stable pointer identities define the active transformation pair.

## One-finger interaction

Without a targeting operation, one finger pans the map.

Offset Pointer keeps one-finger target adjustment.

Fixed Crosshair uses one-finger camera pan and updates its map target from the
fixed screen position.

All editor confirmations remain explicit HUD actions.

## Combined two-finger transformation

`TouchCameraGesture` calculates an incremental transform from the first two
active pointers.

Each update contains midpoint movement, a pinch ratio, and normalized angle
change.

The camera adapter applies panning, zooming, and rotation in the same update.

Increasing pointer distance reduces camera distance.

Decreasing pointer distance increases camera distance.

Rotation is limited to the world vertical axis.
The map rotates in the same screen-space direction as the two-finger twist.

Very short pointer distances disable zoom and rotation calculations.

The angle delta is normalized across the negative and positive angle boundary.

## Gesture anchoring

The adapter projects the previous gesture anchor onto the road plane.
It applies pinch and translation, then compensates the camera target by the
world-space difference at the gesture anchor.
The midpoint is the default gesture anchor.
During a meaningful rotation around an approximately stationary finger, that
finger remains the gesture anchor for pinch and translation.

Rotation is applied separately around the fixed construction crosshair at the
centre of the canvas.
The ground point under the crosshair stays fixed during a pure rotation.
Combined gestures can also pan or zoom the map.

Camera boundaries and zoom limits remain enforced by `CameraControls`.

Exact anchoring is not possible when those constraints clamp the requested
target or distance.

## Camera integration

Built-in `CameraControls` touch actions are disabled.

`MapCameraControls` owns every canvas touch event in capture phase.

This prevents built-in and custom handlers from processing one gesture twice.

Pointer capture is retained by the canvas and gesture state resets on pointer
cancel, capture loss, focus loss, orientation change, resize, and unmount.

The existing camera command store remains the button navigation bridge.

All eight camera commands continue to use the existing `CameraControls`
instance.

## Construction state preservation

Multi-touch navigation never calls editor confirm, cancel, or removal actions.

Confirmed construction points and selected tools remain unchanged.

Fixed Crosshair recalculates its target from the current camera view.

Offset Pointer preserves its world target and reprojects its marker while the
camera moves.

## Desktop compatibility

Mouse buttons, the mouse wheel, WASD, and arrow-key navigation are unchanged.

Touch handling filters only `pointerType === "touch"`.

The same physical touch rules work with mobile and desktop HUD layouts.

## Automated tests

The regression suite covers:

- ownership transfer from editor targeting to multi-touch camera navigation;
- waiting for all touches after a multi-touch gesture;
- deterministic handling of extra pointers and interruption;
- horizontal, vertical, and diagonal midpoint movement;
- pinch zoom in and out;
- clockwise and counterclockwise rotation;
- stationary-finger anchoring;
- angular wraparound;
- combined translation, zoom, and rotation;
- very short pointer distances;
- stable pointer pair identity;
- all eight camera HUD commands.

The complete Vitest suite passed with 90 files and 936 tests.

## Browser verification

Browser-emulated touch verification covered the 390 by 844 portrait viewport in
development and a locally served production bundle.

It included fixed-crosshair straight and curved construction, two-finger camera
movement during every curved stage, and explicit HUD confirmation.

The 844 by 390 landscape viewport completed a two-finger camera gesture with
no application console errors.

The emulation does not replace physical-device verification.

## Physical-device acceptance checklist

- Pan with one finger when no targeting tool is active.
- Adjust an Offset Pointer target with one finger.
- Pan beneath Fixed Crosshair with one finger.
- Pan, pinch, rotate, and combine all three with two fingers.
- Test a stationary finger while the other finger rotates around it.
- Add a second finger during every road construction stage.
- Release one finger during a two-finger gesture, then release the other.
- Verify that no editor operation is confirmed or cancelled by gestures.
- Verify Offset Pointer marker alignment after camera navigation.
- Verify Fixed Crosshair target updates after camera navigation.
- Verify sign, marking, removal, and manual route tools.
- Verify all eight Camera window buttons after camera rotation.
- Verify portrait and landscape orientations on physical devices.
