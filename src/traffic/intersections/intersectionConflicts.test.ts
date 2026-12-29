import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import {
    buildLaneGraph,
    type Lane,
    type LaneConnection,
    type LaneGraph,
    type LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import {
    buildIntersectionConflicts,
    type IntersectionConflict,
    type IntersectionConflictGraph,
} from '#/traffic/intersections/intersectionConflicts';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

const NODES: readonly RoadNode[] = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'south', point: { x: 0, z: -10 } },
];

describe('intersection conflict detection', () => {
    it('shares the conflict graph of an immutable lane graph', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
            ]),
        );
        const mutableCopy: LaneGraph = { ...graph };

        expect(buildIntersectionConflicts(graph)).toBe(
            buildIntersectionConflicts(graph),
        );
        expect(buildIntersectionConflicts(mutableCopy)).not.toBe(
            buildIntersectionConflicts(mutableCopy),
        );
        expect(buildIntersectionConflicts(mutableCopy)).toEqual(
            buildIntersectionConflicts(graph),
        );
    });

    it('detects conflicts in valid X-intersection movements', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
                createSegment('south-road', 'center', 'south'),
            ]),
        );
        const result: IntersectionConflictGraph =
            buildIntersectionConflicts(graph);

        expect(
            result.unresolvedMovements.every(
                (movement) => movement.reason === 'trajectory-issue',
            ),
        ).toBe(true);
        expect(result.conflicts.length).toBeGreaterThan(0);
    });

    it('reports selected X movement relationships', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
                createSegment('south-road', 'center', 'south'),
            ]),
        );
        const result: IntersectionConflictGraph =
            buildIntersectionConflicts(graph);
        const pairs: readonly (readonly [string, string])[] = [
            [
                'center:west-road:forward:0:east-road:forward:0:straight',
                'center:north-road:backward:0:south-road:forward:0:straight',
            ],
            [
                'center:east-road:backward:0:north-road:forward:0:left',
                'center:west-road:forward:0:east-road:forward:0:straight',
            ],
        ];

        expect(findConflict(result, pairs[0][0], pairs[0][1])?.type).toBe(
            'crossing',
        );
        expect(findConflict(result, pairs[1][0], pairs[1][1])?.type).toBe(
            'crossing',
        );
    });

    it('detects two movements merging into one destination lane', () => {
        const graph: LaneGraph = createManualGraph([
            createManualMovement(
                'merge-west',
                'straight',
                [
                    { x: -3, z: 0 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 3, z: 0 },
                ],
                [{ x: 0, z: 0 }],
                'merge-target',
            ),
            createManualMovement(
                'merge-south',
                'right',
                [
                    { x: 0, z: -3 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 3, z: 0 },
                ],
                [{ x: 0, z: 0 }],
                'merge-target',
            ),
        ]);
        const result: IntersectionConflictGraph =
            buildIntersectionConflicts(graph);
        expect(findConflict(result, 'merge-west', 'merge-south')?.type).toBe(
            'merging',
        );
    });

    it('keeps independent right turns out of the conflict graph', () => {
        const graph: LaneGraph = createManualGraph([
            createManualMovement(
                'right-a',
                'right',
                [
                    { x: -3, z: -2 },
                    { x: 0, z: -2 },
                ],
                [
                    { x: 0, z: -2 },
                    { x: 3, z: -2 },
                ],
                [{ x: 0, z: -2 }],
            ),
            createManualMovement(
                'right-b',
                'right',
                [
                    { x: -3, z: 2 },
                    { x: 0, z: 2 },
                ],
                [
                    { x: 0, z: 2 },
                    { x: 3, z: 2 },
                ],
                [{ x: 0, z: 2 }],
            ),
        ]);
        const result: IntersectionConflictGraph =
            buildIntersectionConflicts(graph);

        expect(result.conflicts).toEqual([]);
    });

    it('supports T-intersections, one-way roads, and mixed-width lanes', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment(
                    'west-road',
                    'west',
                    'center',
                    'one-way-two-lane',
                ),
                createSegment('east-road', 'center', 'east', 'two-lane'),
                createSegment('north-road', 'center', 'north', 'four-lane'),
            ]),
        );
        const result: IntersectionConflictGraph =
            buildIntersectionConflicts(graph);

        expect(
            result.conflicts.every((conflict) => conflict.nodeId === 'center'),
        ).toBe(true);
        expect(result.conflicts.every(hasFiniteConflictIntervals)).toBe(true);
    });

    it('handles curved and acute junction geometries without classifying invalid paths as safe', () => {
        const curvedGraph: LaneGraph = buildLaneGraph({
            nodes: NODES,
            segments: [
                createSegment('west-curve', 'west', 'center', 'two-lane', {
                    x: -2,
                    z: 1,
                }),
                createSegment('north-curve', 'center', 'north', 'two-lane', {
                    x: 1,
                    z: 2,
                }),
            ],
        });
        const acuteGraph: LaneGraph = buildLaneGraph({
            nodes: [
                { id: 'acute-west', point: { x: -0.3, z: 0 } },
                { id: 'acute-center', point: { x: 0, z: 0 } },
                { id: 'acute-end', point: { x: 0.3, z: 0.3 } },
            ],
            segments: [
                createSegment('acute-in', 'acute-west', 'acute-center'),
                createSegment('acute-out', 'acute-center', 'acute-end'),
            ],
        });

        expect(
            buildIntersectionConflicts(curvedGraph).conflicts.every(
                hasFiniteConflictIntervals,
            ),
        ).toBe(true);
        expect(
            buildIntersectionConflicts(acuteGraph).unresolvedMovements.length,
        ).toBeGreaterThan(0);
    });

    it('does not treat a continuous curved degree-two node as a conflict', () => {
        const graphScenarios: readonly LaneGraph[] = [
            buildLaneGraph({
                nodes: [
                    { id: 'west', point: { x: -10, z: 0 } },
                    { id: 'bend-one', point: { x: 0, z: 0 } },
                    { id: 'bend-two', point: { x: 10, z: 3 } },
                    { id: 'east', point: { x: 20, z: 3 } },
                ],
                segments: [
                    createSegment('west-bend', 'west', 'bend-one', 'two-lane', {
                        x: -5,
                        z: -2,
                    }),
                    createSegment(
                        'middle-bend',
                        'bend-one',
                        'bend-two',
                        'two-lane',
                        { x: 5, z: 2 },
                    ),
                    createSegment('bend-east', 'bend-two', 'east', 'two-lane', {
                        x: 15,
                        z: 4,
                    }),
                ],
            }),
            buildLaneGraph({
                nodes: [
                    { id: 'west', point: { x: -10, z: 0 } },
                    { id: 'corner', point: { x: 0, z: 0 } },
                    { id: 'north', point: { x: 0, z: 10 } },
                ],
                segments: [
                    createSegment('west-corner', 'west', 'corner'),
                    createSegment('corner-north', 'corner', 'north'),
                ],
            }),
        ];

        expect(
            graphScenarios.map(
                (graph) => buildIntersectionConflicts(graph).conflicts,
            ),
        ).toEqual([[], []]);
    });

    it('returns deterministic symmetric pairs without duplicates or input mutation', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
                createSegment('south-road', 'center', 'south'),
            ]),
        );
        const before: string = JSON.stringify(graph);
        const result: IntersectionConflictGraph =
            buildIntersectionConflicts(graph);
        const reorderedGraph: LaneGraph = {
            connections: [...graph.connections].reverse(),
            lanes: [...graph.lanes].reverse(),
            trajectories: [...graph.trajectories].reverse(),
            trajectoryIssues: [...graph.trajectoryIssues].reverse(),
        };

        expect(buildIntersectionConflicts(reorderedGraph)).toEqual(result);
        expect(JSON.stringify(graph)).toBe(before);
        expect(Object.isFrozen(result)).toBe(true);
        expect(Object.isFrozen(result.conflicts)).toBe(true);
        expect(Object.isFrozen(result.conflicts[0])).toBe(true);
        expect(Object.isFrozen(result.conflicts[0].firstPathInterval)).toBe(
            true,
        );
        expect(
            new Set(
                result.conflicts.map((conflict) =>
                    [
                        conflict.firstConnectionId,
                        conflict.secondConnectionId,
                    ].join('|'),
                ),
            ).size,
        ).toBe(result.conflicts.length);
        expect(result.conflicts.every(hasCanonicalConnectionOrder)).toBe(true);
    });

    it('reports missing and invalid trajectories explicitly', () => {
        const baseGraph: LaneGraph = createManualGraph([
            createManualMovement(
                'missing',
                'straight',
                [
                    { x: -3, z: 0 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 3, z: 0 },
                ],
                [{ x: 0, z: 0 }],
            ),
        ]);
        const missingTrajectoryGraph: LaneGraph = {
            ...baseGraph,
            trajectories: [],
        };
        const invalidTrajectoryGraph: LaneGraph = {
            ...baseGraph,
            trajectoryIssues: [
                { connectionId: 'missing', reason: 'invalid-trajectory' },
            ],
        };
        const missingLaneGraph: LaneGraph = {
            ...baseGraph,
            connections: [
                {
                    ...baseGraph.connections[0],
                    sourceLaneId: 'unknown-source-lane',
                },
            ],
        };

        expect(
            buildIntersectionConflicts(missingTrajectoryGraph)
                .unresolvedMovements[0].reason,
        ).toBe('missing-trajectory');
        expect(
            buildIntersectionConflicts(invalidTrajectoryGraph)
                .unresolvedMovements[0].reason,
        ).toBe('trajectory-issue');
        expect(
            buildIntersectionConflicts(missingLaneGraph).unresolvedMovements[0]
                .reason,
        ).toBe('missing-lane');
    });

    it('distinguishes crossing, shared space, clearance, and independent paths', () => {
        const crossingGraph: LaneGraph = createManualGraph([
            createManualMovement(
                'horizontal',
                'straight',
                [
                    { x: -3, z: 0 },
                    { x: -0.5, z: 0 },
                ],
                [
                    { x: 0.5, z: 0 },
                    { x: 3, z: 0 },
                ],
                [
                    { x: -0.5, z: 0 },
                    { x: 0.5, z: 0 },
                ],
            ),
            createManualMovement(
                'vertical',
                'left',
                [
                    { x: 0, z: -3 },
                    { x: 0, z: -0.5 },
                ],
                [
                    { x: 0, z: 0.5 },
                    { x: 0, z: 3 },
                ],
                [
                    { x: 0, z: -0.5 },
                    { x: 0, z: 0.5 },
                ],
            ),
        ]);
        const sharedSpaceGraph: LaneGraph = createManualGraph([
            createManualMovement(
                'shared-a',
                'right',
                [
                    { x: -3, z: 0 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 0, z: 0.4 },
                    { x: 3, z: 0.4 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 0, z: 0.4 },
                ],
            ),
            createManualMovement(
                'shared-b',
                'right',
                [
                    { x: -3, z: 0.4 },
                    { x: 0, z: 0.4 },
                ],
                [
                    { x: 0, z: 0.8 },
                    { x: 3, z: 0.8 },
                ],
                [
                    { x: 0, z: 0.4 },
                    { x: 0, z: 0.8 },
                ],
            ),
        ]);
        const independentGraph: LaneGraph = createManualGraph([
            createManualMovement(
                'independent-a',
                'right',
                [
                    { x: -3, z: -2 },
                    { x: 0, z: -2 },
                ],
                [
                    { x: 0, z: -2 },
                    { x: 3, z: -2 },
                ],
                [{ x: 0, z: -2 }],
            ),
            createManualMovement(
                'independent-b',
                'right',
                [
                    { x: -3, z: 2 },
                    { x: 0, z: 2 },
                ],
                [
                    { x: 0, z: 2 },
                    { x: 3, z: 2 },
                ],
                [{ x: 0, z: 2 }],
            ),
        ]);

        expect(
            buildIntersectionConflicts(crossingGraph).conflicts[0].type,
        ).toBe('crossing');
        expect(
            buildIntersectionConflicts(sharedSpaceGraph).conflicts[0].type,
        ).toBe('shared-space');
        expect(buildIntersectionConflicts(independentGraph).conflicts).toEqual(
            [],
        );
    });

    it('applies body clearance to close lanes and detects crossings at shared vertices', () => {
        const wideGraph: LaneGraph = createManualGraph([
            createManualMovement(
                'clearance-wide-a',
                'straight',
                [
                    { x: -3, z: 0 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 1, z: 0 },
                    { x: 3, z: 0 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 1, z: 0 },
                ],
            ),
            createManualMovement(
                'clearance-wide-b',
                'left',
                [
                    { x: -3, z: 0.3 },
                    { x: 0, z: 0.3 },
                ],
                [
                    { x: 1, z: 1 },
                    { x: 3, z: 1 },
                ],
                [
                    { x: 0, z: 0.3 },
                    { x: 1, z: 1 },
                ],
            ),
        ]);
        const bodiesFitGraph: LaneGraph = createManualGraph([
            createManualMovement(
                'clearance-fit-a',
                'straight',
                [
                    { x: -3, z: 0 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 1, z: 0 },
                    { x: 3, z: 0 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 1, z: 0 },
                ],
            ),
            createManualMovement(
                'clearance-fit-b',
                'left',
                [
                    { x: -3, z: 0.5 },
                    { x: 0, z: 0.5 },
                ],
                [
                    { x: 1, z: 1 },
                    { x: 3, z: 1 },
                ],
                [
                    { x: 0, z: 0.5 },
                    { x: 1, z: 1 },
                ],
            ),
        ]);
        const narrowGraph: LaneGraph = createManualGraph([
            createManualMovement(
                'clearance-narrow-a',
                'straight',
                [
                    { x: -3, z: 0 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 1, z: 0 },
                    { x: 3, z: 0 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 1, z: 0 },
                ],
                undefined,
                0.2,
            ),
            createManualMovement(
                'clearance-narrow-b',
                'left',
                [
                    { x: -3, z: 0.6 },
                    { x: 0, z: 0.6 },
                ],
                [
                    { x: 1, z: 1 },
                    { x: 3, z: 1 },
                ],
                [
                    { x: 0, z: 0.6 },
                    { x: 1, z: 1 },
                ],
                undefined,
                0.2,
            ),
        ]);
        const endpointGraph: LaneGraph = createManualGraph([
            createManualMovement(
                'endpoint-a',
                'straight',
                [
                    { x: -3, z: 0 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 3, z: 0 },
                ],
                [{ x: 0, z: 0 }],
            ),
            createManualMovement(
                'endpoint-b',
                'left',
                [
                    { x: 0, z: -3 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 0, z: 3 },
                ],
                [{ x: 0, z: 0 }],
            ),
        ]);

        // Paths 0.3 apart are closer than the width of a vehicle body.
        expect(buildIntersectionConflicts(wideGraph).conflicts).toHaveLength(1);
        // Paths 0.5 apart lie within one lane width, but the bodies fit past
        // each other, so the movements can proceed at the same time.
        expect(buildIntersectionConflicts(bodiesFitGraph).conflicts).toEqual(
            [],
        );
        expect(buildIntersectionConflicts(narrowGraph).conflicts).toEqual([]);
        // Both paths pass through (0, 0) exactly at a polyline vertex.
        expect(
            buildIntersectionConflicts(endpointGraph).conflicts.map(
                (conflict) => conflict.type,
            ),
        ).toEqual(['crossing']);
    });

    it('keeps path intervals within the actual movement path length', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
                createSegment('south-road', 'center', 'south'),
            ]),
        );
        const result: IntersectionConflictGraph =
            buildIntersectionConflicts(graph);
        const maximumLengthById: ReadonlyMap<string, number> = new Map(
            graph.trajectories.map((trajectory) => [
                trajectory.connectionId,
                JUNCTION_CONTEXT_PATH_LENGTH +
                    calculateRoadPathLength(trajectory.points),
            ]),
        );

        expect(result.conflicts.length).toBeGreaterThan(0);

        for (const conflict of result.conflicts) {
            expect(conflict.firstPathInterval.end).toBeLessThanOrEqual(
                (maximumLengthById.get(conflict.firstConnectionId) ?? 0) +
                    0.000001,
            );
            expect(conflict.secondPathInterval.end).toBeLessThanOrEqual(
                (maximumLengthById.get(conflict.secondConnectionId) ?? 0) +
                    0.000001,
            );
        }
    });

    it('does not report adjacent parallel lanes on consecutive roads', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center', 'four-lane'),
                createSegment('east-road', 'center', 'east', 'four-lane'),
            ]),
        );

        expect(graph.connections).toHaveLength(4);
        expect(buildIntersectionConflicts(graph).conflicts).toEqual([]);
    });

    it('detects overlapping approaches from different nearly parallel roads', () => {
        const graph: LaneGraph = createManualGraph([
            createManualMovement(
                'parallel-a',
                'straight',
                [
                    { x: -3, z: 0 },
                    { x: 0, z: 0 },
                ],
                [
                    { x: 0, z: -2 },
                    { x: 3, z: -2 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 0, z: -2 },
                ],
            ),
            // The approaches meet at about 11 degrees and overlap upstream,
            // while the trajectories separate before reaching the other path.
            createManualMovement(
                'parallel-b',
                'straight',
                [
                    { x: -3, z: 0.3 },
                    { x: 0, z: 0.9 },
                ],
                [
                    { x: 0, z: 2.9 },
                    { x: 3, z: 2.9 },
                ],
                [
                    { x: 0, z: 0.9 },
                    { x: 0, z: 2.9 },
                ],
            ),
        ]);

        expect(
            buildIntersectionConflicts(graph).conflicts.map(
                (conflict) => conflict.type,
            ),
        ).toEqual(['shared-space']);
    });

    it('rebuilds cleanly for an empty road snapshot', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
            ]),
        );

        expect(buildIntersectionConflicts(graph).conflicts.length).toBe(0);
        expect(
            buildIntersectionConflicts(buildLaneGraph(createNetwork([]))),
        ).toEqual({ conflicts: [], unresolvedMovements: [] });
    });
});

