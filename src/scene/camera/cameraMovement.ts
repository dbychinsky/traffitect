export type CameraMovementKey =
    | 'KeyW'
    | 'KeyS'
    | 'KeyA'
    | 'KeyD'
    | 'ArrowUp'
    | 'ArrowDown'
    | 'ArrowLeft'
    | 'ArrowRight';

export interface CameraMovementInput {
    readonly horizontal: number;
    readonly forward: number;
}

const MAX_CAMERA_MOVE_SPEED: number = 12;
const MIN_CAMERA_MOVE_SPEED: number = 2.5;
const CAMERA_MOVE_SPEED_FACTOR: number = 0.35;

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

export function getCameraMoveSpeed(distance: number): number {
    return Math.min(
        MAX_CAMERA_MOVE_SPEED,
        Math.max(MIN_CAMERA_MOVE_SPEED, distance * CAMERA_MOVE_SPEED_FACTOR),
    );
}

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
