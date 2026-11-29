# Mobile Construction, Camera and Tool Interaction Refinement

## Scope

Milestone 019.5 refines the compact contextual mobile HUD introduced in
019.4.

It preserves the existing road construction geometry, desktop pointer
workflow, camera controller, traffic simulation, and compact mobile dock.

## Contextual construction actions

The mobile road action row no longer includes Finish.

The former mobile Finish action called
`finishRoadWithoutPreviewSection()`.

That action discards an incomplete draft, which does not match a primary
action labelled Finish.

The new row contains:

- an icon-only Cancel action;
- an icon-only Previous step action;
- a primary contextual action that fills the remaining row width.

Straight roads now show Set start followed by Build road.

Curved roads show Set start, Set direction, and Build road.

The primary action derives its stage from the existing `RoadDraft.points`
length and selected road shape.

It does not keep a separate UI-only construction stage.

Build road still calls the existing construction controller and store pipeline.

Invalid final-road preview validation disables the primary action and displays
the existing validation reason.

The curved-road direction stage only requires a non-zero preview distance from
the start point because it does not create a road segment yet.

Cancel clears only the current draft and preserves the selected road tool.

Previous step calls a new semantic store action.

For straight roads it returns from endpoint selection to start selection.

For curved roads it returns from endpoint selection to direction selection,
then from direction selection to start selection.

Committed roads are not removed by either action.

## Persistent mobile targeting

`TouchConstructionInput` now keeps an effective target for active non-road
editor tools as well as road construction.

Fixed Crosshair uses this target.

Touch movement continues to be physical input only.

HUD confirmation performs the semantic action.

Fixed Crosshair is the only mobile construction mode. Its target follows the
center of the screen.

It supports the complete road workflow through the contextual action row and
Camera window buttons without a canvas tap.

When an initial target is not ready, Set start uses the center of the map.

The former Offset Pointer preference is ignored when loading saved settings;
existing saves now use Fixed Crosshair.

Releasing a pointer does not confirm, cancel, or clear the target.

Adding a second pointer interrupts only the single-pointer adjustment owner.

The logical editor operation and draft remain intact.

`RoadEditorInput` reuses its existing selection functions to update hover
state from the persistent mobile target for signs, crosswalks, traffic-control
markings, longitudinal markings, pavement words, and road removal.

## Shared contextual tool actions

`MobileToolActions` provides one compact confirmation area for the active
non-road operation.

It invokes the existing road-editor and routing-store actions.

No mobile-specific placement or validation rules were added.

Supported explicit actions include:

- Place STOP sign, Place YIELD sign, and Remove sign.
- Place crossing, Select crossing, Move crossing, Remove crossing, and
  Restore automatic.
- Place, Move, Remove, and Restore automatic for STOP and YIELD markings.
- Set section start, Apply section, and Apply marking for longitudinal
  markings.
- Select lane for lane-use arrow configuration.
- Remove road.
- Confirm route start and Confirm route destination.

The action is disabled until the existing semantic target is valid.

The selected tool remains active after an operation.

## Camera navigation

The expandable Camera auxiliary window now supplies all button commands:

- Pan up, down, left, and right.
- Zoom in and out.
- Rotate left and right.

The controls are arranged as a directional pad with a separate zoom and
rotation row.

They continue to send commands through `cameraCommandStore` to the existing
`MapCameraControls` adapter.

The adapter consumes commands from its animation frame so HUD commands work
while the controller is canvas-owned.

The camera window remains draggable and collapsible.

Two-touch gestures retain CameraControls pinch zoom and pan behavior.

`TwoFingerRotation` observes the two touch pointers and applies an incremental
azimuth rotation through the existing CameraControls instance.

Its reference resets when the pointer count changes, on cancellation, focus
loss, or orientation changes.

This prevents an accidental rotation when a camera gesture changes back to one
pointer.

Single-finger camera input remains available during mobile target operations.

Two-finger navigation remains available while an editor tool is active.

## Desktop compatibility

Desktop mouse and keyboard behavior is unchanged.

The desktop right-click Finish behavior remains unchanged.

Mobile-only presentation uses the persistent mobile target and contextual
action components.

Desktop does not display mobile confirmation controls.

## Automated checks

Targeted coverage includes:

- Straight and curved previous construction stages.
- Removal of the mobile Finish action.
- Contextual start and direction labels.
- An enabled Set start action before the first touch target is available.
- A valid curved-road direction preview.
- Downward camera command.
- Two-finger rotation accumulation and reset behavior.
- Explicit disabled actions for sign placement and road removal.
- Existing full road editor store coverage.

## Browser verification

Browser emulation verified the category toolbar at 320 by 568, 360 by 640,
360 by 800, 390 by 844, and 430 by 932 portrait viewports.

Landscape checks covered 568 by 320, 640 by 360, 800 by 360, and 844 by 390.

Captured screenshots:

- `artifacts/019.5-mobile-sign-targeting.png`
- `artifacts/019.5-mobile-road-actions.png`
- `artifacts/019.5-mobile-camera-controls.png`
- `artifacts/019.5-mobile-landscape.png`

The browser console reported no application errors.

Browser emulation is not physical-device verification.

## Known limitations

Two-finger rotation is verified with deterministic pointer-angle tests and
browser-emulated interaction infrastructure.

It still requires physical-device tuning for sensitivity and midpoint
stability.

The lane-use arrow and manual route confirmation actions resolve existing lane
semantics from the persistent target.

Their rendered preview remains the existing selected-lane presentation rather
than a new mobile-specific overlay.

## Physical-device acceptance checklist

- Verify Set start and Build road with the centered Fixed Crosshair.
- Verify all three curved-road stages and Previous step at each stage.
- Verify Cancel preserves committed roads and selected tools.
- Verify target and preview survive pointer release and HUD interaction.
- Verify two-finger pan, pinch zoom, rotation, and combined zoom plus rotation.
- Verify a second finger never confirms or changes an editor operation.
- Verify all eight Camera buttons after camera rotation.
- Verify STOP and YIELD placement, orientation, preview, and removal.
- Verify junction and segment crosswalk placement and move selection.
- Verify longitudinal segment and section edits.
- Verify lane-use arrow lane selection and manual route endpoints.
- Verify road removal requires an explicit confirmation.
- Verify portrait and landscape target visibility and safe-area spacing.
- Verify desktop mode retains its existing mouse workflow.
