import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNode, RoadNetwork } from '#/roads/network';
import {
    buildIntersectionConflicts,
    type IntersectionConflict,
    type IntersectionConflictGraph,
} from '#/traffic/intersections/intersectionConflicts';
import {
    buildIntersectionPriorities,
    type IntersectionPriorityDecisionEntry,
    type IntersectionPriorityGraph,
} from '#/traffic/intersections/intersectionPriority';
import {
    buildLaneGraph,
    type Lane,
    type LaneConnection,
    type LaneGraph,
    type LaneMovementType,
} from '#/traffic/lanes/laneGraph';

const CENTER: RoadPoint = { x: 0, z: 0 };

// In the XZ plane, +z is on the right of a vehicle travelling toward +x,
// matching the lane offsets in laneGraph.ts.
// A movement travelling toward -z therefore approaches a +x movement from its
// right.
describe('intersection priority rules', () => {
    it('gives priority to traffic from the right at X and T intersections', () => {
        const xGraph: LaneGraph = createAngleGraph([
            createMovement('first', 'straight', 0),
            createMovement('second', 'straight', -Math.PI / 2),
        ]);
        const tGraph: LaneGraph = createAngleGraph([
            createMovement('first', 'straight', 0),
            createMovement('second', 'right', -Math.PI / 2),
        ]);

        expect(resolveSingleDecision(xGraph).decision).toBe('first-yields');
        expect(resolveSingleDecision(tGraph).decision).toBe('first-yields');
        expect(resolveSingleDecision(xGraph).reason).toBe('priority-to-right');
    });

    it('keeps right-hand priority invariant under rotation and construction order', () => {
        const rotations: readonly number[] = [0, Math.PI / 2, Math.PI];

        for (const rotation of rotations) {
            const graph: LaneGraph = createAngleGraph([
                createMovement('first', 'straight', rotation),
                createMovement('second', 'straight', rotation - Math.PI / 2),
            ]);

            expect(resolveSingleDecision(graph).decision).toBe('first-yields');
        }

        const reversedGraph: LaneGraph = createAngleGraph([
            createMovement('second', 'straight', -Math.PI / 2),
            createMovement('first', 'straight', 0),
        ]);

        expect(resolveSingleDecision(reversedGraph).decision).toBe(
            'first-yields',
        );
    });

    it('makes left turns yield to oncoming straight and right movements', () => {
        const leftStraightGraph: LaneGraph = createAngleGraph([
            createMovement('left', 'left', 0),
            createMovement('straight', 'straight', Math.PI),
        ]);
        const leftRightGraph: LaneGraph = createAngleGraph([
            createMovement('left', 'left', 0),
            createMovement('right', 'right', Math.PI),
        ]);

        const leftStraightDecision: IntersectionPriorityGraph =
            buildIntersectionPriorities(
                leftStraightGraph,
                createConflictGraph('left', 'straight'),
            );
        const leftRightDecision: IntersectionPriorityGraph =
            buildIntersectionPriorities(
                leftRightGraph,
                createConflictGraph('left', 'right'),
            );

        expect(leftStraightDecision.decisions[0].decision).toBe('first-yields');
        expect(leftStraightDecision.decisions[0].reason).toBe(
            'left-turn-yields-to-oncoming-straight',
        );
        expect(leftRightDecision.decisions[0].decision).toBe('first-yields');
        expect(leftRightDecision.decisions[0].reason).toBe(
            'left-turn-yields-to-oncoming-right',
        );
    });

    it('does not create decisions for independent movements', () => {
        const graph: LaneGraph = createAngleGraph([
            createMovement('first', 'right', 0),
            createMovement('second', 'right', Math.PI / 2),
        ]);

        const result: IntersectionPriorityGraph = buildIntersectionPriorities(
            graph,
            createConflictGraph(),
        );

        expect(result.decisions).toEqual([]);
        expect(result.cycles).toEqual([]);
    });

    it('respects directed one-way movement sets and mixed lane widths', () => {
        const graph: LaneGraph = createAngleGraph([
            createMovement('one-way', 'straight', 0, 0.4),
            createMovement('two-way', 'straight', -Math.PI / 2, 1.25),
        ]);
        const result: IntersectionPriorityGraph = buildIntersectionPriorities(
            graph,
            createConflictGraph('one-way', 'two-way'),
        );

        expect(result.decisions).toHaveLength(1);
        expect(result.decisions[0].firstConnectionId).toBe('one-way');
        expect(result.decisions[0].decision).toBe('first-yields');
    });

    it('handles one-way to one-way, one-way to two-way, and two-way to one-way approaches', () => {
        const scenarios: readonly (readonly [string, string])[] = [
            ['one-way-a', 'one-way-b'],
            ['one-way-a', 'two-way-b'],
            ['two-way-a', 'one-way-b'],
        ];

        for (const [firstId, secondId] of scenarios) {
            const graph: LaneGraph = createAngleGraph([
                createMovement(firstId, 'straight', 0),
                createMovement(secondId, 'straight', -Math.PI / 2),
            ]);
            const result: IntersectionPriorityGraph =
                buildIntersectionPriorities(
                    graph,
                    createConflictGraph(firstId, secondId),
                );

            expect(result.decisions).toHaveLength(1);
            expect(result.decisions[0].decision).toBe(
                result.decisions[0].firstConnectionId === firstId
                    ? 'first-yields'
                    : 'second-yields',
            );
        }
    });

    it('uses the actual curved endpoint tangent for curved, acute, and obtuse approaches', () => {
        const curvedGraph: LaneGraph = createGraph([
            createMovement('curved', 'straight', 0, 0.625, [
                { x: -3, z: -3 },
                { x: 1, z: -1 },
                CENTER,
            ]),
            createMovement('other', 'straight', Math.PI / 2),
        ]);
        const acuteGraph: LaneGraph = createAngleGraph([
            createMovement('acute-first', 'straight', 0),
            createMovement('acute-second', 'straight', Math.PI / 3),
        ]);
        const obtuseGraph: LaneGraph = createAngleGraph([
            createMovement('obtuse-first', 'straight', 0),
            createMovement('obtuse-second', 'straight', (Math.PI * 2) / 3),
        ]);

        expect(
            resolveSingleDecisionWithIds(curvedGraph, 'curved', 'other')
                .decision,
        ).toBe('first-yields');
        expect(
            resolveSingleDecisionWithIds(
                acuteGraph,
                'acute-first',
                'acute-second',
            ).decision,
        ).toBe('second-yields');
        expect(
            resolveSingleDecisionWithIds(
                obtuseGraph,
                'obtuse-first',
                'obtuse-second',
            ).decision,
        ).toBe('second-yields');
    });

    it('leaves ambiguous approach angles unresolved', () => {
        const graph: LaneGraph = createAngleGraph([
            createMovement('first', 'straight', 0),
            createMovement('second', 'straight', Math.PI / 7.2),
        ]);

        const decision: IntersectionPriorityDecisionEntry =
            resolveSingleDecision(graph);

        expect(decision.decision).toBe('unresolved');
        expect(decision.reason).toBe('ambiguous-approach-directions');
    });

    it('leaves merging, same-direction, and opposing conflicts unresolved', () => {
        const graph: LaneGraph = createAngleGraph([
            createMovement('merge-first', 'straight', 0),
            createMovement('merge-second', 'straight', 0),
            createMovement('same-first', 'straight', Math.PI / 2),
            createMovement('same-second', 'straight', Math.PI / 2),
            createMovement('opposing-first', 'straight', 0),
            createMovement('opposing-second', 'straight', Math.PI),
        ]);
        const result: IntersectionPriorityGraph = buildIntersectionPriorities(
            graph,
            createConflictGraph(
                'merge-first',
                'merge-second',
                'merging',
                ['same-first', 'same-second'],
                'crossing',
                ['opposing-first', 'opposing-second'],
            ),
        );

        expect(findDecision(result, 'merge-first')?.reason).toBe(
            'merging-without-context',
        );
        expect(findDecision(result, 'same-first')?.reason).toBe(
            'same-direction-conflict',
        );
        expect(findDecision(result, 'opposing-first')?.reason).toBe(
            'opposing-direction-conflict',
        );
    });

    it('preserves unresolved movements and does not classify them as safe', () => {
        const graph: LaneGraph = createAngleGraph([
            createMovement('first', 'straight', 0),
            createMovement('second', 'straight', Math.PI / 2),
        ]);
        const conflictGraph: IntersectionConflictGraph = {
            conflicts: [createConflict('first', 'second')],
            unresolvedMovements: [
                {
                    connectionId: 'first',
                    nodeId: 'center',
                    reason: 'trajectory-issue',
                },
            ],
        };
        const result: IntersectionPriorityGraph = buildIntersectionPriorities(
            graph,
            conflictGraph,
        );

        expect(result.unresolvedMovements).toEqual(
            conflictGraph.unresolvedMovements,
        );
        expect(result.decisions[0].decision).toBe('unresolved');
        expect(result.decisions[0].reason).toBe('unresolved-movement');
    });

    it('reports missing connections and invalid approach tangents as unresolved', () => {
        const graph: LaneGraph = createAngleGraph([
            createMovement('first', 'straight', 0),
            createMovement('second', 'straight', Math.PI / 2),
        ]);
        const missingConnectionResult: IntersectionPriorityGraph =
            buildIntersectionPriorities(
                graph,
                createConflictGraph('first', 'missing'),
            );
        const invalidTangentGraph: LaneGraph = {
            ...graph,
            lanes: graph.lanes.map((lane) =>
                lane.id === 'first:source'
                    ? { ...lane, centerline: [CENTER, CENTER] }
                    : lane,
            ),
        };
        const invalidTangentResult: IntersectionPriorityGraph =
            buildIntersectionPriorities(
                invalidTangentGraph,
                createConflictGraph('first', 'second'),
            );

        expect(missingConnectionResult.decisions[0].reason).toBe(
            'missing-connection',
        );
        expect(invalidTangentResult.decisions[0].reason).toBe(
            'invalid-approach-tangent',
        );

        const invalidTangentMergeResult: IntersectionPriorityGraph =
            buildIntersectionPriorities(
                invalidTangentGraph,
                createConflictGraph('first', 'second', 'merging'),
            );

        expect(invalidTangentMergeResult.decisions[0].decision).toBe(
            'unresolved',
        );
        expect(invalidTangentMergeResult.decisions[0].reason).toBe(
            'merging-without-context',
        );
    });

    it('exposes cyclic yield relationships without resolving them at runtime', () => {
        const graph: LaneGraph = createAngleGraph([
            createMovement('a', 'straight', 0),
            createMovement('b', 'straight', (Math.PI * 2) / 3),
            createMovement('c', 'straight', (Math.PI * 4) / 3),
        ]);
        const result: IntersectionPriorityGraph = buildIntersectionPriorities(
            graph,
            createConflictGraph('a', 'b', 'crossing', ['b', 'c'], 'crossing', [
                'a',
                'c',
            ]),
        );

        expect(
            result.decisions.every(
                (decision) => decision.decision !== 'unresolved',
            ),
        ).toBe(true);
        expect(result.cycles).toEqual([
            { connectionIds: ['a', 'c', 'b'], nodeId: 'center' },
        ]);
    });

    it('reports one cycle per cyclic group in dense yield graphs', () => {
        // Each approach yields to the next approach on its right, so every
        // choice of one movement per approach forms a separate simple cycle.
        const approachAngles: readonly number[] = [
            0,
            -Math.PI / 2,
            Math.PI,
            Math.PI / 2,
        ];
        const movementsPerApproach: number = 8;
        const movementIds: readonly (readonly string[])[] = approachAngles.map(
            (_, approachIndex) =>
                Array.from(
                    { length: movementsPerApproach },
                    (_unused, movementIndex) =>
                        `approach-${approachIndex}:movement-${movementIndex}`,
                ),
        );
        const graph: LaneGraph = createAngleGraph(
            movementIds.flatMap((ids, approachIndex) =>
                ids.map((id) =>
                    createMovement(
                        id,
                        'straight',
                        approachAngles[approachIndex],
                    ),
                ),
            ),
        );
        const conflicts: IntersectionConflict[] = movementIds.flatMap(
            (ids, approachIndex) =>
                ids.flatMap((id) =>
                    movementIds[
                        (approachIndex + 1) % approachAngles.length
                    ].map((rightId) => createConflict(id, rightId)),
                ),
        );

        const result: IntersectionPriorityGraph = buildIntersectionPriorities(
            graph,
            { conflicts, unresolvedMovements: [] },
        );

        expect(
            result.decisions.every(
                (decision) => decision.reason === 'priority-to-right',
            ),
        ).toBe(true);
        expect(result.cycles).toHaveLength(1);
        expect(result.cycles[0].connectionIds).toHaveLength(4);
    });

    it('is deterministic, immutable, and does not mutate LaneGraph or conflicts', () => {
        const graph: LaneGraph = createAngleGraph([
            createMovement('first', 'straight', 0),
            createMovement('second', 'straight', Math.PI / 2),
        ]);
        const conflictGraph: IntersectionConflictGraph = createConflictGraph(
            'first',
            'second',
        );
        const graphSnapshot: string = JSON.stringify(graph);
        const conflictSnapshot: string = JSON.stringify(conflictGraph);
        const result: IntersectionPriorityGraph = buildIntersectionPriorities(
            graph,
            conflictGraph,
        );
        const reorderedGraph: LaneGraph = {
            ...graph,
            connections: [...graph.connections].reverse(),
            lanes: [...graph.lanes].reverse(),
            trajectories: [...graph.trajectories].reverse(),
        };
        const reorderedConflictGraph: IntersectionConflictGraph = {
            ...conflictGraph,
            conflicts: [...conflictGraph.conflicts].reverse(),
        };
        const duplicateConflictGraph: IntersectionConflictGraph = {
            ...conflictGraph,
            conflicts: [
                ...conflictGraph.conflicts,
                {
                    ...conflictGraph.conflicts[0],
                    firstConnectionId:
                        conflictGraph.conflicts[0].secondConnectionId,
                    firstPathInterval:
                        conflictGraph.conflicts[0].secondPathInterval,
                    secondConnectionId:
                        conflictGraph.conflicts[0].firstConnectionId,
                    secondPathInterval:
                        conflictGraph.conflicts[0].firstPathInterval,
                },
            ],
        };

        expect(
            buildIntersectionPriorities(reorderedGraph, reorderedConflictGraph),
        ).toEqual(result);
        expect(
            buildIntersectionPriorities(graph, duplicateConflictGraph),
        ).toEqual(result);
        expect(JSON.stringify(graph)).toBe(graphSnapshot);
        expect(JSON.stringify(conflictGraph)).toBe(conflictSnapshot);
        expect(Object.isFrozen(result)).toBe(true);
        expect(Object.isFrozen(result.decisions)).toBe(true);
        expect(Object.isFrozen(result.decisions[0])).toBe(true);
        expect(Object.isFrozen(result.decisions[0].conflict)).toBe(true);
        expect(Object.isFrozen(result.cycles)).toBe(true);
        expect(
            new Set(
                result.decisions.map((decision) =>
                    [
                        decision.firstConnectionId,
                        decision.secondConnectionId,
                    ].join('|'),
                ),
            ).size,
        ).toBe(result.decisions.length);
    });

    it('resolves priorities from the completed real X-intersection conflict graph', () => {
        const laneGraph: LaneGraph = buildLaneGraph(createCrossNetwork());
        const conflictGraph: IntersectionConflictGraph =
            buildIntersectionConflicts(laneGraph);
        const result: IntersectionPriorityGraph = buildIntersectionPriorities(
            laneGraph,
            conflictGraph,
        );

        expect(result.decisions.length).toBe(conflictGraph.conflicts.length);
        const leftTurnId: string =
            'center:west-road:forward:0:south-road:backward:0:left';
        const oncomingStraightId: string =
            'center:east-road:backward:0:west-road:backward:0:straight';
        const northboundId: string =
            'center:south-road:forward:0:north-road:forward:0:straight';
        const eastboundId: string =
            'center:west-road:forward:0:east-road:forward:0:straight';

        expect(
            findYieldingConnection(result, leftTurnId, oncomingStraightId),
        ).toEqual({
            connectionId: leftTurnId,
            reason: 'left-turn-yields-to-oncoming-straight',
        });
        // Eastbound traffic approaches from the northbound vehicle's right.
        expect(
            findYieldingConnection(result, northboundId, eastboundId),
        ).toEqual({
            connectionId: northboundId,
            reason: 'priority-to-right',
        });
    });

    describe('road weight', () => {
        // The second movement approaches from the right of the first one, so
        // the right-hand rule alone would make the first movement yield.
        const FROM_RIGHT: number = -Math.PI / 2;

        function createPair(
            firstProfile: RoadProfile,
            secondProfile: RoadProfile,
            firstMovement: LaneMovementType = 'straight',
            secondMovement: LaneMovementType = 'straight',
            secondAngle: number = FROM_RIGHT,
        ): LaneGraph {
            return createAngleGraph([
                createMovement(
                    'first',
                    firstMovement,
                    0,
                    0.625,
                    undefined,
                    firstProfile,
                ),
                createMovement(
                    'second',
                    secondMovement,
                    secondAngle,
                    0.625,
                    undefined,
                    secondProfile,
                ),
            ]);
        }

        it('lets the road with the higher weight go first', () => {
            const decision: IntersectionPriorityDecisionEntry =
                resolveSingleDecision(createPair('four-lane', 'two-lane'));

            expect(decision.decision).toBe('second-yields');
            expect(decision.reason).toBe('priority-to-heavier-road');
        });

        it('makes the lighter road yield even when the heavier road is on its right', () => {
            const decision: IntersectionPriorityDecisionEntry =
                resolveSingleDecision(
                    createPair('one-way-one-lane', 'two-lane'),
                );

            expect(decision.decision).toBe('first-yields');
            expect(decision.reason).toBe('priority-to-heavier-road');
        });

        it('orders every pair of weights 1, 2, and 4', () => {
            const profiles: readonly RoadProfile[] = [
                'one-way-one-lane',
                'two-lane',
                'four-lane',
            ];

            for (const [firstIndex, firstProfile] of profiles.entries()) {
                for (const [secondIndex, secondProfile] of profiles.entries()) {
                    if (firstIndex === secondIndex) {
                        continue;
                    }

                    expect(
                        resolveSingleDecision(
                            createPair(firstProfile, secondProfile),
                        ).decision,
                    ).toBe(
                        firstIndex < secondIndex
                            ? 'first-yields'
                            : 'second-yields',
                    );
                }
            }
        });

        it('weighs the whole road, so profiles of equal weight use priority to the right', () => {
            const decision: IntersectionPriorityDecisionEntry =
                resolveSingleDecision(
                    createPair('one-way-two-lane', 'two-lane'),
                );

            expect(decision.decision).toBe('first-yields');
            expect(decision.reason).toBe('priority-to-right');
        });

        it('applies the weight before the left-turn rule', () => {
            const decision: IntersectionPriorityDecisionEntry =
                resolveSingleDecision(
                    createPair(
                        'four-lane',
                        'two-lane',
                        'left',
                        'straight',
                        Math.PI,
                    ),
                );

            expect(decision.decision).toBe('second-yields');
            expect(decision.reason).toBe('priority-to-heavier-road');
        });

        it('keeps the left-turn rule between roads of equal weight', () => {
            const decision: IntersectionPriorityDecisionEntry =
                resolveSingleDecision(
                    createPair(
                        'two-lane',
                        'two-lane',
                        'left',
                        'straight',
                        Math.PI,
                    ),
                );

            expect(decision.decision).toBe('first-yields');
            expect(decision.reason).toBe(
                'left-turn-yields-to-oncoming-straight',
            );
        });

        it('orders merging movements by road weight', () => {
            const result: IntersectionPriorityGraph =
                buildIntersectionPriorities(
                    createPair('two-lane', 'four-lane', 'straight', 'right'),
                    createConflictGraph('first', 'second', 'merging'),
                );

            expect(result.decisions[0].decision).toBe('first-yields');
            expect(result.decisions[0].reason).toBe('priority-to-heavier-road');
        });

        it('makes a two-lane side road yield to a four-lane main road at a T intersection', () => {
            const graph: LaneGraph = buildLaneGraph(createMainRoadNetwork());
            const result: IntersectionPriorityGraph =
                buildIntersectionPriorities(
                    graph,
                    buildIntersectionConflicts(graph),
                );
            const roadByConnectionId: ReadonlyMap<string, string> = new Map(
                graph.connections.map((connection) => [
                    connection.id,
                    graph.lanes.find(
                        (lane) => lane.id === connection.sourceLaneId,
                    )?.roadProfile ?? '',
                ]),
            );
            const sideAgainstMain: IntersectionPriorityDecisionEntry[] =
                result.decisions.filter(
                    (decision) =>
                        new Set([
                            roadByConnectionId.get(decision.firstConnectionId),
                            roadByConnectionId.get(decision.secondConnectionId),
                        ]).size === 2,
                );

            expect(sideAgainstMain.length).toBeGreaterThan(0);

            for (const decision of sideAgainstMain) {
                const yieldingConnectionId: string =
                    decision.decision === 'first-yields'
                        ? decision.firstConnectionId
                        : decision.secondConnectionId;

                expect(decision.reason).toBe('priority-to-heavier-road');
                expect(roadByConnectionId.get(yieldingConnectionId)).toBe(
                    'two-lane',
                );
            }
        });
    });
});

