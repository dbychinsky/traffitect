import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadSegment } from '#/roads/network';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from './routeFinder';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'far-east', point: { x: 20, z: 0 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'south', point: { x: 0, z: -10 } },
    { id: 'isolated-west', point: { x: -10, z: 10 } },
    { id: 'isolated-east', point: { x: 10, z: 10 } },
] as const;

describe('findShortestRoute', () => {
    it('routes along one straight lane between positions inside the segment', () => {
        const graph = buildGraph([createSegment('road', 'west', 'east')]);
        const result = findShortestRoute(
            graph,
            { distance: 2, laneId: 'road:forward:0' },
            { distance: 8, laneId: 'road:forward:0' },
        );

        expect(result).toEqual(
            expect.objectContaining({
                route: expect.objectContaining({
                    distance: 6,
                    steps: [{ id: 'road:forward:0', kind: 'lane' }],
                }),
                success: true,
            }),
        );
    });

    it('routes along a curved lane', () => {
        const graph = buildGraph([
            createSegment('curve', 'west', 'east', 'two-lane', { x: 0, z: 6 }),
        ]);
        const lane = findLane(graph, 'curve:forward:0');
        const result = findShortestRoute(
            graph,
            { distance: 1, laneId: lane.id },
            { distance: calculateLaneLength(lane) - 1, laneId: lane.id },
        );

        expect(result.success).toBe(true);
        expect(result.success && result.route.steps).toEqual([
            { id: lane.id, kind: 'lane' },
        ]);
    });

    it('routes through two consecutive junctions', () => {
        const graph = buildGraph([
            createSegment('first', 'west', 'center'),
            createSegment('second', 'center', 'east'),
            createSegment('third', 'east', 'far-east'),
        ]);
        const result = findShortestRoute(
            graph,
            { distance: 0, laneId: 'first:forward:0' },
            { distance: 5, laneId: 'third:forward:0' },
        );

        expect(result.success && countConnections(result.route.steps)).toBe(2);
    });

    it('uses permitted movements at T- and X-intersections', () => {
        const tGraph = buildGraph([
            createSegment('west-road', 'west', 'center'),
            createSegment('north-road', 'center', 'north'),
            createSegment('east-road', 'center', 'east'),
        ]);
        const xGraph = buildGraph([
            createSegment('west-road', 'west', 'center'),
            createSegment('north-road', 'center', 'north'),
            createSegment('south-road', 'center', 'south'),
            createSegment('east-road', 'center', 'east'),
        ]);

        expect(
            findShortestRoute(
                tGraph,
                { distance: 0, laneId: 'west-road:forward:0' },
                { distance: 5, laneId: 'east-road:forward:0' },
            ).success,
        ).toBe(true);
        expect(
            findShortestRoute(
                xGraph,
                { distance: 0, laneId: 'west-road:forward:0' },
                { distance: 5, laneId: 'south-road:forward:0' },
            ).success,
        ).toBe(true);
    });

    it('respects one-way and two-way right-hand traffic directions', () => {
        const oneWayGraph = buildGraph([
            createSegment('one-way', 'west', 'east', 'one-way-two-lane'),
        ]);
        const twoWayGraph = buildGraph([
            createSegment('two-way', 'west', 'east'),
        ]);

        expect(
            findShortestRoute(
                oneWayGraph,
                { distance: 8, laneId: 'one-way:forward:0' },
                { distance: 2, laneId: 'one-way:forward:0' },
            ),
        ).toEqual({ reason: 'unreachable', success: false });
        expect(
            findShortestRoute(
                twoWayGraph,
                { distance: 0, laneId: 'two-way:backward:0' },
                { distance: 5, laneId: 'two-way:backward:0' },
            ).success,
        ).toBe(true);
    });

    it('supports mixed-width and reversed road construction directions', () => {
        const graph = buildGraph([
            createSegment('wide', 'east', 'center', 'one-way-four-lane'),
            createSegment('narrow', 'center', 'north', 'one-way-one-lane'),
        ]);
        const result = findShortestRoute(
            graph,
            // The north turn is a left turn, which uses the leftmost lane.
            { distance: 0, laneId: 'wide:forward:3' },
            { distance: 5, laneId: 'narrow:forward:0' },
        );

        expect(result.success).toBe(true);
    });

    it('returns explicit failures for disconnected and unreachable destinations', () => {
        const graph = buildGraph([
            createSegment('road', 'west', 'east'),
            createSegment('isolated', 'isolated-west', 'isolated-east'),
        ]);

        expect(
            findShortestRoute(
                graph,
                { distance: 0, laneId: 'road:forward:0' },
                { distance: 1, laneId: 'isolated:forward:0' },
            ),
        ).toEqual({ reason: 'unreachable', success: false });
        expect(
            findShortestRoute(
                graph,
                { distance: 8, laneId: 'road:forward:0' },
                { distance: 2, laneId: 'road:forward:0' },
            ),
        ).toEqual({ reason: 'unreachable', success: false });
    });

    it('excludes connections with unresolved trajectories', () => {
        const graph = buildGraph([
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
        ]);
        const connection = graph.connections[0];
        const invalidGraph: LaneGraph = {
            ...graph,
            trajectories: [],
            trajectoryIssues: [
                { connectionId: connection.id, reason: 'invalid-trajectory' },
            ],
        };

        expect(
            findShortestRoute(
                invalidGraph,
                { distance: 0, laneId: 'west-road:forward:0' },
                { distance: 1, laneId: 'east-road:forward:0' },
            ),
        ).toEqual({ reason: 'unreachable', success: false });
    });

    it('selects the shortest route and resolves equal costs deterministically', () => {
        const graph = createChoiceGraph();
        const first = findShortestRoute(
            graph,
            { distance: 0, laneId: 'start:forward:0' },
            { distance: 5, laneId: 'destination:forward:0' },
        );
        const second = findShortestRoute(
            graph,
            { distance: 0, laneId: 'start:forward:0' },
            { distance: 5, laneId: 'destination:forward:0' },
        );

        expect(first).toEqual(second);
        expect(first.success && first.route.steps).toEqual([
            { id: 'start:forward:0', kind: 'lane' },
            { id: 'connection-a', kind: 'connection' },
            { id: 'middle-a:forward:0', kind: 'lane' },
            { id: 'connection-destination', kind: 'connection' },
            { id: 'destination:forward:0', kind: 'lane' },
        ]);
    });
});

