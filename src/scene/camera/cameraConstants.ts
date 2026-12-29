/**
 * Farthest distance that the camera renders.
 */
export const CAMERA_FAR_CLIP: number = 800;
/**
 * Nearest distance that the camera renders.
 *
 * A larger value keeps thin road layers apart on a distant overview.
 */
export const CAMERA_NEAR_CLIP: number = 0.3;
/**
 * Vertical field of view of the camera in degrees.
 */
export const CAMERA_FIELD_OF_VIEW: number = 45;
/**
 * Starting position of the camera as x, y, and z.
 */
export const CAMERA_INITIAL_POSITION: readonly [number, number, number] = [
    16, 40, 24,
];
/**
 * Initial point at the center of the map that the camera observes.
 */
export const CAMERA_INITIAL_TARGET: readonly [number, number, number] = [
    0, 0, 0,
];
/**
 * Closest allowed distance from the camera to its target.
 */
export const CAMERA_MIN_DISTANCE: number = 4;
/**
 * Farthest allowed distance from the camera to its target.
 */
export const CAMERA_MAX_DISTANCE: number = 180;
/**
 * Smallest allowed polar angle in radians, the steepest top-down view.
 */
export const CAMERA_MIN_POLAR_ANGLE: number = 0.35;
/**
 * Largest allowed polar angle in radians, the view closest to the horizon.
 */
export const CAMERA_MAX_POLAR_ANGLE: number = 0.95;
/**
 * Margin beyond the build area where the camera target can still move.
 */
export const CAMERA_BOUNDARY_MARGIN: number = 20;
/**
 * Resistance applied when the camera target pushes against the boundary.
 */
export const CAMERA_BOUNDARY_FRICTION: number = 0.15;
/**
 * Time in seconds over which camera motion eases.
 */
export const CAMERA_SMOOTH_TIME: number = 0.16;
/**
 * Speed multiplier of sideways camera dragging.
 */
export const CAMERA_TRUCK_SPEED: number = 1;
/**
 * Longest frame time in seconds that camera movement accounts for.
 */
export const CAMERA_MAX_FRAME_DELTA: number = 0.05;
/**
 * Time in seconds in which keyboard movement reaches its target speed.
 */
export const CAMERA_MOVEMENT_RESPONSE_TIME: number = 0.12;
/**
 * Horizontal keyboard rotation speed in radians per second.
 */
export const CAMERA_KEYBOARD_ROTATION_SPEED: number = Math.PI / 2;
/**
 * Highest keyboard movement speed in scene metres per second.
 */
export const CAMERA_MAX_MOVE_SPEED: number = 24;
/**
 * Lowest keyboard movement speed in scene metres per second.
 */
export const CAMERA_MIN_MOVE_SPEED: number = 2.5;
/**
 * Share of the camera distance that is used as movement speed.
 */
export const CAMERA_MOVE_SPEED_FACTOR: number = 0.35;