interface MovementSpec {
    readonly id: string;
    readonly movement: LaneMovementType;
    readonly roadProfile: RoadProfile;
    readonly sourcePoints: readonly RoadPoint[];
    readonly targetPoint: RoadPoint;
    readonly width: number;
}

function createMovement(
    id: string,
    movement: LaneMovementType,
    travelAngle: number,
    width: number = 0.625,
    sourcePoints?: readonly RoadPoint[],
    roadProfile: RoadProfile = 'two-lane',
): MovementSpec {
    const direction: RoadPoint = {
        x: Math.cos(travelAngle),
        z: Math.sin(travelAngle),
    };

    return {
        id,
        movement,
        roadProfile,
        sourcePoints: sourcePoints ?? [
            { x: -direction.x * 3, z: -direction.z * 3 },
            CENTER,
        ],
        targetPoint: { x: direction.x * 3, z: direction.z * 3 },
        width,
    };
}

function createAngleGraph(movements: readonly MovementSpec[]): LaneGraph {
    return createGraph(movements);
}

function createGraph(movements: readonly MovementSpec[]): LaneGraph {
    const lanes: Lane[] = [];
    const connections: LaneConnection[] = [];
    const trajectories: { connectionId: string; points: RoadPoint[] }[] =
        movements.map((movement) => {
            const sourceLaneId: string = `${movement.id}:source`;
            const targetLaneId: string = `${movement.id}:target`;
            lanes.push(
                createLane(
                    sourceLaneId,
                    movement.sourcePoints,
                    'source',
                    movement.width,
                    movement.roadProfile,
                ),
                createLane(
                    targetLaneId,
                    [CENTER, movement.targetPoint],
                    'target',
                    movement.width,
                ),
            );
            connections.push({
                id: movement.id,
                movement: movement.movement,
                nodeId: 'center',
                sourceLaneId,
                targetLaneId,
            });
            return { connectionId: movement.id, points: [CENTER] };
        });

    return { connections, lanes, trajectories, trajectoryIssues: [] };
}