/**
 * Approach and departure context lengths around each junction trajectory.
 */
const JUNCTION_CONTEXT_PATH_LENGTH: number = 5;

function findConflict(
    result: IntersectionConflictGraph,
    firstConnectionId: string,
    secondConnectionId: string,
): IntersectionConflict | undefined {
    return result.conflicts.find(
        (conflict) =>
            (conflict.firstConnectionId === firstConnectionId &&
                conflict.secondConnectionId === secondConnectionId) ||
            (conflict.firstConnectionId === secondConnectionId &&
                conflict.secondConnectionId === firstConnectionId),
    );
}

function hasFiniteConflictIntervals(conflict: IntersectionConflict): boolean {
    return (
        Number.isFinite(conflict.firstPathInterval.start) &&
        Number.isFinite(conflict.firstPathInterval.end) &&
        Number.isFinite(conflict.secondPathInterval.start) &&
        Number.isFinite(conflict.secondPathInterval.end)
    );
}

function hasCanonicalConnectionOrder(conflict: IntersectionConflict): boolean {
    return (
        conflict.firstConnectionId.localeCompare(conflict.secondConnectionId) <
        0
    );
}

function createNetwork(segments: readonly RoadSegment[]): RoadNetwork {
    return { nodes: NODES, segments };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile = 'two-lane',
    controlPoint?: RoadPoint,
): RoadSegment {
    return { controlPoint, endNodeId, id, profile, startNodeId };
}

