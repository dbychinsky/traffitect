import { describe, expect, it } from 'vitest';
import { createRoadCorridorSamples } from './roadCorridorGeometry';

describe('road corridor geometry', () => {
    it('uses exact cubic endpoint tangents for both width offsets', () => {
        const result = createRoadCorridorSamples(
            {
                kind: 'cubic-bezier',
                curve: {
                    start: { x: 0, z: 0 },
                    startControl: { x: 4, z: 0 },
                    endControl: { x: 4, z: 0 },
                    end: { x: 4, z: 4 },
                },
            },
            2,
        );

        expect(result.status).toBe('valid');
        if (result.status !== 'valid') {
            return;
        }

        expect(result.samples[0]).toMatchObject({
            parameter: 0,
            tangent: { x: 1, z: 0 },
            left: { x: 0, z: 1 },
            right: { x: 0, z: -1 },
        });
        expect(result.samples.at(-1)).toMatchObject({
            parameter: 1,
            tangent: { x: 0, z: 1 },
            left: { x: 3, z: 4 },
            right: { x: 5, z: 4 },
        });
    });

    it('uses exact straight endpoint tangents with the same offset policy', () => {
        const result = createRoadCorridorSamples(
            { kind: 'straight', start: { x: 0, z: 0 }, end: { x: 4, z: 0 } },
            2,
        );

        expect(result).toEqual({
            status: 'valid',
            samples: [
                {
                    position: { x: 0, z: 0 },
                    parameter: 0,
                    tangent: { x: 1, z: 0 },
                    left: { x: 0, z: 1 },
                    right: { x: 0, z: -1 },
                },
                {
                    position: { x: 4, z: 0 },
                    parameter: 1,
                    tangent: { x: 1, z: 0 },
                    left: { x: 4, z: 1 },
                    right: { x: 4, z: -1 },
                },
            ],
        });
    });
});
