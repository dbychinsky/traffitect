import { describe, expect, it } from 'vitest';
import {
    createRoadNodeConnectionPath,
    createRoundedRoadPath,
    ROAD_WIDTH,
} from './roadGeometry';
import type { RoadPoint } from './model';

describe('createRoundedRoadPath', () => {
    it('replaces a 90-degree corner with a rounded path', () => {
        const path = createRoundedRoadPath([
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 10, z: 10 },
        ]);

        expect(path).toHaveLength(11);
        expect(path[0]).toEqual({ x: 0, z: 0 });
        expect(path.at(-1)).toEqual({ x: 10, z: 10 });
        expect(path[1]).toEqual({ x: 8, z: 0 });
        expect(path.at(-2)!.x).toBeCloseTo(10);
        expect(path.at(-2)!.z).toBeCloseTo(2);
    });
});

describe('createRoadNodeConnectionPath', () => {
    it('fills the local pavement gap at a 90-degree node', () => {
        const path = createRoadNodeConnectionPath(
            { x: 0, z: 0 },
            { x: -10, z: 0 },
            { x: 0, z: 10 },
        );

        expect(path).toEqual([
            { x: 0, z: 0 },
            { x: 0, z: -ROAD_WIDTH / 2 },
            { x: ROAD_WIDTH / 2, z: -ROAD_WIDTH / 2 },
            { x: ROAD_WIDTH / 2, z: 0 },
        ]);
    });

    it('fills the local pavement gap at a 140-degree node', () => {
        const angle: number = (140 * Math.PI) / 180;
        const path = createRoadNodeConnectionPath(
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: Math.cos(angle) * 10, z: Math.sin(angle) * 10 },
        );

        expect(path).not.toBeNull();
        expect(path).toHaveLength(4);
        expect(path?.[0]).toEqual({ x: 0, z: 0 });
        expect(path?.every((point) => Number.isFinite(point.x))).toBe(true);
        expect(path?.every((point) => Number.isFinite(point.z))).toBe(true);
    });

    it('does not add a connector to a straight continuation', () => {
        expect(
            createRoadNodeConnectionPath(
                { x: 0, z: 0 },
                { x: -10, z: 0 },
                { x: 10, z: 0 },
            ),
        ).toBeNull();
    });

    it('connects each node of three consecutive angled segments locally', () => {
        const points: readonly RoadPoint[] = [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 10, z: 10 },
            { x: 0, z: 10 },
        ];

        const firstConnection = createRoadNodeConnectionPath(
            points[1],
            points[0],
            points[2],
        );
        const secondConnection = createRoadNodeConnectionPath(
            points[2],
            points[1],
            points[3],
        );

        expect(firstConnection).not.toBeNull();
        expect(secondConnection).not.toBeNull();
        expect(points).toEqual([
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 10, z: 10 },
            { x: 0, z: 10 },
        ]);
    });
});
