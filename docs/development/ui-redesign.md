# Compact Modular UI Redesign

## Scope

This milestone replaces the persistent left-side tool and traffic stacks with
independent compact HUD windows around the 3D viewport.
It preserves all existing editor, routing, simulation, road-marking, and
traffic-sign behavior.

The milestone does not add new road profiles, traffic rules, signs, route
generation, camera behavior, road geometry, or simulation controls.

## Previous Interface Problems

The previous UI permanently displayed the full `RoadToolbar` and full vehicle
route panel together.
This reserved a large vertical region on the left edge, repeated road
configuration in the tool grid, and rendered both manual route forms at once.
Road construction, marking, sign, removal, and history controls shared one
large panel despite being contextual operations.

## Control Inventory and Migration

| Existing control                                | Redesigned location                        |
| ----------------------------------------------- | ------------------------------------------ |
| Road profiles                                   | Roads catalogue                            |
| Straight and curved shape                       | Road settings panel                        |
| One-way and two-way direction                   | Road settings panel                        |
| Road magnet                                     | Road settings panel                        |
| Road section removal                            | Demolition catalogue                       |
| STOP and YIELD placement/removal                | Signs catalogue and sign settings          |
| Crosswalk placement/move/removal/restore        | Markings catalogue and crosswalk settings  |
| Undo and redo                                   | Independent bottom-right History panel     |
| Automatic/manual traffic mode                   | Expandable Traffic window                  |
| Traffic intensity and fleet actions             | Expanded automatic Traffic window          |
| Route A/B selection and endpoint/fleet controls | Expanded manual Traffic window             |
| Lane overlay                                    | Development Diagnostics panel              |
| Network import/export                           | Compact JSON button beside status settings |

## Workspace Layout

- Top-left: compact Traffitect identity.
- Left edge: four-button category rail for Roads, Markings, Signs, and
  Remove. Each button shows an icon and a caption.
- Beside the rail: one category catalogue at a time.
- Bottom-left: active road, crosswalk, or traffic-sign settings only.
- Top-right: one right-edge column holding a status strip (display frame
  rate, region, JSON tools, and settings) above the Traffic window.
- The JSON tools button is available in development and production builds.
  Development-only lane diagnostics remain in Interface settings.
- Bottom-right: persistent History window.

The bottom centre has no placeholder because no existing simulation controls
belong there.

## UI Architecture

`src/state/hudStore.ts` holds presentation-only state:

- open category;
- last selected tool per category;
- collapsed Traffic window;
- collapsed Diagnostics window.

It never owns road network, marking, sign, routing, or simulation data.
`roadEditorStore`, `vehicleRoutingStore`, and `vehicleDemoStore` remain the
authoritative sources for those systems.

`src/components/Hud/editorToolRegistry.ts` is the shallow typed registry of
currently implemented catalogue items.
`EditorHud` maps selected registry items to existing editor-store actions.
It does not contain placement, geometry, route, or simulation logic.

`HudPanel` is the shared compact panel shell.
It stops pointer and wheel propagation so a HUD interaction cannot reach the
R3F scene input.
`HudIconButton` reuses the existing road icon set for square, named controls.

`EditorHud` is the single keyboard coordinator for editor shortcuts.
Escape first cancels a construction draft, then exits an active editor mode,
then closes the contextual catalogue.
Ctrl+Z, Ctrl+Y, R, and curved-road Enter behavior remain available.

## Tool Selection Hierarchy

The primary tool path contains exactly two levels:

1. Category rail.
2. Catalogue tool.

Selecting a road, sign, crosswalk, or demolition tool takes two clicks from a
normal workspace.
Tool-specific actions and parameters are adjacent in the settings panel.
Switching or closing a category cancels an incompatible editor action through
the existing store cancellation APIs.

## Traffic Window

The collapsed Traffic window displays the active vehicle count (with the
fleet limit in Automatic mode), a chevron that expands it, and the existing
pause or resume command while vehicles are running or paused.
Its expanded Automatic mode keeps the intensity selector, spawn interval,
start, stop-spawning, pause/resume, and reset controls.
Stopping spawning remains a distinct action from pausing simulation.

Manual mode displays tabs for Route A and Route B but only renders the active
route form.
Switching a tab or collapsing the window preserves both route configurations,
vehicle counts, and route status in the existing stores.

## Design System Decisions

