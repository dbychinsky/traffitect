import { describe, expect, it } from 'vitest';
import { createCurvedRoadPath } from '#/roads/roadCurveGeometry';
import type { AsymmetricRoadProfile, RoadPoint } from '#/roads/model';
import { isPointWithinProfilePavement } from '#/roads/roadPavement';
import { validateProfileRoadStrip } from '#/roads/roadStripValidation';
import { createProfileRoadStripGeometry } from '#/scene/roads/roadRenderGeometry';

const PROFILES: readonly AsymmetricRoadProfile[] = [
    'asymmetric-1-forward-2-backward',
    'asymmetric-2-forward-1-backward',
    'asymmetric-2-forward-3-backward',
    'asymmetric-3-forward-2-backward',
];

describe('asymmetric road strip validation', () => {
    it.each(PROFILES)(
        'accepts left and right curves for %s and matches the rendered triangles',
        (profile) => {
            for (const sign of [-1, 1]) {
                const path = createCurvedRoadPath([
                    { x: 0, z: 0 },
                    { x: 10, z: 0 },
                    { x: 20, z: sign * 5 },
                ]);
                expect(validateProfileRoadStrip(path, profile)).toEqual({
                    valid: true,
                });
                const geometry = createProfileRoadStripGeometry(
                    path,
                    profile,
                    0,
                );
                const positions = geometry.getAttribute('position');
                const indices = geometry.getIndex();
                expect(indices).not.toBeNull();
                if (indices === null)
                    throw new Error('Expected strip triangles');
                for (let index = 0; index < indices.count; index += 3) {
                    const vertices = [
                        indices.getX(index),
                        indices.getX(index + 1),
                        indices.getX(index + 2),
                    ];
                    const point: RoadPoint = {
                        x:
                            vertices.reduce(
                                (sum, vertex) => sum + positions.getX(vertex),
                                0,
                            ) / 3,
                        z:
                            vertices.reduce(
                                (sum, vertex) => sum + positions.getZ(vertex),
                                0,
                            ) / 3,
                    };
                    expect(
                        isPointWithinProfilePavement(path, profile, point),
                    ).toBe(true);
                }
                expect(
                    isPointWithinProfilePavement(path, profile, {
                        x: 5,
                        z: sign * 10,
                    }),
                ).toBe(false);
                geometry.dispose();
            }
        },
    );

    it('reports invalid coordinates and degenerate paths', () => {
        expect(
            validateProfileRoadStrip(
                [
                    { x: Number.NaN, z: 0 },
                    { x: 1, z: 0 },
                ],
                PROFILES[0],
            ),
        ).toEqual({ valid: false, reason: 'invalid-coordinate' });
        expect(
            validateProfileRoadStrip(
                [
                    { x: 0, z: 0 },
                    { x: 0, z: 0 },
                ],
                PROFILES[0],
            ),
        ).toEqual({ valid: false, reason: 'degenerate-path' });
    });

    it.each(PROFILES)('rejects a tight collapsed curve for %s', (profile) => {
        for (const sign of [-1, 1]) {
            const path = createCurvedRoadPath([
                { x: 0, z: 0 },
                { x: 0.1, z: 0 },
                { x: 0.1, z: sign * 0.1 },
            ]);
            const result = validateProfileRoadStrip(path, profile);
            expect(result.valid).toBe(false);
            expect(() =>
                createProfileRoadStripGeometry(path, profile, 0),
            ).toThrow('Invalid road strip:');
            expect(
                isPointWithinProfilePavement(path, profile, { x: 0, z: 0 }),
            ).toBe(false);
        }
    });

    it('rejects intersecting boundaries', () => {
        const path = [
            { x: 0, z: 0 },
            { x: 10, z: 10 },
            { x: 0, z: 10 },
            { x: 10, z: 0 },
        ];
        expect(validateProfileRoadStrip(path, PROFILES[0])).toEqual({
            valid: false,
            reason: 'self-intersecting-boundary',
        });
    });

    it('reports an inverted strip triangle at a tight turn', () => {
        const path = [
            { x: 0, z: 0 },
            { x: 1, z: 0 },
            { x: 1, z: 1 },
        ];
        expect(validateProfileRoadStrip(path, PROFILES[3])).toEqual({
            valid: false,
            reason: 'inverted-or-degenerate-triangle',
        });
    });
});
