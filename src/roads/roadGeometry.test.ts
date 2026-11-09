import { describe, expect, it } from 'vitest';
import {
    calculateRoadPathLength,
    createRoadRenderLayout,
    createRoundedRoadPath,
    ROAD_WIDTH,
} from './roadGeometry';
import {
    createRoadNetwork,
    insertRoadSegment,
    type InsertRoadSegmentResult,
} from './network';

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

describe('calculateRoadPathLength', () => {
    it('sums path sections in scene metres', () => {
        expect(
            calculateRoadPathLength([
                { x: 0, z: 0 },
                { x: 3, z: 4 },
                { x: 3, z: 8 },
            ]),
        ).toBeCloseTo(9);
    });
});

describe('createRoadRenderLayout', () => {
    it('creates a smooth path without a triangular edge for a road corner', () => {
        const firstRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 0, z: 0 },
            ),
        );
        const cornerNodeId: string = firstRoad.network.nodes[1].id;
        const cornerRoad = expectInsertionSuccess(
            insertRoadSegment(
                firstRoad.network,
                cornerNodeId,
                { x: 0, z: 0 },
                null,
                { x: 0, z: 5 },
            ),
        );
        const layout = createRoadRenderLayout(cornerRoad.network);

        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].points).toEqual([]);
        expect(layout.junctions[0].pathPoints).toHaveLength(11);
        expect(layout.junctions[0].pathPoints?.[0].x).toBeCloseTo(-2.03);
        expect(layout.junctions[0].pathPoints?.[0].z).toBeCloseTo(0);
        expect(layout.junctions[0].pathPoints?.at(-1)?.x).toBeCloseTo(0);
        expect(layout.junctions[0].pathPoints?.at(-1)?.z).toBeCloseTo(2.03);
    });

    it('creates one shared polygon and trimmed sections for an X intersection', () => {
        const horizontalRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 5, z: 0 },
            ),
        );
        const intersection = expectInsertionSuccess(
            insertRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
            ),
        );
        const layout = createRoadRenderLayout(intersection.network);

        expect(layout.sections).toHaveLength(4);
        expect(layout.junctions).toHaveLength(1);
        expect(layout.junctions[0].points).toHaveLength(4);
        expect(layout.junctions[0].pathPoints).toBeNull();
        expect(layout.junctions[0].points).toEqual(
            expect.arrayContaining([
                { x: ROAD_WIDTH / 2, z: ROAD_WIDTH / 2 },
                { x: -ROAD_WIDTH / 2, z: -ROAD_WIDTH / 2 },
            ]),
        );
        expect(
            layout.sections.every(
                (section) => section.hasStartCap !== section.hasEndCap,
            ),
        ).toBe(true);
    });
});

function expectInsertionSuccess(
    result: InsertRoadSegmentResult,
): Extract<InsertRoadSegmentResult, { readonly success: true }> {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(`Expected successful insertion, got ${result.error}`);
    }

    return result;
}
