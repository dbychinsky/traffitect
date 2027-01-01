import { describe, expect, it } from 'vitest';
import {
    canAppendRoadPoint,
    FOUR_LANE_ROAD_WIDTH,
    getRoadWidth,
    getRoadProfileWithDirection,
    getRoadProfileDescriptor,
    isOneWayRoadProfile,
    ONE_WAY_ONE_LANE_ROAD_WIDTH,
    reverseAsymmetricRoadProfile,
    resolveRoadPreview,
    TWO_LANE_ROAD_WIDTH,
    type RoadPoint,
    type AsymmetricRoadProfile,
    type RoadProfileDefinition,
    type RoadProfile,
    type RoadPreview,
} from '#/roads/model';

describe('road profile descriptors', () => {
    it.each<[RoadProfileDefinition, number[], number[], number, number]>([
        ['two-lane', [0.3125], [-0.3125], -0.625, 0.625],
        ['four-lane', [0.9375, 0.3125], [-0.9375, -0.3125], -1.25, 1.25],
        ['one-way-one-lane', [0], [], -0.3125, 0.3125],
        ['one-way-two-lane', [0.3125, -0.3125], [], -0.625, 0.625],
        [
            'one-way-four-lane',
            [0.9375, 0.3125, -0.3125, -0.9375],
            [],
            -1.25,
            1.25,
        ],
        [
            'asymmetric-1-forward-2-backward',
            [0.625],
            [-0.625, 0],
            -0.9375,
            0.9375,
        ],
        [
            'asymmetric-2-forward-1-backward',
            [0.625, 0],
            [-0.625],
            -0.9375,
            0.9375,
        ],
        [
            'asymmetric-2-forward-3-backward',
            [1.25, 0.625],
            [-1.25, -0.625, 0],
            -1.5625,
            1.5625,
        ],
        [
            'asymmetric-3-forward-2-backward',
            [1.25, 0.625, 0],
            [-1.25, -0.625],
            -1.5625,
            1.5625,
        ],
    ])(
        'describes the lane centers and signed boundaries of %s',
        (profile, forward, backward, left, right) => {
            const descriptor = getRoadProfileDescriptor(profile);
            expect(descriptor.forwardLaneCenterOffsets).toEqual(forward);
            expect(descriptor.backwardLaneCenterOffsets).toEqual(backward);
            expect(descriptor.forwardLaneCount).toBe(forward.length);
            expect(descriptor.backwardLaneCount).toBe(backward.length);
            expect(descriptor.totalLaneCount).toBe(
                forward.length + backward.length,
            );
            expect(descriptor.laneWidth).toBe(0.625);
            expect(descriptor.forwardPavedWidth).toBe(forward.length * 0.625);
            expect(descriptor.backwardPavedWidth).toBe(backward.length * 0.625);
            expect(descriptor.pavedWidth).toBe(right - left);
            expect(descriptor.leftBoundaryOffset).toBe(left);
            expect(descriptor.rightBoundaryOffset).toBe(right);
            expect(descriptor.leftPavementOffset).toBe(-left);
            expect(descriptor.rightPavementOffset).toBe(right);
            expect(descriptor.directionMode).toBe(
                backward.length === 0 ? 'one-way' : 'bidirectional',
            );
            expect(descriptor.asymmetricOrientation).toBe(
                backward.length === 0 || forward.length === backward.length
                    ? null
                    : forward.length > backward.length
                      ? 'forward-extra'
                      : 'backward-extra',
            );
        },
    );

    it.each<[RoadProfile, RoadProfile]>([
        ['asymmetric-2-forward-3-backward', 'asymmetric-3-forward-2-backward'],
        ['asymmetric-1-forward-2-backward', 'asymmetric-2-forward-1-backward'],
        ['four-lane', 'one-way-four-lane'],
        ['two-lane', 'one-way-two-lane'],
    ])('puts %s and %s of the same width on the same pavement', (...pair) => {
        const [first, second] = pair.map(getRoadProfileDescriptor);

        expect(second.pavedWidth).toBe(first.pavedWidth);
        expect(second.leftBoundaryOffset).toBe(first.leftBoundaryOffset);
        expect(second.rightBoundaryOffset).toBe(first.rightBoundaryOffset);
    });

    it.each<[AsymmetricRoadProfile, AsymmetricRoadProfile]>([
        ['asymmetric-1-forward-2-backward', 'asymmetric-2-forward-1-backward'],
        ['asymmetric-2-forward-1-backward', 'asymmetric-1-forward-2-backward'],
        ['asymmetric-2-forward-3-backward', 'asymmetric-3-forward-2-backward'],
        ['asymmetric-3-forward-2-backward', 'asymmetric-2-forward-3-backward'],
    ])('reverses %s deterministically', (profile, reversed) => {
        expect(reverseAsymmetricRoadProfile(profile)).toBe(reversed);
        expect(reverseAsymmetricRoadProfile(reversed)).toBe(profile);
    });

    it.each<[RoadProfile, number, number]>([
        ['two-lane', 1, 1],
        ['four-lane', 2, 2],
        ['one-way-one-lane', 1, 0],
        ['one-way-two-lane', 2, 0],
        ['one-way-four-lane', 4, 0],
    ])(
        'describes %s without shifting its reference path',
        (profile, forward, backward) => {
            const descriptor = getRoadProfileDescriptor(profile);
            expect(descriptor.forwardLaneCount).toBe(forward);
            expect(descriptor.backwardLaneCount).toBe(backward);
            expect(descriptor.totalLaneCount).toBe(forward + backward);
            expect(descriptor.laneWidth).toBe(TWO_LANE_ROAD_WIDTH / 2);
            expect(descriptor.pavedWidth).toBe(
                (forward + backward) * descriptor.laneWidth,
            );
            expect(descriptor.forwardPavedWidth).toBe(
                forward * descriptor.laneWidth,
            );
            expect(descriptor.backwardPavedWidth).toBe(
                backward * descriptor.laneWidth,
            );
            expect(descriptor.leftPavementOffset).toBe(
                descriptor.pavedWidth / 2,
            );
            expect(descriptor.rightPavementOffset).toBe(
                descriptor.pavedWidth / 2,
            );
            expect(descriptor.directionMode).toBe(
                backward === 0 ? 'one-way' : 'bidirectional',
            );
        },
    );
});

