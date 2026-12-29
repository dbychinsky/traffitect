import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import {
    buildLaneGraph,
    type LaneConnection,
    type Lane,
    type LaneConnectionTrajectory,
    type LaneGraph,
    type PhysicalLane,
} from '#/traffic/lanes/laneGraph';
import {
    resolveLaneConnectionTrajectories,
    type ResolvedLaneConnectionTrajectories,
} from '#/traffic/lanes/laneTrajectories';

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
        const leftConnection: LaneConnection = findConnection(
            graph,
            'west-road:forward:0',
            'north-road:forward:0',
        );
        const leftTrajectory: LaneConnectionTrajectory = findTrajectory(
            graph,
            leftConnection.sourceLaneId,
            leftConnection.targetLaneId,
        );

        expect(rightTrajectory.points.length).toBeGreaterThan(2);
        expectTrajectoryEndpointsMatchLanes(graph, rightTrajectory);
        expectTrajectoryTangentContinuity(graph, rightTrajectory);
        expectTrajectoryEndpointsMatchLanes(graph, leftTrajectory);
        expectTrajectoryTangentContinuity(graph, leftTrajectory);
        expect(graph.trajectoryIssues).toEqual([]);
    });

    it('constructs all legal T-intersection connectors from trimmed endpoints', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
            ]),
        );

        expect(graph.trajectories.length).toBe(6);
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
        expect(graph.trajectoryIssues).toEqual([]);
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

    it('connects mixed-width connectors with footprint-safe lateral shifts', () => {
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

        // Every lane of the four-lane approach reaches its outgoing lane through
        // an S-shaped path that the pavement footprint check accepts.
        expect(graph.trajectories).toHaveLength(5);
        expect(graph.trajectoryIssues).toEqual([]);
        expect(graph.connections).toHaveLength(5);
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

    it('reports unsafe short acute connectors instead of generating invalid points', () => {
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

        expect(graph.trajectoryIssues).toHaveLength(1);
        expect(graph.trajectoryIssues[0].reason).toBe('invalid-trajectory');
        expect(graph.trajectories).toHaveLength(1);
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

        const result: ResolvedLaneConnectionTrajectories =
            resolveLaneConnectionTrajectories(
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

    it('rejects a near-coincident straight connector with a backward excursion', () => {
        const sourceLane: Lane = createTestLane(
            'source-lane',
            'source-segment',
            'source-node',
            'center',
            [
                { x: -10, z: 0.24 },
                { x: 0, z: 0.24 },
            ],
        );
        const targetLane: Lane = createTestLane(
            'target-lane',
            'target-segment',
            'center',
            'target-node',
            [
                { x: -0.02, z: 0.22 },
                { x: 10, z: 0.22 },
            ],
        );
        const connection: LaneConnection = {
            id: 'near-coincident-straight',
            sourceLaneId: sourceLane.id,
            targetLaneId: targetLane.id,
            nodeId: 'center',
            movement: 'straight',
        };

        const result: ResolvedLaneConnectionTrajectories =
            resolveLaneConnectionTrajectories(
                [sourceLane, targetLane],
                [connection],
            );

        expect(result.trajectories).toEqual([]);
        expect(result.issues).toEqual([
            {
                connectionId: connection.id,
                reason: 'invalid-trajectory',
            },
        ]);
    });

    it('rejects a nearly reversing connector instead of creating a cusp', () => {
        const sourceLane: Lane = createTestLane(
            'source-lane',
            'source-segment',
            'source-node',
            'center',
            [
                { x: -10, z: 0 },
                { x: 0, z: 0 },
            ],
        );
        const targetLane: Lane = createTestLane(
            'target-lane',
            'target-segment',
            'center',
            'target-node',
            [
                { x: 0.2, z: 0 },
                { x: -10, z: 0 },
            ],
        );
        const connection: LaneConnection = {
            id: 'nearly-reversing',
            sourceLaneId: sourceLane.id,
            targetLaneId: targetLane.id,
            nodeId: 'center',
            movement: 'left',
        };

        const result: ResolvedLaneConnectionTrajectories =
            resolveLaneConnectionTrajectories(
                [sourceLane, targetLane],
                [connection],
            );

        expect(result.trajectories).toEqual([]);
        expect(result.issues).toEqual([
            {
                connectionId: connection.id,
                reason: 'invalid-trajectory',
            },
        ]);
    });

    it('keeps every accepted connector free of self-intersections and tangent reversals', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('south-road', 'center', 'south'),
                createSegment('east-road', 'center', 'east'),
            ]),
        );

        for (const trajectory of graph.trajectories) {
            if (trajectory.points.length === 1) {
                continue;
            }

            expect(hasNoSelfIntersection(trajectory.points)).toBe(true);
            expect(hasNoTangentReversal(trajectory.points)).toBe(true);
        }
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
        roadProfile: 'two-lane',
        index: 0,
        direction: 'forward',
        startNodeId,
        endNodeId,
        centerline,
        width: 0.625,
        speedLimit: 2,
        connectivity: { incomingLaneIds: [], outgoingLaneIds: [] },
    };
}

function findTrajectory(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): LaneConnectionTrajectory {
    const connection: LaneConnection | undefined = graph.connections.find(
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
    const connection: LaneConnection | undefined = graph.connections.find(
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
    const connection: LaneConnection | undefined = graph.connections.find(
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
        const connection: LaneConnection | undefined = graph.connections.find(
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

function hasNoSelfIntersection(points: readonly RoadPoint[]): boolean {
    for (
        let firstIndex: number = 0;
        firstIndex < points.length - 1;
        firstIndex += 1
    ) {
        for (
            let secondIndex: number = firstIndex + 2;
            secondIndex < points.length - 1;
            secondIndex += 1
        ) {
            if (
                isSegmentIntersecting(
                    points[firstIndex],
                    points[firstIndex + 1],
                    points[secondIndex],
                    points[secondIndex + 1],
                )
            ) {
                return false;
            }
        }
    }

    return true;
}

function hasNoTangentReversal(points: readonly RoadPoint[]): boolean {
    for (let index: number = 1; index < points.length - 1; index += 1) {
        const previous: RoadPoint = getPathTangent(
            points[index - 1],
            points[index],
        );
        const next: RoadPoint = getPathTangent(
            points[index],
            points[index + 1],
        );

        if (dotProduct(previous, next) <= 0) {
            return false;
        }
    }

    return true;
}

function isSegmentIntersecting(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): boolean {
    const first: number = orientation(firstStart, firstEnd, secondStart);
    const second: number = orientation(firstStart, firstEnd, secondEnd);
    const third: number = orientation(secondStart, secondEnd, firstStart);
    const fourth: number = orientation(secondStart, secondEnd, firstEnd);

    return (
        ((first > 0 && second < 0) || (first < 0 && second > 0)) &&
        ((third > 0 && fourth < 0) || (third < 0 && fourth > 0))
    );
}

function orientation(
    first: RoadPoint,
    second: RoadPoint,
    third: RoadPoint,
): number {
    return (
        (second.x - first.x) * (third.z - first.z) -
        (second.z - first.z) * (third.x - first.x)
    );
}

function findConnection(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): LaneConnection {
    const connection: LaneConnection | undefined = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === sourceLaneId &&
            candidate.targetLaneId === targetLaneId,
    );

    if (connection === undefined) {
        throw new Error(
            `Expected connection from ${sourceLaneId} to ${targetLaneId}`,
        );
    }

    return connection;
}

describe('pavement-aware lateral shifts and tight turns', () => {
    const SHIFT_CONNECTION_ID: string = 'node:source:target:straight';
    const SHIFT_CONNECTION: LaneConnection = {
        id: SHIFT_CONNECTION_ID,
        sourceLaneId: 'source',
        targetLaneId: 'target',
        nodeId: 'node',
        movement: 'straight',
    };
    const SHIFT_HEADING_TOLERANCE: number = 0.15;

    function createShiftLanes(
        lateralShift: number,
        distance: number,
    ): readonly PhysicalLane[] {
        return [
            createSyntheticLane('source', [
                { x: 0, z: -10 },
                { x: 0, z: 0 },
            ]),
            createSyntheticLane('target', [
                { x: lateralShift, z: distance },
                { x: lateralShift, z: distance + 10 },
            ]),
        ];
    }

    function createSyntheticLane(
        id: string,
        centerline: readonly RoadPoint[],
    ): PhysicalLane {
        return {
            id,
            segmentId: id,
            roadProfile: 'two-lane',
            index: 0,
            direction: 'forward',
            startNodeId: 'node',
            endNodeId: 'node',
            centerline,
            width: 0.625,
            speedLimit: 2,
        };
    }

    function getMaximumHeadingDeviation(points: readonly RoadPoint[]): number {
        let maximum: number = 0;

        for (let index: number = 1; index < points.length; index += 1) {
            const deviation: number = Math.abs(
                Math.atan2(
                    points[index].x - points[index - 1].x,
                    points[index].z - points[index - 1].z,
                ),
            );

            maximum = Math.max(maximum, deviation);
        }

        return maximum;
    }

    it('rejects a lateral shift outside pavement-aware search', () => {
        const result: ResolvedLaneConnectionTrajectories =
            resolveLaneConnectionTrajectories(
                createShiftLanes(1.4, 5),
                [SHIFT_CONNECTION],
                {},
            );

        expect(result.trajectories).toEqual([]);
        expect(result.issues).toEqual([
            { connectionId: SHIFT_CONNECTION_ID, reason: 'invalid-trajectory' },
        ]);
    });

    it('builds an S-shaped trajectory for a lateral shift in pavement-aware search', () => {
        const result: ResolvedLaneConnectionTrajectories =
            resolveLaneConnectionTrajectories(
                createShiftLanes(1.4, 5),
                [SHIFT_CONNECTION],
                { connectionIdsToOptimize: new Set([SHIFT_CONNECTION_ID]) },
            );
        const points: readonly RoadPoint[] = result.trajectories[0].points;
        const chordAngle: number = Math.atan2(1.4, 5);

        expect(result.issues).toEqual([]);
        expect(points[0]).toEqual({ x: 0, z: 0 });
        expect(points.at(-1)).toEqual({ x: 1.4, z: 5 });
        expect(getMaximumHeadingDeviation(points)).toBeLessThanOrEqual(
            chordAngle + SHIFT_HEADING_TOLERANCE,
        );
        expect(points.every((point) => point.x >= 0 && point.x <= 1.4)).toBe(
            true,
        );
    });

    it('still rejects a shift that would need a heading beyond the chord', () => {
        const result: ResolvedLaneConnectionTrajectories =
            resolveLaneConnectionTrajectories(
                createShiftLanes(4, 0.5),
                [SHIFT_CONNECTION],
                { connectionIdsToOptimize: new Set([SHIFT_CONNECTION_ID]) },
            );

        expect(result.trajectories).toEqual([]);
        expect(result.issues).toEqual([
            { connectionId: SHIFT_CONNECTION_ID, reason: 'invalid-trajectory' },
        ]);
    });
});
