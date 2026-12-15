import { CAMERA_MAX_DISTANCE } from '#/scene/camera/cameraConstants';

const REFERENCE_ASPECT_RATIO: number = 1.6;
const SCENARIO_PORTRAIT_MAX_DISTANCE: number = 120;

/**
 * Returns a scenario camera limit that keeps location presentation in view.
 */
export function getScenarioCameraMaximumDistance(aspectRatio: number): number {
    return aspectRatio < 1
        ? SCENARIO_PORTRAIT_MAX_DISTANCE
        : CAMERA_MAX_DISTANCE;
}

/**
 * Fits the configured scenario camera to narrow viewports without changing its
 * target or viewing direction.
 */
export function getScenarioCameraLookAt(
    aspectRatio: number,
    position: readonly [number, number, number],
    target: readonly [number, number, number],
): {
    readonly position: readonly [number, number, number];
    readonly target: readonly [number, number, number];
} {
    if (!Number.isFinite(aspectRatio) || aspectRatio <= 0) {
        return { position, target };
    }

    const offset: readonly [number, number, number] = [
        position[0] - target[0],
        position[1] - target[1],
        position[2] - target[2],
    ];
    const initialDistance: number = Math.hypot(...offset);
    const responsiveScale: number = REFERENCE_ASPECT_RATIO / aspectRatio;
    const maximumDistance: number =
        getScenarioCameraMaximumDistance(aspectRatio);
    const maximumScale: number =
        initialDistance > 0 ? maximumDistance / initialDistance : 1;
    const scale: number = Math.min(Math.max(1, responsiveScale), maximumScale);

    return {
        position: [
            target[0] + offset[0] * scale,
            target[1] + offset[1] * scale,
            target[2] + offset[2] * scale,
        ],
        target,
    };
}
