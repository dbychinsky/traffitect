import { describe, expect, it } from 'vitest';
import {
    getFootprintPolygon,
    isPointInFootprint,
    toMapPoint,
    type MapPose,
} from '#/roadService/mapPose';

describe('offset footprints', () => {
    it.each([0, Math.PI / 2])(
        'keeps the extended area aligned with rotation %s',
        (rotationRadians) => {
            const pose: MapPose = {
                position: { x: 10, z: 20 },
                rotationRadians,
            };
            const footprint = { width: 4, depth: 8, centerZ: 2 };
            const corners = getFootprintPolygon(pose, footprint);
            expect(corners[0]).toEqual(toMapPoint(pose, -2, -2));
            expect(corners[2]).toEqual(toMapPoint(pose, 2, 6));
            expect(
                isPointInFootprint(pose, footprint, toMapPoint(pose, 0, 5)),
            ).toBe(true);
            expect(
                isPointInFootprint(pose, footprint, toMapPoint(pose, 0, -3)),
            ).toBe(false);
        },
    );
});