function createLane(
    id: string,
    centerline: readonly RoadPoint[],
    side: 'source' | 'target',
    width: number,
    roadProfile: RoadProfile = 'two-lane',
): Lane {
    return {
        centerline,
        connectivity: { incomingLaneIds: [], outgoingLaneIds: [] },
        direction: 'forward',
        endNodeId: side === 'source' ? 'center' : `${id}:end`,
        id,
        index: 0,
        roadProfile,
        segmentId: `${id}:segment`,
        startNodeId: side === 'source' ? `${id}:start` : 'center',
        speedLimit: 2,
        width,
    };
}

function createConflictGraph(
    firstConnectionId?: string,
    secondConnectionId?: string,
    type: IntersectionConflict['type'] = 'crossing',
    secondPair?: readonly [string, string],
    secondType: IntersectionConflict['type'] = 'crossing',
    thirdPair?: readonly [string, string],
): IntersectionConflictGraph {
    const conflicts: IntersectionConflict[] = [];

    if (firstConnectionId !== undefined && secondConnectionId !== undefined) {
        conflicts.push(
            createConflict(firstConnectionId, secondConnectionId, type),
        );
    }

    if (secondPair !== undefined) {
        conflicts.push(
            createConflict(secondPair[0], secondPair[1], secondType),
        );
    }

    if (thirdPair !== undefined) {
        conflicts.push(createConflict(thirdPair[0], thirdPair[1]));
    }

    return { conflicts, unresolvedMovements: [] };
}

