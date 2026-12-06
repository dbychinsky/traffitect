import { describe, expect, it } from 'vitest';
import {
    collectCurvedRoadCrossings,
    collectSegmentCrossings,
    hasCollinearRoadOverlap,
} from '#/roads/roadNetworkCrossings';
import type { RoadNode, RoadSegment } from '#/roads/network';

const NODES: readonly RoadNode[] = [
    { id: 'west', point: { x: -1, z: 0 } },
    { id: 'east', point: { x: 1, z: 0 } },
    { id: 'south', point: { x: 0, z: -1 } },
    { id: 'north', point: { x: 0, z: 1 } },
];

const HORIZONTAL_SEGMENT: RoadSegment = {
    endNodeId: 'east',
    id: 'horizontal',
    profile: 'two-lane',
    startNodeId: 'west',
};

describe('road network crossings', () => {
    it('finds a crossing and reports progress on both roads', () => {
        const crossings = collectSegmentCrossings(
            NODES,
            [HORIZONTAL_SEGMENT],
            { x: 0, z: -1 },
            { x: 0, z: 1 },
        );

        expect(crossings).toEqual([
            {
                candidateProgress: 0.5,
                point: { x: 0, z: 0 },
                segmentId: 'horizontal',
                segmentProgress: 0.5,
            },
        ]);
    });

    it('distinguishes a positive overlap from endpoint contact', () => {
        expect(
            hasCollinearRoadOverlap(
                NODES,
                [HORIZONTAL_SEGMENT],
                { x: -0.5, z: 0 },
                { x: 0.5, z: 0 },
            ),
        ).toBe(true);
        expect(
            hasCollinearRoadOverlap(
                NODES,
                [HORIZONTAL_SEGMENT],
                { x: 1, z: 0 },
                { x: 2, z: 0 },
            ),
        ).toBe(false);
    });
});

describe('curved road crossings', () => {
    it('reports straight-road progress when the curve root lies just off the line', () => {
        // Rounding in this nearly straight curve places the crossing point
        // outside the point-on-segment tolerance of the straight road.
        const nodes: readonly RoadNode[] = [
            { id: 'a', point: { x: -63.16971902883134, z: -93.4677175681422 } },
            {
                id: 'b',
                point: { x: -111.92916776609103, z: 6.477355308121702 },
            },
        ];
        const segment: RoadSegment = {
            endNodeId: 'b',
            id: 'straight',
            profile: 'two-lane',
            startNodeId: 'a',
        };

        const crossings = collectCurvedRoadCrossings(nodes, [segment], {
            controlPoint: { x: 18.83598200054885, z: -18.200516775481187 },
            endPoint: { x: 198.4014676876373, z: 133.46742612005556 },
            startPoint: { x: -160.7288552265283, z: -169.8697922611003 },
        });

        expect(crossings).toHaveLength(1);
        expect(crossings[0].candidateProgress).toBeCloseTo(0.2659, 4);
        expect(crossings[0].segmentProgress).toBeCloseTo(0.0425, 4);
    });
});
