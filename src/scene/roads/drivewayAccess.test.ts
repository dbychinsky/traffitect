import { describe, expect, it } from 'vitest';
import { getDrivewayAccesses } from '#/scene/roads/drivewayAccess';
import type { SceneryObject } from '#/scenery/scenery';

describe('driveway accesses', () => {
    it('uses the paved width and rotates the footprint with the object', () => {
        const apron: SceneryObject = {
            id: 'apron',
            kind: 'station-apron',
            position: { x: 4, z: 8 },
            rotationRadians: Math.PI / 2,
            variant: 2,
        };
        const [access] = getDrivewayAccesses([apron]);
        expect(access.width).toBe(1.25);
        expect(access.corners[0].x).toBeCloseTo(3.1);
        expect(access.corners[0].z).toBeCloseTo(8.625);
    });

    it('does not treat a pedestrian footpath as a driveway', () => {
        expect(
            getDrivewayAccesses([
                {
                    id: 'path',
                    kind: 'footpath',
                    position: { x: 0, z: 0 },
                    rotationRadians: 0,
                    variant: 0,
                },
            ]),
        ).toEqual([]);
    });
});
