import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadSegment } from '#/roads/network';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
    type LaneConnection,
} from '#/traffic/lanes/laneGraph';
import {
    findShortestRoute,
    findShortestRouteToAny,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';
import type { RoutingResult } from '#/traffic/routing/model';
import {
    createBlockNetwork,
    getBlockSide,
    getBlockSideSegmentIds,
    type BlockSide,
} from '#/traffic/routing/roadBlock.fixture';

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
        const graph: LaneGraph = buildGraph([
            createSegment('road', 'west', 'east'),
        ]);
        const result: RoutingResult = findShortestRoute(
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

    it('normalizes endpoint distances accepted at the lane boundary tolerance', () => {
        const graph: LaneGraph = buildGraph([
            createSegment('road', 'west', 'east'),
        ]);
        const lane: Lane = findLane(graph, 'road:forward:0');
        const result: RoutingResult = findShortestRoute(
            graph,
            { distance: -0.0000005, laneId: lane.id },
            {
                distance: calculateLaneLength(lane) + 0.0000005,
                laneId: lane.id,
            },
        );

        expect(result).toEqual({
            route: {
                costSeconds: calculateLaneLength(lane) / lane.speedLimit,
                destination: {
                    distance: calculateLaneLength(lane),
                    laneId: lane.id,
                },
                distance: calculateLaneLength(lane),
                start: { distance: 0, laneId: lane.id },
                steps: [{ id: lane.id, kind: 'lane' }],
            },
            success: true,
        });
    });

    it('routes along a curved lane', () => {
        const graph: LaneGraph = buildGraph([
            createSegment('curve', 'west', 'east', 'two-lane', { x: 0, z: 6 }),
        ]);
        const lane: Lane = findLane(graph, 'curve:forward:0');
        const result: RoutingResult = findShortestRoute(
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
        const graph: LaneGraph = buildGraph([
            createSegment('first', 'west', 'center'),
            createSegment('second', 'center', 'east'),
            createSegment('third', 'east', 'far-east'),
        ]);
        const result: RoutingResult = findShortestRoute(
            graph,
            { distance: 0, laneId: 'first:forward:0' },
            { distance: 5, laneId: 'third:forward:0' },
        );

        expect(result.success && countConnections(result.route.steps)).toBe(2);
    });

    it('uses permitted movements at T- and X-intersections', () => {
        const tGraph: LaneGraph = buildGraph([
            createSegment('west-road', 'west', 'center'),
            createSegment('north-road', 'center', 'north'),
            createSegment('east-road', 'center', 'east'),
        ]);
        const xGraph: LaneGraph = buildGraph([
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
        const oneWayGraph: LaneGraph = buildGraph([
            createSegment('one-way', 'west', 'east', 'one-way-two-lane'),
        ]);
        const twoWayGraph: LaneGraph = buildGraph([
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

    it('returns to the starting lane when the destination is behind the start', () => {
        const result: RoutingResult = findShortestRoute(
            createLoopGraph(),
            { distance: 8, laneId: 'start:forward:0' },
            { distance: 2, laneId: 'start:forward:0' },
        );

        expect(result).toEqual({
            route: {
                costSeconds: expect.any(Number),
                destination: { distance: 2, laneId: 'start:forward:0' },
                distance: 16,
                start: { distance: 8, laneId: 'start:forward:0' },
                steps: [
                    { id: 'start:forward:0', kind: 'lane' },
                    { id: 'connection-outbound', kind: 'connection' },
                    { id: 'loop:forward:0', kind: 'lane' },
                    { id: 'connection-return', kind: 'connection' },
                    { id: 'start:forward:0', kind: 'lane' },
                ],
            },
            success: true,
        });
    });

    it('supports mixed-width and reversed road construction directions', () => {
        const graph: LaneGraph = buildGraph([
            createSegment('wide', 'east', 'center', 'one-way-four-lane'),
            createSegment('narrow', 'center', 'north', 'one-way-one-lane'),
        ]);
        const result: RoutingResult = findShortestRoute(
            graph,
            // The north turn is a left turn, which uses the leftmost lane.
            { distance: 0, laneId: 'wide:forward:3' },
            // The road becomes narrower on most of its short length.
            { distance: 1, laneId: 'narrow:forward:0' },
        );

        expect(result.success).toBe(true);
    });

    it('returns explicit failures for disconnected and unreachable destinations', () => {
        const graph: LaneGraph = buildGraph([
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
        const graph: LaneGraph = buildGraph([
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
        ]);
        const connection: LaneConnection = graph.connections[0];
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
        const graph: LaneGraph = createChoiceGraph();
        const first: RoutingResult = findShortestRoute(
            graph,
            { distance: 0, laneId: 'start:forward:0' },
            { distance: 5, laneId: 'destination:forward:0' },
        );
        const second: RoutingResult = findShortestRoute(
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

    it('finds the nearest of several destinations with one search', () => {
        const graph: LaneGraph = buildGraph([
            createSegment('west-road', 'west', 'center'),
            createSegment('north-road', 'center', 'north'),
            createSegment('east-road', 'center', 'east'),
            createSegment('far-road', 'east', 'far-east'),
        ]);
        const start: { distance: number; laneId: string } = {
            distance: 0,
            laneId: 'west-road:forward:0',
        };
        const nearDestination: { distance: number; laneId: string } = {
            distance: 5,
            laneId: 'north-road:forward:0',
        };
        const farDestination: { distance: number; laneId: string } = {
            distance: 5,
            laneId: 'far-road:forward:0',
        };
        const nearest: RoutingResult = findShortestRouteToAny(graph, start, [
            farDestination,
            nearDestination,
        ]);
        const direct: RoutingResult = findShortestRoute(
            graph,
            start,
            nearDestination,
        );

        expect(nearest).toEqual(direct);
        expect(nearest.success && nearest.route.destination).toEqual(
            nearDestination,
        );
    });

    it('ignores invalid destinations and excluded connections in a multi-destination search', () => {
        const graph: LaneGraph = buildGraph([
            createSegment('west-road', 'west', 'center'),
            createSegment('north-road', 'center', 'north'),
            createSegment('east-road', 'center', 'east'),
        ]);
        const start: { distance: number; laneId: string } = {
            distance: 0,
            laneId: 'west-road:forward:0',
        };
        const north: { distance: number; laneId: string } = {
            distance: 5,
            laneId: 'north-road:forward:0',
        };
        const east: { distance: number; laneId: string } = {
            distance: 5,
            laneId: 'east-road:forward:0',
        };
        const towardNorth: RoutingResult = findShortestRoute(
            graph,
            start,
            north,
        );
        const northConnectionId: string = towardNorth.success
            ? towardNorth.route.steps[1].id
            : '';
        const result: RoutingResult = findShortestRouteToAny(
            graph,
            start,
            [{ distance: 5, laneId: 'missing-lane' }, north, east],
            { excludedConnectionIds: new Set([northConnectionId]) },
        );

        expect(result.success && result.route.destination).toEqual(east);
        expect(
            findShortestRouteToAny(graph, start, [
                { distance: 5, laneId: 'missing-lane' },
            ]),
        ).toEqual({ reason: 'invalid-destination', success: false });
    });

    it('does not traverse excluded connections', () => {
        const graph: LaneGraph = buildGraph([
            createSegment('west-road', 'west', 'center'),
            createSegment('north-road', 'center', 'north'),
            createSegment('east-road', 'center', 'east'),
        ]);
        const start: { distance: number; laneId: string } = {
            distance: 0,
            laneId: 'west-road:forward:0',
        };
        const destination: { distance: number; laneId: string } = {
            distance: 5,
            laneId: 'east-road:forward:0',
        };
        const direct: RoutingResult = findShortestRoute(
            graph,
            start,
            destination,
        );
        const directConnectionId: string = direct.success
            ? direct.route.steps[1].id
            : '';

        expect(directConnectionId).not.toBe('');

        const excluded: RoutingResult = findShortestRoute(
            graph,
            start,
            destination,
            {
                excludedConnectionIds: new Set([directConnectionId]),
            },
        );

        expect(excluded).toEqual({ reason: 'unreachable', success: false });
    });
});

describe('route choice between two ways around a block', () => {
    it('prefers the wider road with the higher speed limit', () => {
        expect(findWayAround('four-lane', 'two-lane')).toBe('north');
        expect(findWayAround('two-lane', 'four-lane')).toBe('south');
    });

    it('avoids the faster road while a queue makes it slower', () => {
        const getLaneDelaySeconds = (laneId: string): number =>
            laneId.startsWith('north:') ? 30 : 0;

        expect(
            findWayAround('four-lane', 'two-lane', { getLaneDelaySeconds }),
        ).toBe('south');
    });

    it('leaves the planned roads only for a clear advantage', () => {
        const plan: RouteSearchOptions = {
            otherRoadCostFactor: 1.3,
            plannedSegmentIds: new Set([
                'start',
                'approach',
                ...getBlockSideSegmentIds('north'),
            ]),
        };
        const delayNorth =
            (seconds: number) =>
            (laneId: string): number =>
                laneId.startsWith('north:') ? seconds : 0;

        expect(
            findWayAround('two-lane', 'two-lane', {
                ...plan,
                getLaneDelaySeconds: delayNorth(2),
            }),
        ).toBe('north');
        expect(
            findWayAround('two-lane', 'two-lane', {
                ...plan,
                getLaneDelaySeconds: delayNorth(30),
            }),
        ).toBe('south');
    });

    it('keeps the physical length of the route', () => {
        const graph: LaneGraph = buildBlockGraph('two-lane', 'two-lane');
        const free: RoutingResult = findRouteAroundBlock(graph);
        const delayed: RoutingResult = findRouteAroundBlock(graph, {
            getLaneDelaySeconds: () => 10,
        });
        if (!free.success || !delayed.success) {
            throw new Error('Expected two routes.');
        }

        expect(delayed.route.distance).toBeCloseTo(free.route.distance);
        expect(delayed.route.costSeconds).toBeGreaterThan(
            free.route.costSeconds + 30,
        );
    });
});

function findRouteAroundBlock(
    graph: LaneGraph,
    options?: RouteSearchOptions,
): RoutingResult {
    return findShortestRoute(
        graph,
        { distance: 0, laneId: 'start:forward:0' },
        { distance: 5, laneId: 'end:forward:0' },
        options,
    );
}

function buildBlockGraph(
    northProfile: RoadProfile,
    southProfile: RoadProfile,
): LaneGraph {
    return buildLaneGraph(createBlockNetwork(northProfile, southProfile));
}

function findWayAround(
    northProfile: RoadProfile,
    southProfile: RoadProfile,
    options?: RouteSearchOptions,
): BlockSide | null {
    const result: RoutingResult = findRouteAroundBlock(
        buildBlockGraph(northProfile, southProfile),
        options,
    );

    return result.success ? getBlockSide(result.route.steps) : null;
}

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
    const lane: Lane | undefined = graph.lanes.find(
        (candidate) => candidate.id === laneId,
    );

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
    const connections: ReturnType<typeof createConnection>[] = [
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

function createLoopGraph(): LaneGraph {
    const lanes: readonly Lane[] = [
        createLane('start:forward:0', 'start'),
        createLane('loop:forward:0', 'loop'),
    ];
    const connections: ReturnType<typeof createConnection>[] = [
        createConnection(
            'connection-outbound',
            'start:forward:0',
            'loop:forward:0',
        ),
        createConnection(
            'connection-return',
            'loop:forward:0',
            'start:forward:0',
        ),
    ];

    return {
        connections,
        lanes,
        trajectories: [
            createTrajectory('connection-outbound', 1),
            createTrajectory('connection-return', 1),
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
        roadProfile: 'two-lane',
        speedLimit: 2,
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
