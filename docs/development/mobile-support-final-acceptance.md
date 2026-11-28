# Mobile Support Final Acceptance

## Scope

Milestone 019.6 stabilizes the existing mobile interaction architecture on
`develop/019-mobile-support`.

It does not add gameplay mechanics, road profiles, signs, marking categories,
or a mobile or desktop HUD redesign.

The review covered the working tree, the implementation history since `main`,
the mobile development reports, deterministic regression tests, and selected
browser scenarios.

## Reviewed Implementation

- `MapCameraControls` owns custom touch camera input and HUD camera commands.
- `TouchConstructionInput` owns Offset Pointer adjustment and Fixed Crosshair
  target updates.
- `RoadEditorInput` reuses persistent targets for road, sign, marking, removal,
  lane, and route tools.
- `MobileHud` composes the contextual dock and its auxiliary windows.
- `ManagedHudPanel` owns auxiliary window dragging, cancellation, and
  persistence.
- `VehicleSystem` owns existing routing, automatic traffic, simulation, and
  development-only timing collection.

## Confirmed Defects

### Camera anchor compensation

Status: Passed after fix in deterministic and browser-emulated verification.

The camera adapter calculated the previous gesture anchor after applying pinch
and rotation.

Both anchor projections therefore used the transformed camera.

The translation compensation could not preserve the original world-space
anchor.

### Offset Pointer camera reprojection

Status: Passed after fix in browser-emulated verification.

Offset Pointer marker reprojection ran only while a touch gesture owned camera
navigation.

HUD camera buttons, keyboard navigation, and camera easing could move the
camera while ownership was idle.

The stored world target remained correct, but its marker stayed at an obsolete
screen position.

## Applied Fixes

- `MapCameraControls` now projects the previous gesture anchor before applying
  pinch and rotation.
- The camera projects the current gesture anchor after applying the transform.
- The camera compensates its target with the two world-space anchor points.
- `TouchConstructionInput` now reprojects the stored Offset Pointer target on
  every frame.
- The presentation store is updated only when the projected screen point moves
  by at least 0.1 CSS pixels.
- The change does not modify the selected world-space target.

## Automated Regression Tests

Status: Passed.

The complete verification suite passed with 92 test files and 941 tests.

Type checking, ESLint, Prettier, `git diff --check`, and the high-severity
production dependency audit passed.

`touchConstructionProjection.test.ts` now verifies that a stored world point
remains projectable after camera navigation.

Existing `TouchCameraGesture` tests cover horizontal, vertical, diagonal,
pinch, rotation, stationary-finger anchor, combined transforms, short
distances, and stable pointer pairs.

Existing `TouchGestureOwnership` tests cover editor-to-camera transfer and
release transitions.

Existing managed-window and persistence tests cover final drag position,
cancelled drag, capture loss behavior, and malformed persisted layouts.

## Camera Verification

Status: Partially passed in browser emulation.

- Passed by deterministic tests: horizontal, vertical, diagonal, pinch,
  clockwise, counterclockwise, stationary-finger, combined, and pair-stability
  transform calculation.
- Passed in browser emulation: all eight Camera window buttons issue commands.
- Passed in browser emulation: Fixed Crosshair straight and curved construction
  remains available after camera button navigation.
- Passed in browser emulation: a stationary finger at the crosshair produced
  zero measured world-target drift after a synthetic rotation gesture.
- Passed in browser emulation: Offset Pointer marker changed screen position
  after pan, zoom, and rotation without changing its stored world target.
- Passed by source review: CameraControls still enforces existing boundary and
  distance constraints.
- Requires physical-device verification: touch sensitivity, native capture,
  simultaneous pinch plus pan plus rotation, and behavior against boundaries.

## Road Construction Verification

Status: Partially passed in browser emulation.

- Passed in browser emulation: Fixed Crosshair straight construction reaches
  Set start, Build road, commit, Undo, and Redo through the mobile HUD.
- Passed in browser emulation: curved construction reaches Set start, Set
  direction, and an enabled Build road stage after camera navigation.
- Passed by existing deterministic tests: construction stages, preview
  validation, snapping, connection, cancellation, previous step, profiles, and
  road geometry behavior.
- Not tested in browser during this milestone: every profile and direction
  configuration, all endpoint and segment connection combinations, and all
  invalid-placement visual states.
- Requires physical-device verification: both target models throughout every
  construction stage.

## Sign and Marking Verification

Status: Passed by existing automated domain coverage.

Existing tests cover traffic-sign placement and removal, crosswalk placement and
editing, longitudinal marking management, lane-use arrow restrictions, and
STOP and YIELD marking management.

Not tested in browser during this milestone: every sign and marking operation
through both touch target models.

Requires physical-device verification: repeated explicit confirmations,
orientation feedback, invalid target feedback, and camera navigation during
each editor operation.

## Traffic Verification

Status: Partially passed by existing automated coverage.

