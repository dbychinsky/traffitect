import {
    CAMERA_MAX_MOVE_SPEED,
    CAMERA_MIN_MOVE_SPEED,
    CAMERA_MOVE_SPEED_FACTOR,
} from '#/scene/camera/cameraConstants';

/**
 * Names the keys that move the camera.
 */
export type CameraMovementKey =
    | 'KeyW'
    | 'KeyS'
    | 'KeyA'
    | 'KeyD'
    | 'KeyQ'
    | 'KeyE'
    | 'ArrowUp'
    | 'ArrowDown'
    | 'ArrowLeft'
    | 'ArrowRight';

/**
 * Holds the horizontal and forward movement that the pressed keys request, each
 * from -1 to 1.
 */
export interface CameraMovementInput {
    readonly horizontal: number;
    readonly forward: number;
}

/**
 * Converts the pressed keys into a movement direction.
 */
export function getCameraMovement(
    pressedKeys: ReadonlySet<CameraMovementKey>,
): CameraMovementInput {
    const horizontal: number =
        Number(pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) -
        Number(pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft'));
    const forward: number =
        Number(pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) -
        Number(pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown'));

    return { horizontal, forward };
}

/**
 * Returns the requested horizontal rotation direction from the keyboard.
 */
export function getCameraKeyboardRotation(
    pressedKeys: ReadonlySet<CameraMovementKey>,
): number {
    return Number(pressedKeys.has('KeyE')) - Number(pressedKeys.has('KeyQ'));
}

/**
 * Returns the movement speed for a camera distance, faster when the camera is
 * farther away.
 */
export function getCameraMoveSpeed(distance: number): number {
    return Math.min(
        CAMERA_MAX_MOVE_SPEED,
        Math.max(CAMERA_MIN_MOVE_SPEED, distance * CAMERA_MOVE_SPEED_FACTOR),
    );
}

/**
 * Moves a value toward a target by at most the given amount.
 */
export function approachValue(
    current: number,
    target: number,
    amount: number,
): number {
    if (current < target) {
        return Math.min(current + amount, target);
    }

    return Math.max(current - amount, target);
}
