import { describe, expect, it } from 'vitest';
import {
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