interface ManualMovement {
    readonly id: string;
    readonly movement: LaneMovementType;
    readonly sourcePoints: readonly RoadPoint[];
    readonly targetPoints: readonly RoadPoint[];
    readonly trajectoryPoints: readonly RoadPoint[];
    readonly targetLaneId?: string;
    readonly width?: number;
}

function createManualMovement(
    id: string,
    movement: LaneMovementType,
    sourcePoints: readonly RoadPoint[],
    targetPoints: readonly RoadPoint[],
    trajectoryPoints: readonly RoadPoint[],
    targetLaneId?: string,
    width?: number,
): ManualMovement {
    return {
        id,
        movement,
        sourcePoints,
        targetLaneId,
        targetPoints,
        trajectoryPoints,
        width,
    };
}

function createManualGraph(movements: readonly ManualMovement[]): LaneGraph {
    const lanes: Lane[] = [];
    const connections: LaneConnection[] = [];
    const trajectories: {
        connectionId: string;
        points: readonly RoadPoint[];
    }[] = movements.map((movement) => {
        const sourceLaneId: string = `${movement.id}:source`;
        const targetLaneId: string =
            movement.targetLaneId ?? `${movement.id}:target`;
        lanes.push(
            createManualLane(
                sourceLaneId,
                movement.sourcePoints,
                'source',
                movement.width,
            ),
        );
        if (!lanes.some((lane) => lane.id === targetLaneId)) {
            lanes.push(
                createManualLane(
                    targetLaneId,
                    movement.targetPoints,
                    'target',
                    movement.width,
                ),
            );
        }
        connections.push({
            id: movement.id,
            movement: movement.movement,
            nodeId: 'center',
            sourceLaneId,
            targetLaneId,
        });
        return {
            connectionId: movement.id,
            points: movement.trajectoryPoints,
        };
    });

    return {
        connections,
        lanes,
        trajectories,
        trajectoryIssues: [],
    };
}

function createManualLane(
    id: string,
    centerline: readonly RoadPoint[],
    side: 'source' | 'target',
    width: number = 0.625,
): Lane {
    return {
        centerline,
        connectivity: { incomingLaneIds: [], outgoingLaneIds: [] },
        direction: 'forward',
        endNodeId: side === 'source' ? 'center' : `${id}:end`,
        id,
        index: 0,
        roadProfile: 'two-lane',
        segmentId: `${id}:segment`,
        startNodeId: side === 'source' ? `${id}:start` : 'center',
        speedLimit: 2,
        width,
    };
}