function createConflict(
    firstConnectionId: string,
    secondConnectionId: string,
    type: IntersectionConflict['type'] = 'crossing',
): IntersectionConflict {
    return {
        firstConnectionId,
        firstPathInterval: { end: 1, start: 0 },
        nodeId: 'center',
        secondConnectionId,
        secondPathInterval: { end: 1, start: 0 },
        type,
    };
}

function resolveSingleDecision(graph: LaneGraph) {
    return resolveSingleDecisionWithIds(graph, 'first', 'second');
}

function resolveSingleDecisionWithIds(
    graph: LaneGraph,
    firstConnectionId: string,
    secondConnectionId: string,
) {
    const result: IntersectionPriorityGraph = buildIntersectionPriorities(
        graph,
        createConflictGraph(firstConnectionId, secondConnectionId),
    );

    return result.decisions[0];
}

function findDecision(
    result: IntersectionPriorityGraph,
    firstConnectionId: string,
): IntersectionPriorityDecisionEntry | undefined {
    return result.decisions.find(
        (decision) => decision.firstConnectionId === firstConnectionId,
    );
}

/**
 * Returns the yielding connection of an unordered conflict pair.
 */
function findYieldingConnection(
    result: IntersectionPriorityGraph,
    firstConnectionId: string,
    secondConnectionId: string,
): { readonly connectionId: string; readonly reason: string } | undefined {
    const entry: IntersectionPriorityDecisionEntry | undefined =
        result.decisions.find(
            (decision) =>
                (decision.firstConnectionId === firstConnectionId &&
                    decision.secondConnectionId === secondConnectionId) ||
                (decision.firstConnectionId === secondConnectionId &&
                    decision.secondConnectionId === firstConnectionId),
        );

    if (entry === undefined || entry.decision === 'unresolved') {
        return undefined;
    }

    return {
        connectionId:
            entry.decision === 'first-yields'
                ? entry.firstConnectionId
                : entry.secondConnectionId,
        reason: entry.reason,
    };
}

