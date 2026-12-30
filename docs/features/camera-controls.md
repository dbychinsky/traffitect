# Camera Controls

The browser prototype uses a perspective camera with smooth map navigation.

## Keyboard

- `W` / `ArrowUp` moves forward on the screen.
- `S` / `ArrowDown` moves backward on the screen.
- `A` / `ArrowLeft` moves left on the screen.
- `D` / `ArrowRight` moves right on the screen.
- Hold `Q` to rotate left or `E` to rotate right around the camera target.

Movement is relative to the current camera rotation.
Holding a key moves the camera continuously with acceleration.
Releasing it applies smooth deceleration.
Movement speed scales with the current camera distance within a bounded range.

## Mouse

- Right-button drag pans the map.
- Middle-button horizontal drag rotates the camera around the map.
- Middle-button vertical drag changes the camera tilt.
- The mouse wheel zooms in and out.

The left mouse button remains available for the selected editor tool.
Without a tool, it does nothing on the map.
Camera controls do not create road points or cancel a draft.
A right-button click without moving retains the road editor's finish action.
A right-button drag only pans.

## Limits

The centre of the screen can reach the white line around the build area, but it
cannot leave the area.
The camera stays above the ground plane through a constrained polar angle.
Zoom limits allow a close road view and an overview of the whole build area.
The largest distance is 180 units.
