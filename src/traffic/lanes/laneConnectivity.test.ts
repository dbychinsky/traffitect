import { beforeEach, describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    addRoadSegment,
    createRoadNetwork,
    insertRoadSegment,
    removeRoadSection,
    type AddRoadSegmentResult,
    type InsertRoadSegmentResult,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
    type RemoveRoadSectionResult,
} from '#/roads/network';
import {
    useRoadEditorStore,
    type RoadEditorState,
} from '#/state/roadEditorStore';
import {
    buildLaneGraph,
    type Lane,
    type LaneConnection,
    type LaneGraph,
    type LaneMovementType,
} from '#/traffic/lanes/laneGraph';

type AddedRoadSegment = Extract<
    AddRoadSegmentResult,
    { readonly success: true }
>;
type InsertedRoadSegment = Extract<
    InsertRoadSegmentResult,
    { readonly success: true }
>;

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

describe('directed lane connectivity', () => {
    it('maps wide-road straight, left, and right movements by lane index', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment('west-road', 'west', 'center', 'four-lane'),
                createSegment('east-road', 'center', 'east', 'four-lane'),
                createSegment('north-road', 'center', 'north', 'four-lane'),
                createSegment('south-road', 'center', 'south', 'four-lane'),
            ]),
        );

        expectConnection(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
            'straight',
        );
        expectConnection(
            graph,
            'west-road:forward:1',
            'east-road:forward:1',
            'straight',
        );
        expectConnection(
            graph,
            'west-road:forward:0',
            'north-road:forward:0',
            'right',
        );
        expectConnection(
            graph,
            'west-road:forward:1',
            'south-road:forward:1',
            'left',
        );
        expectConnectionToBeAbsent(
            graph,
            'west-road:forward:1',
            'north-road:forward:1',
        );
        expectConnectionToBeAbsent(
            graph,
            'west-road:forward:0',
            'south-road:forward:0',
        );
    });

    it('connects one-way roads only in their permitted travel direction', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment(
                    'west-road',
                    'west',
                    'center',
                    'one-way-two-lane',
                ),
                createSegment(
                    'east-road',
                    'center',
                    'east',
                    'one-way-two-lane',
                ),
            ]),
        );

        expect(
            graph.lanes.every((lane: Lane) => lane.direction === 'forward'),
        ).toBe(true);
        expect(graph.connections).toHaveLength(2);
        expectConnection(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
            'straight',
        );
        expectConnection(
            graph,
            'west-road:forward:1',
            'east-road:forward:1',
            'straight',
        );
    });

    it('creates straight continuation between two connected two-way roads', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
            ]),
        );

        expect(graph.connections).toHaveLength(2);
        expectConnection(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
            'straight',
        );
        expectConnection(
            graph,
            'east-road:backward:0',
            'west-road:backward:0',
            'straight',
        );
    });

    it.each([45, 90, -45, -90])(
        'connects every lane of a four-lane road that bends by %s degrees',
        (degrees) => {
            const radians: number = (degrees * Math.PI) / 180;
            const graph: LaneGraph = buildLaneGraph({
                nodes: [
                    { id: 'start', point: { x: -10, z: 0 } },
                    { id: 'bend', point: { x: 0, z: 0 } },
                    {
                        id: 'end',
                        point: {
                            x: Math.cos(radians) * 10,
                            z: Math.sin(radians) * 10,
                        },
                    },
                ],
                segments: [
                    {
                        endNodeId: 'bend',
                        id: 'first',
                        profile: 'four-lane',
                        startNodeId: 'start',
                    },
                    {
                        endNodeId: 'end',
                        id: 'second',
                        profile: 'four-lane',
                        startNodeId: 'bend',
                    },
                ],
            });
            const connected: ReadonlySet<string> = new Set(
                graph.connections.flatMap((connection) => [
                    connection.sourceLaneId,
                    connection.targetLaneId,
                ]),
            );

            // Four lanes in each direction of each road, two per direction.
            expect(graph.connections).toHaveLength(4);
            expect(graph.lanes.every((lane) => connected.has(lane.id))).toBe(
                true,
            );
            // Lanes keep their right-relative index through the bend.
            expect(
                graph.connections.every(
                    (connection) =>
                        connection.sourceLaneId.split(':')[2] ===
                        connection.targetLaneId.split(':')[2],
                ),
            ).toBe(true);
        },
    );

    it('keeps turning from the outer lane only at a junction of three roads', () => {
        const graph: LaneGraph = buildLaneGraph({
            nodes: [
                { id: 'west', point: { x: -10, z: 0 } },
                { id: 'center', point: { x: 0, z: 0 } },
                { id: 'east', point: { x: 10, z: 0 } },
                { id: 'north', point: { x: 0, z: 10 } },
            ],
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
                    endNodeId: 'north',
                    id: 'north-road',
                    profile: 'four-lane',
                    startNodeId: 'center',
                },
            ],
        });
        const turns: LaneConnection[] = graph.connections.filter(
            (connection) =>
                connection.sourceLaneId.startsWith('west-road:forward') &&
                connection.movement !== 'straight',
        );

        // The road has two lanes that drive east, but only the outer lane turns
        // right.
        // The inner lane does not turn into the north road.
        expect(turns.map((connection) => connection.sourceLaneId)).toEqual([
            'west-road:forward:0',
        ]);
    });

    it.each<[string, readonly string[], readonly string[]]>([
        [
            'both turns',
            ['north', 'south'],
            ['right,straight', 'straight', 'left'],
        ],
        ['a left turn only', ['south'], ['straight', 'straight', 'left']],
        ['a right turn only', ['north'], ['right', 'straight', 'straight']],
    ])(
        'sends only as many lanes straight as the road ahead has, with %s',
        (_, sideRoads, expectedMovements) => {
            const graph: LaneGraph = buildLaneGraph(
                createCrossNetwork([
                    createSegment(
                        'west-road',
                        'west',
                        'center',
                        'asymmetric-3-forward-2-backward',
                    ),
                    createSegment('east-road', 'center', 'east', 'four-lane'),
                    ...sideRoads.map((side) =>
                        createSegment(`${side}-road`, 'center', side),
                    ),
                ]),
            );
            const movements: string[] = [0, 1, 2].map((index) =>
                graph.connections
                    .filter(
                        ({ sourceLaneId }) =>
                            sourceLaneId === `west-road:forward:${index}`,
                    )
                    .map(({ movement }) => movement)
                    .sort()
                    .join(),
            );
            const straightTargets: string[] = graph.connections
                .filter(
                    ({ movement, sourceLaneId }) =>
                        movement === 'straight' &&
                        sourceLaneId.startsWith('west-road:'),
                )
                .map(({ targetLaneId }) => targetLaneId);

            expect(movements).toEqual(expectedMovements);
            expect(straightTargets.sort()).toEqual([
                'east-road:forward:0',
                'east-road:forward:1',
            ]);
        },
    );

    it.each<[RoadProfile, RoadProfile]>([
        ['two-lane', 'two-lane'],
        ['two-lane', 'four-lane'],
        ['four-lane', 'two-lane'],
        ['four-lane', 'four-lane'],
    ])(
        'ends a right turn in the rightmost lane and a left turn in the leftmost lane (%s onto %s)',
        (sourceProfile, targetProfile) => {
            const graph: LaneGraph = buildLaneGraph({
                nodes: [
                    { id: 'south', point: { x: 0, z: -12 } },
                    { id: 'center', point: { x: 0, z: 0 } },
                    { id: 'west', point: { x: -12, z: 0 } },
                    { id: 'east', point: { x: 12, z: 0 } },
                ],
                segments: [
                    {
                        endNodeId: 'center',
                        id: 'south-road',
                        profile: sourceProfile,
                        startNodeId: 'south',
                    },
                    {
                        endNodeId: 'west',
                        id: 'west-road',
                        profile: targetProfile,
                        startNodeId: 'center',
                    },
                    {
                        endNodeId: 'center',
                        id: 'east-road',
                        profile: targetProfile,
                        startNodeId: 'east',
                    },
                ],
            });
            const targetLaneCount: number = graph.lanes.filter((lane) =>
                lane.id.startsWith('west-road:forward:'),
            ).length;
            const leftTurn: LaneConnection | undefined = graph.connections.find(
                (connection) =>
                    connection.sourceLaneId.startsWith('south-road') &&
                    connection.movement === 'left',
            );
            const rightTurn: LaneConnection | undefined =
                graph.connections.find(
                    (connection) =>
                        connection.sourceLaneId.startsWith('south-road') &&
                        connection.movement === 'right',
                );

            // Index 0 is the rightmost lane of a road in its travel direction.
            expect(
                leftTurn?.targetLaneId.endsWith(`:${targetLaneCount - 1}`),
            ).toBe(true);
            expect(rightTurn?.targetLaneId.endsWith(':0')).toBe(true);
        },
    );

    it('creates right and left turns at a T-intersection', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
            ]),
        );

        expectConnection(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
            'straight',
        );
        expectConnection(
            graph,
            'west-road:forward:0',
            'north-road:forward:0',
            'right',
        );
        expectConnection(
            graph,
            'east-road:backward:0',
            'north-road:forward:0',
            'left',
        );
    });

    it('never connects an incoming lane to the visually nearest oncoming lane', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
            ]),
        );

        expectConnection(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
            'straight',
        );
        expectConnectionToBeAbsent(
            graph,
            'west-road:forward:0',
            'east-road:backward:0',
        );
        expectConnectionsUseSharedNodeAndTravelDirection(graph);
    });

    it('maps one-way roads into two-way roads without entering oncoming traffic', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment(
                    'west-road',
                    'west',
                    'center',
                    'one-way-two-lane',
                ),
                createSegment('east-road', 'center', 'east', 'two-lane'),
            ]),
        );

        expectConnection(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
            'straight',
        );
        expectConnection(
            graph,
            'west-road:forward:1',
            'east-road:forward:0',
            'straight',
        );
        expect(
            graph.connections.every(
                (connection: LaneConnection) =>
                    connection.targetLaneId === 'east-road:forward:0',
            ),
        ).toBe(true);
    });

    it('maps two-way roads into one-way roads only when the direction is outbound', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment('west-road', 'west', 'center', 'two-lane'),
                createSegment(
                    'east-road',
                    'center',
                    'east',
                    'one-way-two-lane',
                ),
            ]),
        );

        // Both lanes of the wider road begin here.
        expect(graph.connections).toHaveLength(2);
        for (const targetLaneId of [
            'east-road:forward:0',
            'east-road:forward:1',
        ]) {
            expectConnection(
                graph,
                'west-road:forward:0',
                targetLaneId,
                'straight',
            );
        }
    });

    it('uses deterministic lane-index mapping for mixed-width roads', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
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

        expect(graph.connections).toHaveLength(5);
        expectConnection(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
            'straight',
        );
        expectConnection(
            graph,
            'west-road:forward:3',
            'east-road:forward:0',
            'straight',
        );
        expectConnection(
            graph,
            'west-road:forward:0',
            'north-road:forward:0',
            'right',
        );
        expectConnectionToBeAbsent(
            graph,
            'west-road:forward:3',
            'north-road:forward:1',
        );
    });

    it('classifies a curved-road endpoint by its tangent rather than endpoint chord', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCurvedNetwork([
                createSegment('west-curve', 'west', 'center', 'two-lane', {
                    x: -2,
                    z: 0,
                }),
                createSegment('east-road', 'center', 'east'),
            ]),
        );

        expectConnection(
            graph,
            'west-curve:forward:0',
            'east-road:forward:0',
            'straight',
        );
    });

    it('classifies curved-to-curved endpoint connections by their tangents', () => {
        const graph: LaneGraph = buildLaneGraph(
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

        expectConnection(
            graph,
            'west-curve:forward:0',
            'north-curve:forward:0',
            'right',
        );
    });

    it('connects lanes when road segments were constructed in reverse order', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment('west-road', 'center', 'west'),
                createSegment('east-road', 'east', 'center'),
            ]),
        );

        expectConnection(
            graph,
            'west-road:backward:0',
            'east-road:backward:0',
            'straight',
        );
    });

    it('excludes U-turns and leaves dead ends without fake connections', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([createSegment('west-road', 'west', 'center')]),
        );

        expect(graph.connections).toEqual([]);
        expect(graph.lanes.every(hasNoLaneConnections)).toBe(true);
    });

    it('orders stable connection IDs independently of road input collection order', () => {
        const segments: readonly RoadSegment[] = [
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
            createSegment('north-road', 'center', 'north'),
            createSegment('south-road', 'center', 'south'),
        ];
        const orderedGraph: LaneGraph = buildLaneGraph(
            createCrossNetwork(segments),
        );
        const reversedGraph: LaneGraph = buildLaneGraph(
            createCrossNetwork([...segments].reverse()),
        );

        expect(reversedGraph.connections).toEqual(orderedGraph.connections);
        expect(reversedGraph.lanes).toEqual(orderedGraph.lanes);
    });

    it('keeps lane and connection metadata symmetric', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment('west-road', 'west', 'center', 'four-lane'),
                createSegment('east-road', 'center', 'east', 'four-lane'),
                createSegment('north-road', 'center', 'north', 'four-lane'),
                createSegment('south-road', 'center', 'south', 'four-lane'),
            ]),
        );

        expectConnectionsUseSharedNodeAndTravelDirection(graph);

        for (const connection of graph.connections) {
            const sourceLane: Lane = findLane(graph, connection.sourceLaneId);
            const targetLane: Lane = findLane(graph, connection.targetLaneId);

            expect(sourceLane.connectivity.outgoingLaneIds).toContain(
                targetLane.id,
            );
            expect(targetLane.connectivity.incomingLaneIds).toContain(
                sourceLane.id,
            );
        }
    });

    it('returns frozen connection and lane connectivity data', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
            ]),
        );
        const connection: LaneConnection = graph.connections[0];
        const lane: Lane = findLane(graph, connection.sourceLaneId);

        expect(Object.isFrozen(graph.connections)).toBe(true);
        expect(Object.isFrozen(connection)).toBe(true);
        expect(Object.isFrozen(lane.connectivity)).toBe(true);
        expect(Object.isFrozen(lane.connectivity.outgoingLaneIds)).toBe(true);
    });

    it('rebuilds connectivity after automatic segment splitting and removal', () => {
        const horizontalRoad: AddedRoadSegment = expectAddSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
        );
        const intersection: InsertedRoadSegment = expectInsertSuccess(
            insertRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
            ),
        );
        const splitGraph: LaneGraph = buildLaneGraph(intersection.network);
        const removableRoad: AddedRoadSegment = expectAddSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: 0, z: 0 }, null, {
                x: 2,
                z: 0,
            }),
        );
        const removal: RemoveRoadSectionResult = removeRoadSection(
            removableRoad.network,
            removableRoad.segment.id,
            { x: 1, z: 0 },
        );

        expect(splitGraph.connections.length).toBeGreaterThan(0);
        expect(removal.success).toBe(true);

        if (!removal.success) {
            throw new Error(
                `Expected road removal to succeed, got ${removal.error}`,
            );
        }

        expect(buildLaneGraph(removal.network).connections).toEqual([]);
    });
});

