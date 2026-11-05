import { describe, expect, it } from 'vitest';
import {
    canAppendRoadPoint,
    findNearestRoadEndpoint,
    resolveRoadPreview,
    type Road,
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
});

describe('canAppendRoadPoint', () => {
    it('rejects segments shorter than the minimum road length', () => {
        expect(canAppendRoadPoint({ x: 0, z: 0 }, { x: 0.1, z: 0 })).toBe(
            false,
        );
    });
});

describe('findNearestRoadEndpoint', () => {
    const firstEndpoint: RoadPoint = { x: 0, z: 0 };
    const lastEndpoint: RoadPoint = { x: 10, z: 0 };
    const roads: readonly Road[] = [
        { id: 'road-1', points: [firstEndpoint, lastEndpoint] },
    ];

    it('returns the exact stored endpoint coordinate', () => {
        expect(findNearestRoadEndpoint(roads, { x: 10.2, z: 0 })).toBe(
            lastEndpoint,
        );
    });

    it('does not snap points outside the endpoint threshold', () => {
        expect(findNearestRoadEndpoint(roads, { x: 10.7, z: 0 })).toBeNull();
    });
});
