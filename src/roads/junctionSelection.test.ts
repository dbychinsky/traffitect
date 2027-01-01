import { describe, expect, it } from 'vitest';
import type { RoadPoint } from '#/roads/model';
import type { RoadJunctionPolygon } from '#/roads/roadGeometry';
import {
    findJunctionAtPoint,
    isPointInPolygon,
} from '#/roads/junctionSelection';

const OUTER_JUNCTION: RoadJunctionPolygon = createJunction('outer', [
    { x: -3, z: -3 },
    { x: 3, z: -3 },
    { x: 3, z: 3 },
    { x: -3, z: 3 },
]);
const INNER_JUNCTION: RoadJunctionPolygon = createJunction('inner', [
    { x: -1, z: -1 },
    { x: 1, z: -1 },
    { x: 1, z: 1 },
    { x: -1, z: 1 },
]);

describe('junction selection geometry', () => {
    it('selects a point inside the rendered junction polygon', () => {
        expect(isPointInPolygon({ x: 0, z: 0 }, OUTER_JUNCTION.points)).toBe(
            true,
        );
        expect(isPointInPolygon({ x: 4, z: 0 }, OUTER_JUNCTION.points)).toBe(
            false,
        );
    });

    it('resolves overlapping junctions to the smallest area then node id', () => {
        expect(
            findJunctionAtPoint([OUTER_JUNCTION, INNER_JUNCTION], {
                x: 0,
                z: 0,
            })?.nodeId,
        ).toBe('inner');
        expect(
            findJunctionAtPoint([OUTER_JUNCTION], { x: 0, z: 0 })?.nodeId,
        ).toBe('outer');
    });
});

function createJunction(
    nodeId: string,
    points: readonly RoadPoint[],
): RoadJunctionPolygon {
    return {
        boundarySegments: [],
        isCompact: false,
        nodeId,
        pathPoints: null,
        pathProfiles: null,
        transition: null,
        points,
        profile: 'two-lane',
    };
}
