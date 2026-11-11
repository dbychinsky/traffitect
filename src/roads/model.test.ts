import { describe, expect, it } from 'vitest';
import {
    canAppendRoadPoint,
    resolveRoadPreview,
    type RoadPoint,
} from './model';

describe('resolveRoadPreview', () => {
    const firstPoint: RoadPoint = { x: 0, z: 0 };
    const secondPoint: RoadPoint = { x: 10, z: 0 };

    it('snaps a near-perpendicular segment to 90 degrees', () => {
        const preview = resolveRoadPreview(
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
        const preview = resolveRoadPreview(
            [firstPoint, secondPoint],
            pointerPoint,
            true,
        );

        expect(preview).toEqual({ point: pointerPoint, isAngleSnapped: false });
    });

    it('does not snap the first segment', () => {
        const pointerPoint: RoadPoint = { x: 3, z: 5 };
        const preview = resolveRoadPreview([firstPoint], pointerPoint, true);

        expect(preview).toEqual({ point: pointerPoint, isAngleSnapped: false });
    });

    it('snaps a new segment parallel to a nearby reference direction', () => {
        const preview = resolveRoadPreview(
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
        const preview = resolveRoadPreview(
            [firstPoint],
            pointerPoint,
            true,
            [0],
        );

        expect(preview).toEqual({ point: pointerPoint, isAngleSnapped: false });
    });
});

describe('canAppendRoadPoint', () => {
    it('rejects segments shorter than the minimum road length', () => {
        expect(canAppendRoadPoint({ x: 0, z: 0 }, { x: 0.1, z: 0 })).toBe(
            false,
        );
    });
});
