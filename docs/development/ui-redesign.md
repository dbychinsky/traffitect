# Compact Modular UI Redesign

## Scope

The first milestone replaced the persistent left-side tool and traffic stacks
with independent compact HUD windows around the 3D viewport.
Checkpoint 021.5b reworked the layout after the pattern of city builders such as
Cities: Skylines 2: simulation controls and tools form one row at the bottom, and
information windows are docked at the sides.
Both changes preserve all editor, routing, simulation, road-marking, and
traffic-sign behavior.

## Previous Interface Problems

The previous UI permanently displayed the full `RoadToolbar` and full vehicle
route panel together.
This reserved a large vertical region on the left edge, repeated road
configuration in the tool grid, and rendered both manual route forms at once.
Road construction, marking, sign, removal, and history controls shared one
large panel despite being contextual operations.

## Control Inventory and Migration

| Control                                         | Location                                  |
| ----------------------------------------------- | ----------------------------------------- |
| Road profiles                                   | Roads catalogue                           |
| Straight and curved shape                       | Road settings panel                       |
| One-way and two-way direction                   | Road settings panel                       |
| Road magnet                                     | Road settings panel                       |
| Road section removal                            | Remove catalogue                          |
| STOP and YIELD placement/removal                | Signs catalogue and sign settings         |
| Crosswalk placement/move/removal/restore        | Markings catalogue and crosswalk settings |
| Undo and redo                                   | Bottom-right History panel                |
| Start, pause, and resume                        | Simulation bar and Traffic window         |
| Automatic/manual traffic mode                   | Traffic window                            |
| Traffic intensity and fleet actions             | Traffic window, automatic mode            |
| Route A/B selection and endpoint/fleet controls | Traffic window, manual mode               |
| Map selection and scenario options              | Game mode menu in the title bar           |
| Network statistics and efficiency chart         | Traffic statistics window                 |
| Traffic flow overlay                            | Simulation bar, beside Flow               |
| Road and intersection statistics                | Click on the map with the overlay on      |
| Lane overlay                                    | Interface settings, development builds    |
| Scenario goals                                  | Goals window                              |
| Map import/export                               | Folder button in the status strip         |

## Workspace Layout

- Top-left: title bar with the game mode menu.
  The docked Traffic statistics window is below it, followed by the statistics of
  the selected road or intersection.
- Top-right: status strip with the display frame rate, region, map files, and
  settings.
  The docked Traffic window and, in a scenario, the Goals and Traffic demand
  windows are below it.
- Bottom-left: simulation bar with start, pause, or resume, the simulation time,
  the vehicle count, and the flow efficiency.
  The last two open the Traffic and Traffic statistics windows.
  The layers button beside them shows the traffic flow overlay.
- Top centre: legend of the traffic flow overlay while it is on.
- Bottom centre: tool dock with Roads, Junctions, Signs, Markings, Remove, and
  Service.
- Above the dock: the catalogue of the open category and the settings of the
  active tool.
- Bottom-right: History panel.

Windows stay docked in their column until the player drags them by the header.
"Reset layout" in Interface settings docks them again.
A column scrolls when its windows do not fit.

Small screens use a status bar at the top and the tool dock at the bottom.
The status bar has the game mode menu and buttons for statistics, the traffic flow
overlay, traffic, and start or pause.
In a scenario, the buttons for goals and traffic demand are beside Undo and Redo.
Only one of these windows is open at a time.
The statistics of a selected road or intersection give way to them.

| Desktop                                                | Mobile                                               |
| ------------------------------------------------------ | ---------------------------------------------------- |
| ![Statistics on desktop](images/ui-021-5b-desktop.png) | ![Statistics on mobile](images/ui-021-5b-mobile.png) |

## UI Architecture

`src/state/hudStore.ts` holds presentation-only state:

- open category;
- last selected tool per category;
- collapsed Diagnostics window.

`src/state/hudWindowStore.ts` holds the position and collapsed state of each
window per layout and saves them in the browser.
`ManagedHudPanel` is the shell of every such window.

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
Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z, R, and curved-road Enter behavior remain
available.
Letter shortcuts use the key position when a keyboard layout, such as Russian,
has no Latin letter on the key.
A click on the map starts a road only while the HUD shows no other category.
Loading, restarting, or importing a map closes the active tool, because its
selections refer to the previous map.
P starts, pauses, or resumes the simulation.
The keys 1 to 6 open the tool categories.
While a depot is being placed, R and Shift+R rotate it.

## Tool Selection Hierarchy

The primary tool path contains exactly two levels:

1. Tool dock.
2. Catalogue tool.

Selecting a road, sign, crosswalk, or demolition tool takes two clicks from a
normal workspace.
Tool-specific actions and parameters are beside the catalogue.
Switching or closing a category cancels an incompatible editor action through
the existing store cancellation APIs.

## Traffic Window

The collapsed Traffic window shows only its header, because the simulation bar
has the vehicle count and the pause command.
Its Automatic mode has the intensity selector, spawn interval,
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

## Visual Comparison of the First Milestone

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

The captures below show the first milestone.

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
collapse, manual Route A/B switching, route configuration preservation,
window docking and dragging, simulation control, keyboard shortcuts, the game
mode menu, the statistics window, the mobile overlays, catalogue close cancelling the editor, remembered tool
reactivation, and the status strip.

Manual browser review covers:

- default workspace;
- road catalogue and settings;
- marking and sign catalogues;
- crosswalk action settings;
- collapsed and expanded traffic modes;
- 1280 by 720, 1366 by 768, 1920 by 1080, and 2560 by 1440 viewports.

The measurements below describe the first milestone.

At 1280 by 720, the expanded Traffic panel measures about 258 by 376px,
Diagnostics about 150 by 46px, the category rail about 50 by 182px, and
History about 102 by 90px.
The right-side panels retain a 14px horizontal gap in the expanded state.

## Known Limitations

- Windows cannot be resized, and a moved window returns to its column only
  through "Reset layout".
- Diagnostics are a development-only area because the underlying controls are
  development-only.
- Tooltips currently use native button titles.
  A richer tooltip primitive can be added without changing the tool registry.
- The simulation has no speed control.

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
