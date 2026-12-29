import type { RoadNetwork, RoadSegment } from '#/roads/network';

/**
 * Creates a highway that crosses a two-lane street at grade.
 *
 * The highway runs along positive z and the street along x.
 */
export function createHighwayNetwork(): RoadNetwork {
    const createSegment = (
        id: string,
        startNodeId: string,
        endNodeId: string,
        profile: RoadSegment['profile'],
    ): RoadSegment => ({ endNodeId, id, profile, startNodeId });

    return {
        nodes: [
            { id: 'start', point: { x: 0, z: -20 } },
            { id: 'crossing', point: { x: 0, z: 0 } },
            { id: 'end', point: { x: 0, z: 20 } },
            { id: 'west', point: { x: -20, z: 0 } },
            { id: 'east', point: { x: 20, z: 0 } },
        ],
        segments: [
            createSegment('highway-1', 'start', 'crossing', 'highway'),
            createSegment('highway-2', 'crossing', 'end', 'highway'),
            createSegment('street-1', 'west', 'crossing', 'two-lane'),
            createSegment('street-2', 'crossing', 'east', 'two-lane'),
        ],
    };
}
