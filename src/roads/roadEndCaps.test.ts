import { describe, expect, it } from 'vitest';
import {
    getRoadProfileDescriptor,
    type RoadProfileDefinition,
} from '#/roads/model';
import { isPointWithinProfilePavement } from '#/roads/roadPavement';
import { getRoadEndCap } from '#/roads/roadEndCaps';

const ASYMMETRIC_PROFILES: readonly RoadProfileDefinition[] = [
    'asymmetric-1-forward-2-backward',
    'asymmetric-2-forward-1-backward',
    'asymmetric-2-forward-3-backward',
    'asymmetric-3-forward-2-backward',
];

describe('asymmetric road end caps', () => {
    it.each(ASYMMETRIC_PROFILES)(
        'centers %s between its signed pavement edges',
        (profile) => {
            const path = [
                { x: 0, z: 0 },
                { x: 10, z: 0 },
            ];
            const descriptor = getRoadProfileDescriptor(profile);
            const cap = getRoadEndCap(path, profile, 'start');

            expect(cap).not.toBeNull();
            expect(cap?.center).toEqual({
                x: 0,
                z:
                    (descriptor.leftBoundaryOffset +
                        descriptor.rightBoundaryOffset) /
                    2,
            });
            expect(cap?.radius).toBe(descriptor.pavedWidth / 2);
        },
    );

    it('uses the correct endpoint and tangent for sampled curved paths', () => {
        const path = [
            { x: 0, z: 0 },
            { x: 2, z: 0 },
            { x: 2, z: 2 },
        ];
        const startCap = getRoadEndCap(
            path,
            'asymmetric-1-forward-2-backward',
            'start',
        );
        const endCap = getRoadEndCap(
            path,
            'asymmetric-1-forward-2-backward',
            'end',
        );

        expect(startCap?.center.x).toBeCloseTo(0);
        expect(startCap?.center.z).toBeCloseTo(-0.3125);
        expect(endCap?.center.x).toBeCloseTo(2.3125);
        expect(endCap?.center.z).toBeCloseTo(2);
    });

    it('rotates cap offset with the local endpoint tangent', () => {
        const path = [
            { x: 0, z: 0 },
            { x: 0, z: 10 },
        ];
        const cap = getRoadEndCap(
            path,
            'asymmetric-1-forward-2-backward',
            'start',
        );

        expect(cap?.center.x).toBeCloseTo(0.3125);
        expect(cap?.center.z).toBeCloseTo(0);
    });

    it.each(ASYMMETRIC_PROFILES)(
        'connects the cap circumference to both pavement edges for %s',
        (profile) => {
            const path = [
                { x: 0, z: 0 },
                { x: 10, z: 0 },
            ];
            const descriptor = getRoadProfileDescriptor(profile);
            const cap = getRoadEndCap(path, profile, 'start');

            expect(cap).not.toBeNull();
            expect(cap!.center.z - cap!.radius).toBeCloseTo(
                descriptor.leftBoundaryOffset,
            );
            expect(cap!.center.z + cap!.radius).toBeCloseTo(
                descriptor.rightBoundaryOffset,
            );
        },
    );

    it.each(ASYMMETRIC_PROFILES)(
        'includes start and end cap areas in pavement containment for %s',
        (profile) => {
            const path = [
                { x: 0, z: 0 },
                { x: 10, z: 0 },
            ];
            const descriptor = getRoadProfileDescriptor(profile);
            const centerOffset: number =
                (descriptor.leftBoundaryOffset +
                    descriptor.rightBoundaryOffset) /
                2;

            expect(
                isPointWithinProfilePavement(path, profile, {
                    x: -0.25,
                    z: centerOffset,
                }),
            ).toBe(true);
            expect(
                isPointWithinProfilePavement(path, profile, {
                    x: 10.25,
                    z: centerOffset,
                }),
            ).toBe(true);
            expect(
                isPointWithinProfilePavement(path, profile, {
                    x: -descriptor.pavedWidth / 2 - 0.1,
                    z: centerOffset,
                }),
            ).toBe(false);
        },
    );

    it.each<RoadProfileDefinition>([
        'two-lane',
        'four-lane',
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
    ])('preserves the centered cap for %s', (profile) => {
        const cap = getRoadEndCap(
            [
                { x: 0, z: 0 },
                { x: 10, z: 0 },
            ],
            profile,
            'start',
        );

        expect(cap?.center).toEqual({ x: 0, z: 0 });
        expect(cap?.radius).toBe(
            getRoadProfileDescriptor(profile).pavedWidth / 2,
        );
    });
});
