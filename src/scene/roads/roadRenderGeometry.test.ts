import { describe, expect, it } from 'vitest';
import { buildRoadMarkings } from '#/roads/markings/roadMarkings';
import {
    createAsphaltTexture,
    getPreviewRoadMarkingLayout,
} from '#/scene/roads/roadRenderGeometry';

describe('getPreviewRoadMarkingLayout', () => {
    it('uses the same explicitly selected US standard as a committed road', () => {
        const points = [
            { x: 0, z: 0 },
            { x: 12, z: 0 },
        ] as const;
        const previewMarkings = getPreviewRoadMarkingLayout(
            points,
            'four-lane',
            'US',
        );
        const committedMarkings = buildRoadMarkings(
            {
                junctions: [],
                sections: [
                    {
                        endPoint: points[1],
                        endJunctionId: null,
                        hasEndCap: true,
                        hasEndCurvedJunction: false,
                        hasEndJunction: false,
                        hasStartCap: true,
                        hasStartCurvedJunction: false,
                        hasStartJunction: false,
                        id: 'preview',
                        pathPoints: points,
                        profile: 'four-lane',
                        startJunctionId: null,
                        startPoint: points[0],
                    },
                ],
            },
            { standardId: 'US' },
        );

        expect(previewMarkings.standard).toBe(committedMarkings.standard);
        expect(previewMarkings.markings).toEqual(committedMarkings.markings);
    });

    it('creates subtle grayscale asphalt grain without dark outliers', () => {
        const texture = createAsphaltTexture();
        const pixels = texture.image.data;

        expect(pixels).not.toBeNull();
        if (pixels === null) {
            throw new Error('Asphalt texture has no pixel data.');
        }

        const colorValues: readonly number[] = Array.from(pixels).filter(
            (_, index: number) => index % 4 !== 3,
        );

        expect(Math.min(...colorValues)).toBeGreaterThanOrEqual(220);
        expect(Math.max(...colorValues)).toBeLessThanOrEqual(249);
        expect(new Set(colorValues).size).toBeGreaterThan(8);
    });
});
