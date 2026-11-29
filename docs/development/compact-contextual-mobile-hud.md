# Compact Contextual Mobile HUD

## Scope

Milestone 019.4 replaces the mobile floating editor-window composition with an
anchored contextual bottom dock.

Desktop HUD composition, mouse controls, keyboard controls, interface layout
detection, and independent desktop window layouts remain unchanged.

## Previous mobile layout problems

The previous mobile composition made tool categories, tool settings, history,
construction actions, touch preferences, camera controls, and traffic separate
floating windows.

This used too much of the map, required manual rearrangement before road
construction, and gave every row an unnecessary title, drag control, and
collapse control.

## Mobile composition

The mobile HUD now has four presentation areas:

- A compact top status bar with the brand, frame rate, region, and traffic
  access.
- A map workspace without a fixed editor-tool palette.
- A bottom safe-area dock with contextual rows that expand upward.
- Draggable auxiliary windows for Traffic, Camera, History, and Options.

The permanent bottom toolbar contains Roads, Markings, Signs, Remove, and
Options.

Selecting a category reveals its registry-backed catalogue immediately above
the toolbar.

Catalogue buttons are compact and horizontally scrollable.

Selecting a road profile hides the catalogue and road settings to free map space.
Tap Roads again to reopen both the profile choices and road settings.
The selected category and tool remain active when a catalogue is hidden.

Contextual tool settings remain above the bottom toolbar without a window
header.
Road shape, direction, and snapping controls wrap into visible rows rather than
being hidden in a horizontally clipped settings strip.

Road construction adds a compact action row with stage feedback, Cancel,
Confirm, Finish, Undo, and Redo.

## Functionality preservation

`editorToolRegistry.ts` remains the only catalogue source.

`useEditorToolActions.ts` retains editor selection semantics.

Tapping the active category toggles its catalogue without deactivating the
selected tool.
For road construction, the same action also toggles the road settings.

Selecting a different category deactivates the previous editor tool.

Undo and Redo use a dedicated movable History window, separate from tool
categories.

Options retains Auto, Desktop, and Mobile preference, Fixed Crosshair
visibility, Reset Layout, and a confirmed Clear Saved Settings action.
The action clears only Traffitect preferences in local storage and reloads the
page; it does not clear the browser HTTP cache.
The confirmation warns that the current unsaved road network will be lost.

## Auxiliary windows and layout migration

Traffic, Camera, History, and Options use `ManagedHudPanel`.

They retain drag-handle, collapse, restore, viewport clamping, and independent
portrait and landscape persistence.
Dragging a managed window avoids other managed windows and the mobile status
bar and bottom dock.
Traffic and Options temporarily replace the History and Camera windows on
mobile so the auxiliary controls do not compete for the limited map area.

Camera starts collapsed on mobile.

Rows that moved into the dock no longer read their former mobile managed-window
positions.

Existing obsolete positions for Tools, Catalogue, Settings, History, and
Construction are therefore safely ignored.

Desktop layout buckets are not changed.

Reset Layout removes the active mobile auxiliary-window bucket and does not
modify game state.

## Measured browser-emulation footprint

At 390 by 844 CSS pixels with fresh preferences:

- Idle HUD uses approximately 100 px of vertical space for the status bar and
  category dock.
- Idle map workspace is approximately 88 percent of viewport height.
- Road construction uses approximately 186 px of vertical dock space.
- Road construction map workspace is approximately 78 percent of viewport
  height.

These are browser-emulation measurements.

They do not include a physical device's browser chrome or platform safe areas.

## Browser verification

Development-browser checks covered 320 by 568, 360 by 640, 360 by 800,
390 by 844, and 430 by 932 portrait viewports.

Landscape checks covered 800 by 360 and 844 by 390.

Desktop regression checks covered 1280 by 720.

Captured screenshots:

- `artifacts/019.4-mobile-idle.png`
- `artifacts/019.4-mobile-roads-catalogue.png`
- `artifacts/019.4-mobile-road-construction.png`
- `artifacts/019.4-mobile-landscape.png`
- `artifacts/019.4-desktop-regression.png`

The browser console reported no application errors.

Automated coverage checks bottom toolbar visibility, category catalogue
selection and dismissal, the separate history row, Options availability,
camera controls, traffic controls, managed-window controls, and existing editor
tests.

## Known limitations

Physical-device verification was not performed.

Browser emulation does not reproduce real mobile safe-area values, native
pointer cancellation, or physical touch ergonomics.

Non-road editor tools remain accessible through the same contextual dock, but
their detailed touch editing workflows remain subject to their existing input
limitations.

## Physical-device acceptance checklist

- Verify the 44 px category and construction targets in portrait.
- Verify one-handed Roads, Markings, Signs, Remove, and Options selection.
- Verify catalogue scrolling with all Markings tools.
- Verify straight and curved construction previews with Fixed Crosshair.
- Verify repeated category taps close nested panels.
- Verify Undo and Redo remain separate from category icons.
- Verify persistent target and preview after opening dock rows and Options.
- Verify Traffic, Camera, and Options drag, collapse, restore, and Reset
  Layout.
- Verify portrait-to-landscape state preservation.
- Verify no auxiliary window covers the initial construction target.
- Verify desktop mode remains unchanged after switching back from mobile.