The HUD retains the dark blue engineering palette and generated design tokens.
Panels use content-sized layouts, 8px padding, 4px internal gaps, and 40px
main icon controls.
Only the active tool catalogue and settings panel are visible.
Panels are solid, borderless, and use dedicated `hud` design tokens
(surface, control, active control, control border, and two radii) added to
`tokens.json`. Catalogue cards show an icon with a short caption, and tool
settings use equal-width segmented buttons.
There is no backdrop blur or full-screen scrim.

The status strip frame rate is measured with `requestAnimationFrame` and is
refreshed twice per second.
It indicates the display frame rate only and is not a simulation or rendering
benchmark.
The region is read from the map settings and cannot be changed from the HUD.
The diagnostics button is available only in development builds.

Reopening a category reactivates its remembered tool.
The catalogue close button cancels the active editor tool.

## Visual Comparison

The old workspace used a fixed-width left stack containing an expanded traffic
panel and an expanded all-in-one road toolbar.
The redesigned default state occupies approximately 7 percent of a
1280 by 720 viewport, excluding the scene beneath it.
The road workspace remains visually dominant.

| Before                                                         | After                                                             |
| -------------------------------------------------------------- | ----------------------------------------------------------------- |
| ![Previous expanded left stack](images/ui-redesign-before.png) | ![Default compact workspace](images/ui-redesign-default-1280.png) |

Second visual pass, matching the supplied mockup (1366 by 768, crosswalk
tool and expanded Automatic traffic):

![Compact HUD with crosswalk tool and expanded traffic](images/ui-redesign-crosswalk-traffic-automatic-1366.jpg)

The captures below were taken before this visual pass and still show the
earlier styling.
They must be refreshed before manual acceptance.

- ![Road settings](images/ui-redesign-road-settings.png)
- ![Marking catalogue](images/ui-redesign-marking-catalogue.png)
- ![Crosswalk editing](images/ui-redesign-crosswalk-editing.png)
- ![Traffic-sign catalogue](images/ui-redesign-sign-catalogue.png)
- ![Collapsed traffic](images/ui-redesign-traffic-collapsed.png)
- ![Expanded automatic traffic](images/ui-redesign-traffic-automatic.png)
- ![Expanded manual traffic](images/ui-redesign-traffic-manual.png)
- ![Small desktop workspace](images/ui-redesign-small-desktop.png)

## Verification

Focused React tests cover category selection, catalogue closing, road tool
selection, crosswalk actions, Escape ordering, pointer isolation, traffic
collapse, collapsed pause, manual Route A/B switching, route configuration
preservation, catalogue close cancelling the editor, remembered tool
reactivation, and the status strip.

Manual browser review covers:

- default workspace;
- road catalogue and settings;
- marking and sign catalogues;
- crosswalk action settings;
- collapsed and expanded traffic modes;
- 1280 by 720, 1366 by 768, 1920 by 1080, and 2560 by 1440 viewports.

The measurements below predate the second visual pass and must be retaken.

At 1280 by 720, the expanded Traffic panel measures about 258 by 376px,
Diagnostics about 150 by 46px, the category rail about 50 by 182px, and
History about 102 by 90px.
The right-side panels retain a 14px horizontal gap in the expanded state.

## Known Limitations

- Panels are intentionally fixed to edge positions.
  Dragging, resizing, docking, and detachable windows remain out of scope.
- Diagnostics are a development-only area because the underlying controls are
  development-only.
- Tooltips currently use native button titles.
  A richer tooltip primitive can be added without changing the tool registry.
- No pause or speed controls are added in the empty bottom-centre region.

## Manual Acceptance Checklist

- [ ] Confirm the road network remains the primary visual focus.
- [ ] Select each category and verify only one catalogue is visible.
- [ ] Build straight and curved roads with each available profile.
- [ ] Place, move, remove, and restore crosswalks.
- [ ] In Move mode, select a segment crossing and then its new position.
- [ ] Place and remove STOP and YIELD signs.
- [ ] Confirm history buttons and keyboard undo/redo work.
- [ ] Confirm Escape cancels drafts, exits tools, then closes catalogues.
- [ ] Confirm HUD clicks, wheel input, and focus do not affect the canvas.
- [ ] Verify automatic traffic start, stop spawning, reset, and pause semantics.
- [ ] Verify Route A and Route B retain configuration when switching/collapsing.
- [ ] Review all supported desktop resolutions for overlap and accessibility.
