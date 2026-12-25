# Compact Contextual Mobile HUD

## Scope

Milestone 019.9.5 refactors the mobile HUD to prioritize the map viewport.
The changes affect mobile presentation only.

The desktop HUD, road geometry, lane connectivity, routing, traffic rules, and
simulation algorithms remain unchanged.

## Mobile presentation

The mobile HUD has three bottom-dock states:

- **Idle** displays tool categories.
- **Tool selection** displays the selected category catalogue and categories.
- **Active tool** displays the selected tool, a return-to-selection control,
  expandable settings, and only applicable contextual actions.

Selecting a road profile collapses the catalogue and category rail.
Straight or curved construction, road direction, and magnetic snapping are
available in expandable settings.
Expanding or collapsing settings does not deactivate the tool, cancel a draft,
or change the construction target.

Lane Connector, markings, signs, and other editors use the same progressive
disclosure.
Their existing explicit mobile confirmation actions remain available where
applicable.

The top status bar contains the game mode menu, FPS, flow efficiency, vehicle
count, and the start, pause, or resume action.
The efficiency and vehicle count open the Traffic statistics and Traffic windows.
The permanent Traffitect title is not shown on mobile.
Undo and Redo are separate compact buttons without a History window.
Camera navigation is revealed by one compact icon button.
Existing camera gestures and the Fixed Crosshair and Offset Pointer modes are
unchanged.

The catalogue remains backed by `editorToolRegistry.ts`.
Tool activation and deactivation continue to use `useEditorToolActions.ts`.
The desktop composition in `EditorHud.tsx` is unchanged.

## Layout and measured footprint

Measurements use Playwright browser emulation, CSS pixels, and a fresh mobile
preference.
They do not include a physical device's browser chrome or safe-area insets.

At 390 by 844:

- Before: the permanent title/status region measured 374 by 48.
- Before: the road action area and category rail together measured 390 by
  131, while History and Camera occupied additional floating windows.
- After idle: the bottom category dock measures 390 by 68, including its
  vertical padding.
- After road construction: the collapsed active dock measures 390 by 124,
  or 14.7 percent of the viewport height.
- After road settings expansion: the dock measures 390 by 228; the settings
  remain intentionally expandable and can
  exceed the compact active-state target.

At 844 by 390:

- Before: road actions and categories together measured 844 by 125.
- After road construction: the one-row active dock measures 844 by 60, or
  15.4 percent of the viewport height.

Primary mobile buttons use 44 by 44 CSS pixel targets where practical.
Physical-device safe-area and touch-ergonomics measurements remain outstanding.

## Browser screenshots

Screenshots were captured at representative portrait and landscape sizes:

- `artifacts/019.9.5-before-mobile-idle-390x844.png`
- `artifacts/019.9.5-before-road-construction-390x844.png`
- `artifacts/019.9.5-before-mobile-landscape-844x390.png`
- `artifacts/019.9.5-after-mobile-idle-390x844.png`
- `artifacts/019.9.5-after-road-construction-390x844.png`
- `artifacts/019.9.5-after-road-settings-expanded-390x844.png`
- `artifacts/019.9.5-after-road-construction-844x390.png`
- `artifacts/019.9.5-after-lane-lines-active-844x390.png`

The before screenshots show the mobile HUD before this refactor.
The after screenshots show the updated HUD in the same browser emulation.

## Verification coverage

Automated tests cover mobile category and catalogue transitions, road profile
selection, road settings, construction draft retention, lane connector
settings, marking actions, traffic controls, camera commands, fixed
crosshair visibility, and existing straight and curved construction actions.

Browser emulation covers portrait and landscape layouts, road construction,
settings expansion, and accessible control bounds.

## Known limitations

Physical-device verification was not performed.
Browser emulation does not reproduce native pointer cancellation, actual
platform safe-area values, or physical touch ergonomics.
Expanded settings intentionally take more vertical space than the compact
active-tool state.