function createCrossNetwork(): RoadNetwork {
    const nodes: readonly RoadNode[] = [
        { id: 'west', point: { x: -10, z: 0 } },
        { id: 'center', point: CENTER },
        { id: 'east', point: { x: 10, z: 0 } },
        { id: 'north', point: { x: 0, z: 10 } },
        { id: 'south', point: { x: 0, z: -10 } },
    ];

    return {
        nodes,
        segments: [
            {
                endNodeId: 'center',
                id: 'west-road',
                profile: 'two-lane',
                startNodeId: 'west',
            },
            {
                endNodeId: 'east',
                id: 'east-road',
                profile: 'two-lane',
                startNodeId: 'center',
            },
            {
                endNodeId: 'north',
                id: 'north-road',
                profile: 'two-lane',
                startNodeId: 'center',
            },
            {
                endNodeId: 'center',
                id: 'south-road',
                profile: 'two-lane',
                startNodeId: 'south',
            },
        ],
    };
}

function createMainRoadNetwork(): RoadNetwork {
    const nodes: readonly RoadNode[] = [
        { id: 'west', point: { x: -10, z: 0 } },
        { id: 'center', point: CENTER },
        { id: 'east', point: { x: 10, z: 0 } },
        { id: 'north', point: { x: 0, z: 10 } },
    ];

    return {
        nodes,
        segments: [
            {
                endNodeId: 'center',
                id: 'west-road',
                profile: 'four-lane',
                startNodeId: 'west',
            },
            {
                endNodeId: 'east',
                id: 'east-road',
                profile: 'four-lane',
                startNodeId: 'center',
            },
            {
                endNodeId: 'center',
                id: 'north-road',
                profile: 'two-lane',
                startNodeId: 'north',
            },
        ],
    };
}
