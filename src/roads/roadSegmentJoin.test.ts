import { describe, expect, it } from 'vitest';
import type { RoadPoint } from '#/roads/model';
import {
    insertRoadSegment,
    removeRoadSection,
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';

/** One removal deletes up to six units, so the side road is shorter. */
const SIDE_ROAD_END: RoadPoint = { x: 0, z: 2 };

describe('joining a road after its side road is removed', () => {
    it('restores a straight road with its signs and markings', () => {
        const network: RoadNetwork = createRoad();
        const built: RoadNetwork = buildSideRoad(network, { x: 0, z: 0 });

        expect(built.segments).toHaveLength(5);
        expect(removeSideRoad(built)).toEqual(network);
    });

    it('restores a curved road', () => {
        const controlPoint: RoadPoint = { x: 2, z: -6 };
        const network: RoadNetwork = {
            ...createRoad(),
            markingConfiguration: undefined,
            nodes: createRoad().nodes.slice(0, 2),
            segments: [{ ...createRoad().segments[0], controlPoint }],
        };
        const built: RoadNetwork = buildSideRoad(network, { x: 1, z: -3 });
        const { nodes, segments } = removeSideRoad(built);

        expect(built.segments).toHaveLength(3);
        expect(nodes).toEqual(network.nodes);
        expect(segments).toHaveLength(1);
        expect(segments[0].controlPoint?.x).toBeCloseTo(controlPoint.x, 3);
        expect(segments[0].controlPoint?.z).toBeCloseTo(controlPoint.z, 3);
    });

    it.each<[string, Partial<RoadSegment>, RoadPoint]>([
        ['a corner', {}, { x: 10, z: 4 }],
        ['another profile', { profile: 'four-lane' }, { x: 10, z: 0 }],
        [
            'the opposite direction',
            { endNodeId: 'middle', startNodeId: 'east' },
            { x: 10, z: 0 },
        ],
    ])('keeps two roads with %s between them', (_name, second, east) => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'west', point: { x: -10, z: 0 } },
                { id: 'middle', point: { x: 0, z: 0 } },
                { id: 'east', point: east },
                { id: 'side', point: SIDE_ROAD_END },
            ],
            segments: [
                createSegment('first', 'west', 'middle'),
                { ...createSegment('second', 'middle', 'east'), ...second },
                createSegment('side-road', 'middle', 'side'),
            ],
        };

        expect(removeSideRoad(network).segments.map(({ id }) => id)).toEqual([
            'first',
            'second',
        ]);
    });
});

/** Creates a road with settings on both sides of its middle and at its ends. */
function createRoad(): RoadNetwork {
    return {
        markingConfiguration: {
            approachControls: [
                { control: 'stop', nodeId: 'east', segmentId: 'road' },
            ],
            crosswalks: [],
            longitudinalMarkings: [
                {
                    boundary: 'center',
                    endDistance: 18,
                    pattern: 'double-solid',
                    role: 'opposing-direction-divider',
                    segmentId: 'road',
                    startDistance: 4,
                },
            ],
            segmentCrosswalks: [
                { distanceAlongSegment: 5, id: 'west', segmentId: 'road' },
                { distanceAlongSegment: 15, id: 'east', segmentId: 'road' },
            ],
        },
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 10, z: -8 } },
            { id: 'south', point: { x: 10, z: 8 } },
        ],
        segments: [
            createSegment('road', 'west', 'east'),
            createSegment('north-road', 'north', 'east'),
            createSegment('south-road', 'east', 'south'),
        ],
        trafficSigns: [],
    };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return { endNodeId, id, profile: 'two-lane', startNodeId };
}

function buildSideRoad(network: RoadNetwork, start: RoadPoint): RoadNetwork {
    const result = insertRoadSegment(
        network,
        null,
        start,
        null,
        SIDE_ROAD_END,
        'two-lane',
    );
    if (!result.success) throw new Error(result.error);

    return result.network;
}

function removeSideRoad(network: RoadNetwork): RoadNetwork {
    const sideRoad = network.segments.find((segment) =>
        resolveRoadSegmentPoints(network, segment)?.some(
            ({ x, z }) => x === SIDE_ROAD_END.x && z === SIDE_ROAD_END.z,
        ),
    );
    if (sideRoad === undefined) throw new Error('Expected a side road.');
    const result = removeRoadSection(network, sideRoad.id, SIDE_ROAD_END);
    if (!result.success) throw new Error(result.error);

    return result.network;
}
