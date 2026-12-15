import { describe, expect, it } from 'vitest';
import {
    CAMERA_MAX_DISTANCE,
    CAMERA_MIN_DISTANCE,
} from '#/scene/camera/cameraConstants';
import {
    getScenarioCameraLookAt,
    getScenarioCameraMaximumDistance,
} from '#/scene/camera/scenarioCameraFraming';

const INITIAL_POSITION: readonly [number, number, number] = [24, 38, 28];
const INITIAL_TARGET: readonly [number, number, number] = [0, 0, 0];

describe('scenario camera framing', () => {
    it('zooms out to fit the scenario on a narrow portrait viewport', () => {
        const lookAt = getScenarioCameraLookAt(
            412 / 915,
            INITIAL_POSITION,
            INITIAL_TARGET,
        );

        expect(distanceBetween(lookAt.position, lookAt.target)).toBeGreaterThan(
            distanceBetween(INITIAL_POSITION, INITIAL_TARGET),
        );
        expect(lookAt.target).toBe(INITIAL_TARGET);
    });

    it('keeps the configured camera distance on desktop and landscape viewports', () => {
        for (const aspectRatio of [1440 / 900, 915 / 412]) {
            const lookAt = getScenarioCameraLookAt(
                aspectRatio,
                INITIAL_POSITION,
                INITIAL_TARGET,
            );

            expect(lookAt.position).toEqual(INITIAL_POSITION);
        }
    });

    it('respects the configured camera distance limits', () => {
        const lookAt = getScenarioCameraLookAt(
            1 / Number.MAX_VALUE,
            INITIAL_POSITION,
            INITIAL_TARGET,
        );
        const distance = distanceBetween(lookAt.position, lookAt.target);

        expect(distance).toBeLessThanOrEqual(
            getScenarioCameraMaximumDistance(1 / Number.MAX_VALUE),
        );
        expect(distance).toBeGreaterThanOrEqual(CAMERA_MIN_DISTANCE);
    });

    it('extends the zoom limit for portrait scenario framing only', () => {
        expect(getScenarioCameraMaximumDistance(412 / 915)).toBeGreaterThan(
            CAMERA_MAX_DISTANCE,
        );
        expect(getScenarioCameraMaximumDistance(915 / 412)).toBe(
            CAMERA_MAX_DISTANCE,
        );
    });
});

function distanceBetween(
    position: readonly [number, number, number],
    target: readonly [number, number, number],
): number {
    return Math.hypot(
        position[0] - target[0],
        position[1] - target[1],
        position[2] - target[2],
    );
}
