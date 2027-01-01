import { describe, expect, it } from 'vitest';
import {
    doesCircleIntersectRenderedPavement,
    isPointWithinProfilePavement,
} from '#/roads/roadPavement';
import type { RoadProfileDefinition } from '#/roads/model';

describe('profile pavement containment', () => {
    it('detects a circular footprint intersecting pavement even when its center is outside', () => {
        const layout = {
            sections: [
                {
                    profile: 'two-lane' as const,
                    pathPoints: [
                        { x: 0, z: 0 },
                        { x: 10, z: 0 },
                    ],
                    hasStartCap: false,
                    hasEndCap: false,
                },
            ],
            junctions: [],
        };
        expect(
            doesCircleIntersectRenderedPavement(layout, { x: 5, z: 0.7 }, 0.1),
        ).toBe(true);
        expect(
            doesCircleIntersectRenderedPavement(layout, { x: 5, z: 0.8 }, 0.1),
        ).toBe(false);
    });

    it.each<[RoadProfileDefinition, number, number]>([
        ['asymmetric-1-forward-2-backward', -0.9375, 0.9375],
        ['asymmetric-2-forward-1-backward', -0.9375, 0.9375],
        ['asymmetric-2-forward-3-backward', -1.5625, 1.5625],
        ['asymmetric-3-forward-2-backward', -1.5625, 1.5625],
        ['two-lane', -0.625, 0.625],
        ['four-lane', -1.25, 1.25],
        ['one-way-one-lane', -0.3125, 0.3125],
        ['one-way-two-lane', -0.625, 0.625],
        ['one-way-four-lane', -1.25, 1.25],
    ])('uses the rendered strip boundaries for %s', (profile, left, right) => {
        const path = [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
        ];
        expect(
            isPointWithinProfilePavement(path, profile, {
                x: 5,
                z: left + 0.01,
            }),
        ).toBe(true);
        expect(
            isPointWithinProfilePavement(path, profile, {
                x: 5,
                z: right - 0.01,
            }),
        ).toBe(true);
        expect(
            isPointWithinProfilePavement(path, profile, {
                x: 5,
                z: left - 0.01,
            }),
        ).toBe(false);
        expect(
            isPointWithinProfilePavement(path, profile, {
                x: 5,
                z: right + 0.01,
            }),
        ).toBe(false);
    });
});
