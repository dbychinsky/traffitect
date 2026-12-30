import { describe, expect, it } from 'vitest';
import {
    getArrivalSignal,
    getDepartureSignal,
    getExitSignal,
} from '#/traffic/parking/siteSignals';
import type { ParkingMotion } from '#/traffic/parking/parkingMotion';

/** A car drives east on the lane, so its right side is south, at positive z. */
const LANE = { headingRadians: 0, position: { x: 0, z: 0 } };

describe('turn signals beside the road', () => {
    it('signals to the side of the place that a car turns to', () => {
        expect(getArrivalSignal(LANE.position, createMotion(2))).toBe('right');
        expect(getArrivalSignal(LANE.position, createMotion(-2))).toBe('left');
        // Deep on the site, nobody on the road needs the signal.
        expect(getArrivalSignal({ x: 5, z: 4 }, createMotion(2))).toBeNull();
    });

    it('signals toward the lane that a car joins from a place', () => {
        const fromRight: ParkingMotion = reverse(createMotion(2));

        expect(getDepartureSignal(LANE.position, fromRight)).toBe('right');
        expect(getExitSignal({ x: -0.5, z: -1 }, LANE)).toBe('left');
    });
});

function createMotion(side: number): ParkingMotion {
    const end = { headingRadians: 0, position: { x: 1, z: side } };

    return {
        path: { length: 3, poseDistances: [0, 3], poses: [LANE, end] },
        seconds: 3,
        startedAt: 0,
    };
}

function reverse(motion: ParkingMotion): ParkingMotion {
    return {
        ...motion,
        path: { ...motion.path, poses: [...motion.path.poses].reverse() },
    };
}
