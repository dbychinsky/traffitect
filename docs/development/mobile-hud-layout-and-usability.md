# 019.2 Mobile HUD Layout and Usability

## Scope

This milestone adds a dedicated responsive mobile HUD composition for the
existing Offset Pointer and Fixed Crosshair construction prototypes.

The road editor store, construction controller, snapping, validation, road
geometry, camera bridge, and tool registry remain authoritative. No touch
construction algorithm or default touch mode was changed.

## Layout decisions

The mobile composition is selected for narrow viewports and short landscape
viewports using a media-query-backed hook. The desktop HUD remains rendered for
desktop-sized viewports.

Portrait and landscape mobile layouts share four regions:

- A compact top status bar with Traffitect, FPS, region, vehicle count, and a
  compact traffic expansion control.
- An unobstructed central scene area.
- A compact camera control entry point in the upper-right area. Its pan, zoom,
  and rotation commands expand on demand.
- A bottom dock containing the tool category rail, catalogue or selected-tool
  settings, history, and construction actions.

The existing catalogue, settings, history, and editor action components are
reused. The mobile composition does not duplicate tool semantics or editor
state.

The mode selector remains available during testing in development builds. It
keeps Offset Pointer distance adjustment visible and disables mode changes while
the touch gesture ownership store reports an active physical gesture.

Construction feedback is compact: the action area reports start-point or
next-point selection, and the Confirm point action is disabled until an
effective point is available and a draft preview is valid.

## Responsive behavior

- Safe-area insets and `100dvh` are used for edge placement.
- Essential buttons use approximately 44 CSS pixel touch targets.
- The bottom dock is bounded by the viewport height and scrolls internally when
  catalogue or settings content is taller than the available area.
- At narrow widths, history moves above the dock so it cannot overlap the
  category rail.
- At short landscape heights, the mobile composition remains active instead of
  falling back to the desktop side panels.
- Selecting a road tool closes the catalogue and leaves the construction action
  controls visible. Tool settings are hidden during active construction to
  prevent overlap with Confirm, Cancel, and Finish; selecting a category makes
  settings available again on demand.

## Main implementation files

- `src/components/Hud/MobileHud.tsx`
- `src/components/Hud/MobileStatusBar.tsx`
- `src/components/Hud/useMobileViewport.ts`
- `src/components/Hud/useEditorToolActions.ts`
- `src/components/Hud/MobileEditorControls.tsx`
- `src/state/touchGestureStore.ts`
- `src/scene/input/TouchConstructionInput.tsx`

`EditorHud` remains the desktop composition. Shared tool actions were extracted
to `useEditorToolActions` so desktop and mobile selection use the same store
operations.

## Verification

Automated checks completed:

- `npm run typecheck`
- `npm run lint`
- `npm run format:check`
- Targeted Vitest run for `EditorHud` and `MobileEditorControls`
- Targeted result: 15 tests passed

Browser viewport review used Chromium emulation, not physical hardware:

- Portrait: 320 x 568, 360 x 640, 360 x 800, 390 x 844, 430 x 932
- Landscape: 568 x 320, 640 x 360, 800 x 360, 844 x 390

The reviewed idle layouts kept the main controls within viewport bounds and
showed no application console errors. Screenshots:

- `artifacts/019.2-mobile-portrait-offset-idle.png`
- `artifacts/019.2-mobile-portrait-fixed-idle.png`
- `artifacts/019.2-mobile-landscape-offset-idle.png`
- `artifacts/019.2-mobile-landscape-fixed-idle.png`

Desktop regression was checked at 1280 x 800. The existing desktop side-panel
composition remained active.

## Limitations

Browser emulation does not validate physical-device touch behavior, browser
address-bar resizing, safe-area values, pointer capture interruption, or
one-handed reach. No physical phone acceptance was performed.

The final preferred touch interaction model remains intentionally undecided.

## Physical-device acceptance checklist

- Test Offset Pointer in portrait and landscape.
- Test Fixed Crosshair in portrait and landscape.
- Confirm that a touch release never commits a point in Offset Pointer mode.
- Confirm that one-finger panning remains available in Fixed Crosshair mode.
- Confirm that mode switching is blocked during an active gesture and works
  after the gesture ends.
- Confirm that invalid previews disable Confirm point and expose clear feedback.
- Confirm that catalogue, settings, camera controls, history, and construction
  actions remain reachable without page scrolling.
- Confirm that the unfinished draft survives orientation changes.
- Test constrained browser heights with the address bar visible.
