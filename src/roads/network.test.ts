import { describe, expect, it } from 'vitest';
import {
    addRoadSegment,
    createRoadNetwork,
    findNearestRoadConnection,
    findNearestRoadNode,
    getConnectedNodeIds,
    insertRoadSegment,
    resolveRoadSegmentPoints,
    type AddRoadSegmentResult,
    type InsertRoadSegmentResult,
} from './network';
import type { RoadPoint } from './model';

const FIRST_POINT: RoadPoint = { x: 0, z: 0 };
const SECOND_POINT: RoadPoint = { x: 10, z: 0 };

describe('road network', () => {
    it('creates two nodes and one segment for an isolated road', () => {
        const result = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );

        expect(result.network.nodes).toHaveLength(2);
        expect(result.network.segments).toEqual([
            {
                id: 'segment-1',
                startNodeId: 'node-1',
                endNodeId: 'node-2',
                profile: 'two-lane',
            },
        ]);
    });

    it('reuses an existing endpoint node when continuing a road', () => {
        const firstRoad = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const continuedRoad = expectSuccess(
            addRoadSegment(
                firstRoad.network,
                firstRoad.segment.endNodeId,
                SECOND_POINT,
                null,
                { x: 20, z: 0 },
            ),
        );

        expect(continuedRoad.network.nodes).toHaveLength(3);
        expect(continuedRoad.segment.startNodeId).toBe(
            firstRoad.segment.endNodeId,
        );
    });

    it('reuses both existing endpoint nodes when connecting roads', () => {
        const firstRoad = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const secondRoad = expectSuccess(
            addRoadSegment(firstRoad.network, null, { x: 20, z: 0 }, null, {
                x: 30,
                z: 0,
            }),
        );
        const connectingRoad = expectSuccess(
            addRoadSegment(
                secondRoad.network,
                firstRoad.segment.endNodeId,
                SECOND_POINT,
                secondRoad.segment.startNodeId,
                { x: 20, z: 0 },
            ),
        );

        expect(connectingRoad.network.nodes).toHaveLength(4);
        expect(connectingRoad.segment.startNodeId).toBe(
            firstRoad.segment.endNodeId,
        );
        expect(connectingRoad.segment.endNodeId).toBe(
            secondRoad.segment.startNodeId,
        );
    });

    it('forms one connected component for three connected roads', () => {
        const firstRoad = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const secondRoad = expectSuccess(
            addRoadSegment(
                firstRoad.network,
                firstRoad.segment.endNodeId,
                SECOND_POINT,
                null,
                { x: 20, z: 0 },
            ),
        );
        const thirdRoad = expectSuccess(
            addRoadSegment(
                secondRoad.network,
                secondRoad.segment.endNodeId,
                { x: 20, z: 0 },
                null,
                { x: 30, z: 0 },
            ),
        );

        expect(
            getConnectedNodeIds(
                thirdRoad.network,
                firstRoad.segment.startNodeId,
            ),
        ).toHaveLength(4);
    });

    it('keeps unrelated roads in separate components', () => {
        const firstRoad = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const secondRoad = expectSuccess(
            addRoadSegment(firstRoad.network, null, { x: 0, z: 10 }, null, {
                x: 10,
                z: 10,
            }),
        );

        expect(
            getConnectedNodeIds(
                secondRoad.network,
                firstRoad.segment.startNodeId,
            ),
        ).toHaveLength(2);
        expect(
            getConnectedNodeIds(
                secondRoad.network,
                secondRoad.segment.startNodeId,
            ),
        ).toHaveLength(2);
    });

    it('does not connect roads that only cross in the middle', () => {
        const horizontalRoad = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
        );
        const verticalRoad = expectSuccess(
            addRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
            ),
        );

        expect(
            getConnectedNodeIds(
                verticalRoad.network,
                horizontalRoad.segment.startNodeId,
            ),
        ).toHaveLength(2);
    });

    it('splits both roads into a connected X intersection', () => {
        const horizontalRoad = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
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

        expect(intersection.network.nodes).toHaveLength(5);
        expect(intersection.network.segments).toHaveLength(4);
        expect(intersection.network.segments[0].id).toBe('segment-1');
        expect(
            getConnectedNodeIds(
                intersection.network,
                horizontalRoad.segment.startNodeId,
            ),
        ).toHaveLength(5);
    });

    it('preserves road profiles when an intersection splits a segment', () => {
        const wideRoad = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 5, z: 0 },
                'four-lane',
            ),
        );
        const intersection = expectInsertionSuccess(
            insertRoadSegment(
                wideRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
                'two-lane',
            ),
        );

        expect(
            intersection.network.segments.filter(
                (segment) => segment.profile === 'four-lane',
            ),
        ).toHaveLength(2);
        expect(intersection.segments).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ profile: 'two-lane' }),
            ]),
        );
    });

    it('splits a road when a new road ends in its middle', () => {
        const horizontalRoad = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
        );
        const intersection = expectInsertionSuccess(
            insertRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 0 },
            ),
        );

        expect(intersection.network.nodes).toHaveLength(4);
        expect(intersection.network.segments).toHaveLength(3);
    });

    it('finds a projected connection in the middle of a road', () => {
        const road = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );

        expect(
            findNearestRoadConnection(road.network, { x: 5, z: 0.3 }),
        ).toEqual({ point: { x: 5, z: 0 }, nodeId: null });
    });

    it('finds a connection from the paved surface of a four-lane road', () => {
        const road = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
                'four-lane',
            ),
        );

        expect(
            findNearestRoadConnection(road.network, { x: 5, z: 1.1 }),
        ).toEqual({ point: { x: 5, z: 0 }, nodeId: null });
    });

    it('prioritizes a nearby endpoint over a projected midpoint', () => {
        const road = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );

        expect(
            findNearestRoadConnection(road.network, { x: 0.8, z: 0 }),
        ).toEqual({
            point: FIRST_POINT,
            nodeId: road.network.nodes[0].id,
        });
    });

    it('rejects zero-length segments without changing the network', () => {
        const network = createRoadNetwork();
        const result = addRoadSegment(
            network,
            null,
            FIRST_POINT,
            null,
            FIRST_POINT,
        );

        expect(result).toEqual({
            success: false,
            error: 'zero-length-segment',
        });
        expect(network).toEqual(createRoadNetwork());
    });

    it('rejects duplicate segments in either direction', () => {
        const firstRoad = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const duplicate = addRoadSegment(
            firstRoad.network,
            firstRoad.segment.endNodeId,
            SECOND_POINT,
            firstRoad.segment.startNodeId,
            FIRST_POINT,
        );

        expect(duplicate).toEqual({
            success: false,
            error: 'duplicate-segment',
        });
        expect(firstRoad.network.segments).toHaveLength(1);
    });

    it('rejects invalid node references atomically', () => {
        const network = createRoadNetwork();
        const result = addRoadSegment(
            network,
            'node-missing',
            FIRST_POINT,
            null,
            SECOND_POINT,
        );

        expect(result).toEqual({ success: false, error: 'invalid-node' });
        expect(network).toEqual(createRoadNetwork());
    });

    it('resolves preview and committed segment points from the same nodes', () => {
        const result = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const segmentPoints = resolveRoadSegmentPoints(
            result.network,
            result.segment,
        );

        expect(segmentPoints).toEqual([FIRST_POINT, SECOND_POINT]);
        expect(findNearestRoadNode(result.network, { x: 10.2, z: 0 })).toBe(
            result.network.nodes[1],
        );
    });
});

function expectSuccess(
    result: AddRoadSegmentResult,
): Extract<AddRoadSegmentResult, { readonly success: true }> {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(
            `Expected a successful network operation, got ${result.error}`,
        );
    }

    return result;
}

function expectInsertionSuccess(
    result: InsertRoadSegmentResult,
): Extract<InsertRoadSegmentResult, { readonly success: true }> {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(
            `Expected a successful network insertion, got ${result.error}`,
        );
    }

    return result;
}
