import { describe, expect, it } from 'vitest';
import {
    canAppendRoadPoint,
    FOUR_LANE_ROAD_WIDTH,
    getRoadWidth,
    getRoadProfileWithDirection,
    isOneWayRoadProfile,
    ONE_WAY_ONE_LANE_ROAD_WIDTH,
    resolveRoadPreview,
    TWO_LANE_ROAD_WIDTH,
    type RoadPoint,
    type RoadPreview,
} from '#/roads/model';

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