describe('one-way road profiles', () => {
    it('keeps the width of the corresponding two-way road', () => {
        expect(getRoadWidth('one-way-four-lane')).toBe(FOUR_LANE_ROAD_WIDTH);
        expect(getRoadWidth('one-way-two-lane')).toBe(TWO_LANE_ROAD_WIDTH);
    });

    it('makes a one-lane one-way road half as wide as a two-lane road', () => {
        expect(getRoadWidth('one-way-one-lane')).toBe(
            ONE_WAY_ONE_LANE_ROAD_WIDTH,
        );
        expect(ONE_WAY_ONE_LANE_ROAD_WIDTH).toBe(TWO_LANE_ROAD_WIDTH / 2);
    });

    it('identifies only one-way profiles as directional', () => {
        expect(isOneWayRoadProfile('one-way-two-lane')).toBe(true);
        expect(isOneWayRoadProfile('one-way-one-lane')).toBe(true);
        expect(isOneWayRoadProfile('one-way-four-lane')).toBe(true);
        expect(isOneWayRoadProfile('two-lane')).toBe(false);
        expect(isOneWayRoadProfile('four-lane')).toBe(false);
    });

    it('toggles direction without changing the road width', () => {
        expect(getRoadProfileWithDirection('two-lane', true)).toBe(
            'one-way-two-lane',
        );
        expect(getRoadProfileWithDirection('one-way-two-lane', false)).toBe(
            'two-lane',
        );
        expect(getRoadProfileWithDirection('four-lane', true)).toBe(
            'one-way-four-lane',
        );
        expect(getRoadProfileWithDirection('one-way-four-lane', false)).toBe(
            'four-lane',
        );
    });
});

describe('resolveRoadPreview', () => {
    const firstPoint: RoadPoint = { x: 0, z: 0 };
    const secondPoint: RoadPoint = { x: 10, z: 0 };

    it('snaps a near-perpendicular segment to 90 degrees', () => {
        const preview: RoadPreview = resolveRoadPreview(
            [firstPoint, secondPoint],
            { x: 10.5, z: 5 },
            true,
        );

        expect(preview.isAngleSnapped).toBe(true);
        expect(preview.point.x).toBeCloseTo(secondPoint.x);
        expect(preview.point.z).toBeGreaterThan(secondPoint.z);
    });

    it('keeps a direction outside the snap threshold unchanged', () => {
        const pointerPoint: RoadPoint = { x: 13, z: 5 };
        const preview: RoadPreview = resolveRoadPreview(
            [firstPoint, secondPoint],
            pointerPoint,
            true,
        );

        expect(preview).toEqual({ point: pointerPoint, isAngleSnapped: false });
    });

    it('does not snap the first segment', () => {
        const pointerPoint: RoadPoint = { x: 3, z: 5 };
        const preview: RoadPreview = resolveRoadPreview(
            [firstPoint],
            pointerPoint,
            true,
        );

        expect(preview).toEqual({ point: pointerPoint, isAngleSnapped: false });
    });

    it('snaps a new segment parallel to a nearby reference direction', () => {
        const preview: RoadPreview = resolveRoadPreview(
            [firstPoint],
            { x: 10, z: 1 },
            true,
            [0],
        );

        expect(preview.isAngleSnapped).toBe(true);
        expect(preview.point.z).toBeCloseTo(0);
        expect(preview.point.x).toBeCloseTo(10.0499, 3);
    });

    it('does not use a reference direction outside the snap threshold', () => {
        const pointerPoint: RoadPoint = { x: 10, z: 3 };
        const preview: RoadPreview = resolveRoadPreview(
            [firstPoint],
            pointerPoint,
            true,
            [0],
        );

        expect(preview).toEqual({ point: pointerPoint, isAngleSnapped: false });
    });
});

describe('resolveRoadPreview with a locked magnet angle', () => {
    const startPoint: RoadPoint = { x: 0, z: 0 };

    it('extends along the locked angle toward a pointer on the same side', () => {
        const preview: RoadPreview = resolveRoadPreview(
            [startPoint],
            { x: 10, z: 2 },
            true,
            [],
            0,
        );

        expect(preview.point.x).toBeGreaterThan(0);
        expect(preview.point.z).toBeCloseTo(0);
    });

    it('extends in the opposite direction when the pointer is behind the start', () => {
        const preview: RoadPreview = resolveRoadPreview(
            [startPoint],
            { x: -10, z: 2 },
            true,
            [],
            0,
        );

        expect(preview.point.x).toBeCloseTo(-Math.hypot(10, 2));
        expect(preview.point.z).toBeCloseTo(0);
        expect(preview.snappedAngle).toBeCloseTo(Math.PI);
    });
});

describe('canAppendRoadPoint', () => {
    it('rejects segments shorter than the minimum road length', () => {
        expect(canAppendRoadPoint({ x: 0, z: 0 }, { x: 0.1, z: 0 })).toBe(
            false,
        );
    });
});
