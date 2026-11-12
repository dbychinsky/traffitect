import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import {
    buildLaneGraph,
    type LaneConnection,
    type Lane,
    type LaneConnectionTrajectory,
    type LaneGraph,
} from './laneGraph';
import { resolveLaneConnectionTrajectories } from './laneTrajectories';

const CROSS_NODES: readonly RoadNode[] = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'south', point: { x: 0, z: -10 } },
];

const CURVE_NODES: readonly RoadNode[] = [
    { id: 'west', point: { x: -10, z: -10 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'north', point: { x: 10, z: 10 } },
];

describe('lane connection trajectories', () => {
    it('represents straight continuation at coincident lane endpoints', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
            ]),
        );
        const trajectory: LaneConnectionTrajectory = findTrajectory(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );

        expect(graph.trajectoryIssues).toEqual([]);
        expect(trajectory.points).toHaveLength(1);
        expectTrajectoryEndpointsMatchLanes(graph, trajectory);
    });

    it('creates tangent-continuous right and left trajectories at an X-intersection', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
                createSegment('south-road', 'center', 'south'),
            ]),
        );
        const rightTrajectory: LaneConnectionTrajectory = findTrajectory(
            graph,
            'west-road:forward:0',
            'south-road:forward:0',
        );
        const leftTrajectory: LaneConnectionTrajectory = findTrajectory(
            graph,
            'west-road:forward:0',
            'north-road:forward:0',
        );

        expect(rightTrajectory.points.length).toBeGreaterThan(2);
        expect(leftTrajectory.points.length).toBeGreaterThan(2);
        expectTrajectoryEndpointsMatchLanes(graph, rightTrajectory);
        expectTrajectoryEndpointsMatchLanes(graph, leftTrajectory);
        expectTrajectoryTangentContinuity(graph, rightTrajectory);
        expectTrajectoryTangentContinuity(graph, leftTrajectory);
    });

    it('creates valid trajectories for T-intersection movements', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
            ]),
        );

        expect(graph.trajectories.length).toBe(graph.connections.length);
        expect(graph.trajectoryIssues).toEqual([]);
        expectAllTrajectoryEndpointsMatchLanes(graph);
    });

    it('preserves legal entry directions for one-way to two-way connections', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment(
                    'west-road',
                    'west',
                    'center',
                    'one-way-two-lane',
                ),
                createSegment('east-road', 'center', 'east', 'two-lane'),
            ]),
        );

        expect(graph.trajectories).toHaveLength(2);
        expectAllTrajectoriesEnterOutgoingLanes(graph);
    });

    it('preserves legal entry directions for two-way to one-way connections', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center', 'two-lane'),
                createSegment(
                    'east-road',
                    'center',
                    'east',
                    'one-way-two-lane',
                ),
            ]),
        );

        expect(graph.trajectories).toHaveLength(1);
        expectAllTrajectoriesEnterOutgoingLanes(graph);
    });

    it('creates smooth mixed-width trajectories without changing target direction', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment(
                    'west-road',
                    'west',
                    'center',
                    'one-way-four-lane',
                ),
                createSegment(
                    'east-road',
                    'center',
                    'east',
                    'one-way-one-lane',
                ),
                createSegment(
                    'north-road',
                    'center',
                    'north',
                    'one-way-two-lane',
                ),
            ]),
        );

        expect(graph.trajectories).toHaveLength(5);
        expect(graph.trajectoryIssues).toEqual([]);
        expectAllTrajectoryEndpointsMatchLanes(graph);
        expectAllTrajectoriesEnterOutgoingLanes(graph);
    });

    it('uses curved-road endpoint tangents for straight-to-curve and curve-to-curve paths', () => {
        const straightToCurveGraph: LaneGraph = buildLaneGraph(
            createCurvedNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('north-curve', 'center', 'north', 'two-lane', {
                    x: 0,
                    z: 2,
                }),
            ]),
        );
        const curveToCurveGraph: LaneGraph = buildLaneGraph(
            createCurvedNetwork([
                createSegment('west-curve', 'west', 'center', 'two-lane', {
                    x: -2,
                    z: 0,
                }),
                createSegment('north-curve', 'center', 'north', 'two-lane', {
                    x: 0,
                    z: 2,
                }),
            ]),
        );

        expectAllTrajectoryEndpointsMatchLanes(straightToCurveGraph);
        expectAllTrajectoryEndpointsMatchLanes(curveToCurveGraph);
        expectAllNonCollapsedTrajectoriesAreTangentContinuous(
            straightToCurveGraph,
        );
        expectAllNonCollapsedTrajectoriesAreTangentContinuous(
            curveToCurveGraph,
        );
    });

    it('preserves lane placement when segments were constructed in reverse directions', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'center', 'west'),
                createSegment('east-road', 'east', 'center'),
            ]),
        );
        const trajectory: LaneConnectionTrajectory = findTrajectory(
            graph,
            'west-road:backward:0',
            'east-road:backward:0',
        );

        expectTrajectoryEndpointsMatchLanes(graph, trajectory);
        expectAllTrajectoriesEnterOutgoingLanes(graph);
    });

    it('excludes U-turns and dead ends from trajectory generation', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([createSegment('west-road', 'west', 'center')]),
        );

        expect(graph.connections).toEqual([]);
        expect(graph.trajectories).toEqual([]);
        expect(graph.trajectoryIssues).toEqual([]);
    });

    it('handles short segments and acute angles without invalid points', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'west', point: { x: -0.3, z: 0 } },
                { id: 'center', point: { x: 0, z: 0 } },
                { id: 'north-east', point: { x: 0.3, z: 0.3 } },
            ],
            segments: [
                createSegment('west-road', 'west', 'center'),
                createSegment('north-east-road', 'center', 'north-east'),
            ],
        };
        const graph: LaneGraph = buildLaneGraph(network);

        expect(graph.trajectoryIssues).toEqual([]);
        expect(graph.trajectories).toHaveLength(2);
        expect(
            graph.trajectories[0].points.every(
                (point: RoadPoint) =>
                    Number.isFinite(point.x) && Number.isFinite(point.z),
            ),
        ).toBe(true);
    });

    it('generates deterministic trajectories regardless of segment input order', () => {
        const segments: readonly RoadSegment[] = [
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
            createSegment('north-road', 'center', 'north'),
            createSegment('south-road', 'center', 'south'),
        ];
        const orderedGraph: LaneGraph = buildLaneGraph(createNetwork(segments));
        const reversedGraph: LaneGraph = buildLaneGraph(
            createNetwork([...segments].reverse()),
        );

        expect(reversedGraph.trajectories).toEqual(orderedGraph.trajectories);
        expect(reversedGraph.trajectoryIssues).toEqual(
            orderedGraph.trajectoryIssues,
        );
    });

    it('reports coincident turning endpoints instead of generating an invalid loop', () => {
        const sourceLane: Lane = createTestLane(
            'source-lane',
            'source-segment',
            'source-node',
            'center',
            [
                { x: -1, z: 0 },
                { x: 0, z: 0 },
            ],
        );
        const targetLane: Lane = createTestLane(
            'target-lane',
            'target-segment',
            'center',
            'target-node',
            [
                { x: 0, z: 0 },
                { x: 0, z: 1 },
            ],
        );
        const connection: LaneConnection = {
            id: 'connection',
            sourceLaneId: sourceLane.id,
            targetLaneId: targetLane.id,
            nodeId: 'center',
            movement: 'left',
        };

        const result = resolveLaneConnectionTrajectories(
            [sourceLane, targetLane],
            [connection],
        );

        expect(result.trajectories).toEqual([]);
        expect(result.issues).toEqual([
            {
                connectionId: 'connection',
                reason: 'coincident-turn-endpoints',
            },
        ]);
    });
});