function buildGraph(segments: readonly RoadSegment[]): LaneGraph {
    return buildLaneGraph({ nodes: NODES, segments });
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile = 'two-lane',
    controlPoint?: RoadPoint,
): RoadSegment {
    return {
        id,
        startNodeId,
        endNodeId,
        profile,
        ...(controlPoint === undefined ? {} : { controlPoint }),
    };
}

function findLane(graph: LaneGraph, laneId: string): Lane {
    const lane = graph.lanes.find((candidate) => candidate.id === laneId);

    if (lane === undefined) {
        throw new Error(`Expected lane '${laneId}'.`);
    }

    return lane;
}

function calculateLaneLength(lane: Lane): number {
    return lane.centerline.reduce(
        (length, point, index) =>
            index === 0
                ? 0
                : length +
                  Math.hypot(
                      point.x - lane.centerline[index - 1].x,
                      point.z - lane.centerline[index - 1].z,
                  ),
        0,
    );
}

function countConnections(steps: readonly { readonly kind: string }[]): number {
    return steps.filter((step) => step.kind === 'connection').length;
}

function createChoiceGraph(): LaneGraph {
    const lanes: readonly Lane[] = [
        createLane('start:forward:0', 'start'),
        createLane('middle-a:forward:0', 'middle-a'),
        createLane('middle-b:forward:0', 'middle-b'),
        createLane('destination:forward:0', 'destination'),
    ];
    const connections = [
        createConnection(
            'connection-a',
            'start:forward:0',
            'middle-a:forward:0',
        ),
        createConnection(
            'connection-b',
            'start:forward:0',
            'middle-b:forward:0',
        ),
        createConnection(
            'connection-destination',
            'middle-a:forward:0',
            'destination:forward:0',
        ),
        createConnection(
            'connection-long',
            'middle-b:forward:0',
            'destination:forward:0',
        ),
    ];

    return {
        connections,
        lanes,
        trajectories: [
            createTrajectory('connection-a', 1),
            createTrajectory('connection-b', 1),
            createTrajectory('connection-destination', 1),
            createTrajectory('connection-long', 5),
        ],
        trajectoryIssues: [],
    };
}

function createLane(id: string, segmentId: string): Lane {
    return {
        centerline: [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
        ],
        connectivity: { incomingLaneIds: [], outgoingLaneIds: [] },
        direction: 'forward',
        endNodeId: `${segmentId}-end`,
        id,
        index: 0,
        segmentId,
        startNodeId: `${segmentId}-start`,
        width: 0.625,
    };
}

function createConnection(
    id: string,
    sourceLaneId: string,
    targetLaneId: string,
) {
    return {
        id,
        movement: 'straight' as const,
        nodeId: 'junction',
        sourceLaneId,
        targetLaneId,
    };
}

function createTrajectory(connectionId: string, length: number) {
    return {
        connectionId,
        points: [
            { x: 0, z: 0 },
            { x: length, z: 0 },
        ],
    };
}
