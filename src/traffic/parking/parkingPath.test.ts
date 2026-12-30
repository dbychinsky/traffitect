import { describe, expect, it } from 'vitest';
import type { ParkingPlace } from '#/scenery/parking';
import {
    createStopExitPath,
    sampleParkingPath,
} from '#/traffic/parking/parkingPath';

describe('createStopExitPath', () => {
    it('leaves a space beside an aisle without a jump', () => {
        const heading: number = Math.PI / 2;
        const stop: ParkingPlace = {
            entrance: { headingRadians: heading, position: { x: 0, z: 0 } },
            id: 'stop',
            laneOffset: 0.28,
            spaces: [
                {
                    aisle: {
                        headingRadians: heading,
                        position: { x: 0, z: 4 },
                    },
                    pose: { headingRadians: 0, position: { x: 1.1, z: 4 } },
                },
            ],
        };

        const path = createStopExitPath(
            { headingRadians: 0, position: { x: 1, z: -0.3 } },
            stop,
        );

        expect(sampleParkingPath(path, 0).position).toEqual({ x: 1.1, z: 4 });
        expect(sampleParkingPath(path, 1).position).toEqual({ x: 1, z: -0.3 });
    });
});
