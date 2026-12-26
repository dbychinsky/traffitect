# Adaptive HUD and Persistent Touch Construction

## Desktop regression root cause

The 019.2 implementation selected the mobile HUD from viewport width and height
alone.

It also used shared responsive CSS to reposition the desktop category rail,
catalogue, settings, and history panels.

As a result, a narrow or short desktop browser could receive mobile controls,
and the desktop composition no longer retained its accepted modular layout.

`MobileEditorControls` was also mounted by `EditorHud`, so desktop displayed
touch-specific controls by default.

## Interface selection

`interfaceLayout.ts` contains the pure automatic layout policy.

Auto mode considers primary and available pointer precision, hover support,
touch capability, and viewport space.

It does not use user-agent detection, the last pointer event, or viewport width
alone.

Fine-pointer hover-capable hybrid and desktop systems retain the desktop layout.

Touch-first phones and constrained touch landscape layouts use the mobile
layout.

`interfaceLayoutStore` persists the player preference: `auto`, `desktop`, or
`mobile`.

The interface selector is available from global settings and the mobile touch
controls in production and development builds.

## HUD composition and windows

Desktop and mobile are chosen as independent compositions by `App`.

Desktop positioning no longer changes through mobile breakpoint rules.

`ManagedHudPanel` provides reusable pointer-event dragging, viewport clamping,
collapse and restore behavior, and persisted position state.

Desktop windows are docked in the side columns until the player drags them.

`hudWindowStore` stores only presentation data in versioned local storage.

It separates desktop, mobile portrait, and mobile landscape layout buckets.

Reset Layout removes only the active presentation bucket.

It does not affect gameplay data, editor history, simulation state, or an
active construction draft.

On mobile, Traffic, Traffic statistics, and Traffic demand are managed windows.

Buttons in the status bar open Traffic and Traffic statistics.

The button for Traffic demand is beside Undo and Redo.

Only one of these windows is open at a time.

Drag its title bar to reposition it without activating traffic controls.

The camera and touch-construction settings start collapsed.

Mobile category, camera, and construction controls use compact 36 px targets
to reduce map obstruction.

## Persistent construction presentation

Fixed Crosshair mode and pointer visibility are persisted in
`constructionInputStore`. The former Offset Pointer preference is ignored.

Touch gesture ownership is separate from the construction target.

Finishing or cancelling a physical pointer gesture releases only ownership.

It no longer clears the stored touch target or editor preview.

`TouchConstructionInput` keeps the latest projected world target in
`touchPointerPresentationStore` and continues using the existing semantic
construction controller for preview and confirmation.

The pointer visibility control is available in both builds.

## Verification

Automated coverage includes deterministic automatic-layout cases for a narrow
desktop, a touch-first phone, a hybrid device, and manual override behavior.

HUD window tests cover viewport position clamping and independent layout
buckets.

Browser and physical-device acceptance remain required for full drag behavior,
pointer projection during camera movement, and curved-road construction stages.

Representative browser-emulation screenshots:

- `artifacts/019.3-desktop-hud-restored.png`
- `artifacts/019.3-mobile-interface-selector.png`

## Known limitations

The browser test environment cannot reproduce mobile browser safe-area values
or native pointer cancellation behavior.

Physical-device acceptance must verify both touch models, the persistent target,
the straight and curved preview, window dragging, layout reset, and switching
between portrait and landscape.