Existing tests cover automatic traffic, manual routing, vehicle controls,
routing restrictions, traffic signs, markings, pause, resume, reset, and
vehicle limits.

Not tested in browser during this milestone: a complete active-fleet scenario
while changing layouts, moving windows, and editing roads.

The available Chromium automation session was throttled to approximately one
frame per second, so automatic traffic did not reach a representative vehicle
population.

## HUD and Window Management Verification

Status: Partially passed in browser emulation.

- Passed in browser emulation: the category rail stayed within every requested
  mobile viewport.
- Passed in browser emulation: compact contextual road actions and Camera
  controls were reachable at 390 by 844 CSS pixels.
- Passed in browser emulation: mouse drag moved the desktop Traffic window and
  persisted its position.
- Passed by automated tests: final drag position, cancelled drag, capture loss,
  clamping, and malformed persisted layouts.
- Not tested in browser during this milestone: touch drag and all persistence
  buckets after a complete reload.
- Requires physical-device verification: native touch capture cancellation,
  safe-area spacing, and touch ergonomics.

## Interface Switching and Desktop Regression

Status: Partially passed in browser emulation.

- Passed in browser emulation: forced Mobile showed the compact dock.
- Passed in browser emulation: forced Desktop retained the desktop HUD and hid
  mobile-only Camera and Options controls.
- Passed in browser emulation: desktop left-click road construction, Undo, and
  Redo worked at 1280 by 720 CSS pixels.
- Passed in browser emulation: keyboard movement and mouse-wheel input did not
  report application errors at 1920 by 1080 CSS pixels.
- Passed by existing deterministic tests: automatic layout policy and manual
  override logic.
- Not tested in browser during this milestone: a real hybrid input device and
  complete state preservation across every layout switch.

## Performance Measurements

Status: Not tested.

Environment:

- Windows browser automation through the Chromium Playwright MCP session.
- Vite development server.
- `ACUTE_EDITOR_JUNCTION_NETWORK` with seven segments, including curved and
  straight roads.
- Dev-only `window.__traffitectPerformance` collector.

The automation environment rendered at approximately one frame per second.

The collector captured only two zero-vehicle frames during idle collection and
12 zero-vehicle frames during a 12.5-second automatic-traffic attempt.

Those samples are not representative of rendering or simulation performance.

No FPS, frame-time distribution, camera responsiveness, preview responsiveness,
or 10, 25, and 50 vehicle measurements are claimed.

## Browser Evidence

Status: Passed for selected development-browser scenarios.

The mobile category rail was within the viewport at:

- 320 by 568.
- 360 by 640.
- 360 by 800.
- 390 by 844.
- 430 by 932.
- 568 by 320.
- 640 by 360.
- 800 by 360.
- 844 by 390.
- 932 by 430.

Desktop browser checks ran at 1280 by 720 and 1920 by 1080 CSS pixels.

Saved ignored artifacts:

- `artifacts/019.6-mobile-320x568.png`
- `artifacts/019.6-mobile-curved-road.png`
- `artifacts/019.6-desktop-1280x720.png`

Development-browser console checks reported no application errors.

The existing Three.js `THREE.Clock` deprecation warning remains.

The locally served production bundle showed the mobile dock, the Roads
catalogue, and the Two-lane road tool at 390 by 844 CSS pixels.

The GitHub Pages production build with `GITHUB_ACTIONS=true` completed
successfully.

## Known Limitations

No physical-device verification was performed.

Browser emulation does not reproduce native multi-touch dispatch, physical
pointer capture, browser chrome resizing, safe-area insets, or mobile GPU
performance.

The Vite build retains its existing chunk-size warning for chunks above 500 kB.

## Physical-device Acceptance Checks

Status: Requires physical-device verification.

- Verify both target models in portrait and landscape.
- Verify one-finger pan, multi-touch pan, pinch, rotation, and combined
  gestures.
- Verify camera boundaries and minimum and maximum zoom.
- Verify stationary-finger rotation and anchor stability.
- Verify all road, sign, marking, removal, lane, route, and traffic tools.
- Verify native pointer cancellation, auxiliary-window touch dragging, and
  layout persistence.
- Measure the representative performance scenario at zero, 10, 25, and 50
  vehicles on actual supported devices.

## Blockers

Physical-device acceptance and representative performance measurements remain
blocking requirements for declaring mobile support fully accepted.

There are no known source-level blockers after the confirmed fixes.

## Road Marking Roadmap

- 018.1 - STOP and YIELD marking management: completed.
- 018.2 - Longitudinal marking management: completed.
- 018.3 - Lane-use arrows: completed.
- 018.4 - Pavement symbols and text: pending.
- 018.5 - Final road marking integration and verification: pending.

## Readiness Recommendation

The branch is ready for manual physical-device acceptance after final automated
and production-browser verification.

It is not ready to declare the mobile milestone accepted until the blockers in
this report are closed.
