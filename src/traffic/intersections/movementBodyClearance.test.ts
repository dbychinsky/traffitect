import { describe, expect, it } from 'vitest';
import {
    createMovementBody,
    findMovementBodyOverlap,
    type MovementBody,
    type MovementBodyOverlap,
} from '#/traffic/intersections/movementBodyClearance';

describe('findMovementBodyOverlap', () => {
    it('ignores parallel paths that are a lane width apart', () => {
        const first: MovementBody = createMovementBody([
            { x: 0, z: 0 },
            { x: 5, z: 0 },
        ]);
        const second: MovementBody = createMovementBody([
            { x: 0, z: 0.625 },
            { x: 5, z: 0.625 },
        ]);

        expect(findMovementBodyOverlap(first, second)).toBeNull();
    });

    it('ignores paths that are far apart', () => {
        const first: MovementBody = createMovementBody([
            { x: 0, z: 0 },
            { x: 1, z: 0 },
        ]);
        const second: MovementBody = createMovementBody([
            { x: 0, z: 10 },
            { x: 1, z: 10 },
        ]);

        expect(findMovementBodyOverlap(first, second)).toBeNull();
    });

    it('detects centerlines that stay apart while the bodies still touch', () => {
        const first: MovementBody = createMovementBody([
            { x: 0, z: 0 },
            { x: 5, z: 0 },
        ]);
        const second: MovementBody = createMovementBody([
            { x: 0, z: 0.3 },
            { x: 5, z: 0.3 },
        ]);

        expect(findMovementBodyOverlap(first, second)).not.toBeNull();
    });

    it('reports the path distances where the bodies overlap', () => {
        const first: MovementBody = createMovementBody([
            { x: 0, z: 0 },
            { x: 10, z: 0 },
        ]);
        const second: MovementBody = createMovementBody([
            { x: 5, z: -5 },
            { x: 5, z: 5 },
        ]);
        const overlap: MovementBodyOverlap | null = findMovementBodyOverlap(
            first,
            second,
        );

        expect(overlap).not.toBeNull();
        expect(overlap?.firstStart).toBeGreaterThan(4);
        expect(overlap?.firstEnd).toBeLessThan(6);
        expect(overlap?.secondStart).toBeGreaterThan(4);
        expect(overlap?.secondEnd).toBeLessThan(6);
    });

    it('is symmetric', () => {
        const first: MovementBody = createMovementBody([
            { x: 0, z: 0 },
            { x: 4, z: 1 },
        ]);
        const second: MovementBody = createMovementBody([
            { x: 1, z: 2 },
            { x: 3, z: -1 },
        ]);
        const forward: MovementBodyOverlap | null = findMovementBodyOverlap(
            first,
            second,
        );
        const backward: MovementBodyOverlap | null = findMovementBodyOverlap(
            second,
            first,
        );

        expect(forward).not.toBeNull();
        expect(backward?.firstStart).toBe(forward?.secondStart);
        expect(backward?.firstEnd).toBe(forward?.secondEnd);
    });
});