function createNetwork(segments: readonly RoadSegment[]): RoadNetwork {
    return { nodes: CROSS_NODES, segments };
}

function createCurvedNetwork(segments: readonly RoadSegment[]): RoadNetwork {
    return { nodes: CURVE_NODES, segments };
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

function createTestLane(
    id: string,
    segmentId: string,
    startNodeId: string,
    endNodeId: string,
    centerline: readonly RoadPoint[],
): Lane {
    return {
        id,
        segmentId,
        index: 0,
        direction: 'forward',
        startNodeId,
        endNodeId,
        centerline,
        width: 0.625,
        connectivity: { incomingLaneIds: [], outgoingLaneIds: [] },
    };
}

function findTrajectory(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): LaneConnectionTrajectory {
    const connection = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === sourceLaneId &&
            candidate.targetLaneId === targetLaneId,
    );
    const trajectory: LaneConnectionTrajectory | undefined =
        connection === undefined
            ? undefined
            : graph.trajectories.find(
                  (candidate: LaneConnectionTrajectory) =>
                      candidate.connectionId === connection.id,
              );

    if (trajectory === undefined) {
        throw new Error(
            `Expected trajectory from ${sourceLaneId} to ${targetLaneId}`,
        );
    }

    return trajectory;
}

function expectAllTrajectoryEndpointsMatchLanes(graph: LaneGraph): void {
    for (const trajectory of graph.trajectories) {
        expectTrajectoryEndpointsMatchLanes(graph, trajectory);
    }
}

