import * as THREE from 'three';

/** Maps editor mouse buttons without allowing OrbitControls to steal the LMB. */
export const ROAD_EDITOR_MOUSE_BUTTONS = {
    LEFT: null,
    MIDDLE: THREE.MOUSE.ROTATE,
    RIGHT: THREE.MOUSE.PAN,
} as const;