describe('lane connectivity with road editor history', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            undoStack: [],
            redoStack: [],
            draft: null,
            isRoadToolActive: false,
            isRoadRemovalToolActive: false,
            isRoadMagnetEnabled: true,
            isAngleSnapEnabled: true,
            selectedRoadShape: 'straight',
            selectedRoadProfile: 'two-lane',
            hoveredRoadConnection: null,
            hoveredRoadSegment: null,
        });
    });

    it('rebuilds connectivity after undo and redo', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadTool('two-lane', 'straight');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 20, z: 0 });

        expect(
            buildLaneGraph(useRoadEditorStore.getState().network).connections,
        ).toHaveLength(2);

        roadEditor.undo();

        expect(
            buildLaneGraph(useRoadEditorStore.getState().network).connections,
        ).toEqual([]);

        roadEditor.redo();

        expect(
            buildLaneGraph(useRoadEditorStore.getState().network).connections,
        ).toHaveLength(2);
    });
});

function createCrossNetwork(segments: readonly RoadSegment[]): RoadNetwork {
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

function expectConnection(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
    movement: LaneMovementType,
): void {
    expect(findConnection(graph, sourceLaneId, targetLaneId)?.movement).toBe(
        movement,
    );
}

function expectConnectionToBeAbsent(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): void {
    expect(findConnection(graph, sourceLaneId, targetLaneId)).toBeUndefined();
}

function findConnection(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): LaneConnection | undefined {
    return graph.connections.find(
        (connection: LaneConnection) =>
            connection.sourceLaneId === sourceLaneId &&
            connection.targetLaneId === targetLaneId,
    );
}

function findLane(graph: LaneGraph, laneId: string): Lane {
    const lane: Lane | undefined = graph.lanes.find(
        (candidate: Lane) => candidate.id === laneId,
    );

    if (lane === undefined) {
        throw new Error(`Expected lane ${laneId} to exist`);
    }

    return lane;
}

function expectConnectionsUseSharedNodeAndTravelDirection(
    graph: LaneGraph,
): void {
    for (const connection of graph.connections) {
        const sourceLane: Lane = findLane(graph, connection.sourceLaneId);
        const targetLane: Lane = findLane(graph, connection.targetLaneId);

        expect(sourceLane.id).not.toBe(targetLane.id);
        expect(sourceLane.segmentId).not.toBe(targetLane.segmentId);
        expect(sourceLane.endNodeId).toBe(connection.nodeId);
        expect(targetLane.startNodeId).toBe(connection.nodeId);
    }
}

function hasNoLaneConnections(lane: Lane): boolean {
    return (
        lane.connectivity.incomingLaneIds.length === 0 &&
        lane.connectivity.outgoingLaneIds.length === 0
    );
}

function expectAddSuccess(result: AddRoadSegmentResult): AddedRoadSegment {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(
            `Expected road insertion to succeed, got ${result.error}`,
        );
    }

    return result;
}

function expectInsertSuccess(
    result: InsertRoadSegmentResult,
): InsertedRoadSegment {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(
            `Expected road insertion to succeed, got ${result.error}`,
        );
    }

    return result;
}