function expectTrajectoryEndpointsMatchLanes(
    graph: LaneGraph,
    trajectory: LaneConnectionTrajectory,
): void {
    const connection = graph.connections.find(
        (candidate) => candidate.id === trajectory.connectionId,
    );

    if (connection === undefined) {
        throw new Error(`Expected connection ${trajectory.connectionId}`);
    }

    const sourceLane: Lane = findLane(graph, connection.sourceLaneId);
    const targetLane: Lane = findLane(graph, connection.targetLaneId);

    expect(trajectory.points[0]).toEqual(sourceLane.centerline.at(-1));
    expect(trajectory.points.at(-1)).toEqual(targetLane.centerline[0]);
}

function expectTrajectoryTangentContinuity(
    graph: LaneGraph,
    trajectory: LaneConnectionTrajectory,
): void {
    const connection = graph.connections.find(
        (candidate) => candidate.id === trajectory.connectionId,
    );

    if (connection === undefined || trajectory.points.length < 2) {
        throw new Error(
            `Expected non-collapsed trajectory ${trajectory.connectionId}`,
        );
    }

    const sourceLane: Lane = findLane(graph, connection.sourceLaneId);
    const targetLane: Lane = findLane(graph, connection.targetLaneId);
    const sourceTangent: RoadPoint = getPathTangent(
        sourceLane.centerline.at(-2)!,
        sourceLane.centerline.at(-1)!,
    );
    const trajectoryStartTangent: RoadPoint = getPathTangent(
        trajectory.points[0],
        trajectory.points[1],
    );
    const trajectoryEndTangent: RoadPoint = getPathTangent(
        trajectory.points.at(-2)!,
        trajectory.points.at(-1)!,
    );
    const targetTangent: RoadPoint = getPathTangent(
        targetLane.centerline[0],
        targetLane.centerline[1],
    );

    expect(dotProduct(sourceTangent, trajectoryStartTangent)).toBeGreaterThan(
        0.96,
    );
    expect(dotProduct(trajectoryEndTangent, targetTangent)).toBeGreaterThan(
        0.96,
    );
}

function expectAllNonCollapsedTrajectoriesAreTangentContinuous(
    graph: LaneGraph,
): void {
    for (const trajectory of graph.trajectories) {
        if (trajectory.points.length > 1) {
            expectTrajectoryTangentContinuity(graph, trajectory);
        }
    }
}

function expectAllTrajectoriesEnterOutgoingLanes(graph: LaneGraph): void {
    for (const trajectory of graph.trajectories) {
        const connection = graph.connections.find(
            (candidate) => candidate.id === trajectory.connectionId,
        );

        if (connection === undefined) {
            throw new Error(`Expected connection ${trajectory.connectionId}`);
        }

        const targetLane: Lane = findLane(graph, connection.targetLaneId);

        expect(trajectory.points.at(-1)).toEqual(targetLane.centerline[0]);
        expect(targetLane.startNodeId).toBe(connection.nodeId);
    }
}

function findLane(graph: LaneGraph, laneId: string): Lane {
    const lane: Lane | undefined = graph.lanes.find(
        (candidate: Lane) => candidate.id === laneId,
    );

    if (lane === undefined) {
        throw new Error(`Expected lane ${laneId}`);
    }

    return lane;
}

function getPathTangent(from: RoadPoint, to: RoadPoint): RoadPoint {
    const x: number = to.x - from.x;
    const z: number = to.z - from.z;
    const length: number = Math.hypot(x, z);

    return { x: x / length, z: z / length };
}

function dotProduct(first: RoadPoint, second: RoadPoint): number {
    return first.x * second.x + first.z * second.z;
}
