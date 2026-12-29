import { beforeEach, describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    calculatePathOffsetPoint,
    createRoadRenderLayout,
    findFirstVehiclePavementViolation,
    getRoadWidth,
    isVehiclePathWithinPavement,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '#/roads/roadGeometry';
import {
    addCurvedRoadSegment,
    addRoadSegment,
    createRoadNetwork,
    insertCurvedRoadSegment,
    insertRoadSegment,
    removeRoadSection,
    type AddRoadSegmentResult,
    type InsertCurvedRoadSegmentResult,
    type InsertRoadSegmentResult,
    type RoadNetwork,
    type RemoveRoadSectionResult,
} from '#/roads/network';
import { ACUTE_EDITOR_JUNCTION_NETWORK } from '#/roads/acuteJunction.fixture';
import {
    useRoadEditorStore,
    type RoadEditorState,
} from '#/state/roadEditorStore';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
    type LaneConnectionTrajectory,
} from '#/traffic/lanes/laneGraph';
import {
    resolveLaneConnectionTrajectories,
    type ResolvedLaneConnectionTrajectories,
} from '#/traffic/lanes/laneTrajectories';
import {
    LARGEST_PASSENGER_CAR_DIMENSIONS,
    VEHICLE_TYPES,
} from '#/traffic/vehicles/vehicleTypes';

const START_POINT: RoadPoint = { x: 0, z: 0 };
const END_POINT: RoadPoint = { x: 10, z: 0 };
const LANE_WIDTH: number = 0.625;

describe('buildLaneGraph', () => {
    it('shares one graph between calls for the same network object', () => {
        const network: RoadNetwork = createSingleRoad('two-lane');
        const replacement: RoadNetwork = { ...network };

        expect(buildLaneGraph(network)).toBe(buildLaneGraph(network));
        expect(buildLaneGraph(replacement)).not.toBe(buildLaneGraph(network));
    });

    it.each([
        ['one-way-one-lane', 1, 1, 0],
        ['one-way-two-lane', 2, 2, 0],
        ['one-way-four-lane', 4, 4, 0],
        ['two-lane', 2, 1, 1],
        ['four-lane', 4, 2, 2],
    ] as const)(
        'creates the expected lanes for %s',
        (
            profile: RoadProfile,
            laneCount: number,
            forwardLaneCount: number,
            backwardLaneCount: number,
        ) => {
            const network: RoadNetwork = createSingleRoad(profile);
            const graph: LaneGraph = buildLaneGraph(network);

            expect(graph.lanes).toHaveLength(laneCount);
            expect(getLanes(graph, 'forward')).toHaveLength(forwardLaneCount);
            expect(getLanes(graph, 'backward')).toHaveLength(backwardLaneCount);
            expect(
                graph.lanes.every((lane: Lane) => lane.width === LANE_WIDTH),
            ).toBe(true);
        },
    );

    it('orders lanes from the right relative to their travel direction', () => {
        const graph: LaneGraph = buildLaneGraph(createSingleRoad('four-lane'));
        const forwardLanes: readonly Lane[] = getLanes(graph, 'forward');
        const backwardLanes: readonly Lane[] = getLanes(graph, 'backward');

        expect(forwardLanes.map(getStartZ)).toEqual([0.9375, 0.3125]);
        expect(backwardLanes.map(getStartZ)).toEqual([-0.9375, -0.3125]);
    });

    it('orients forward and backward lanes between the correct nodes', () => {
        const graph: LaneGraph = buildLaneGraph(createSingleRoad('two-lane'));
        const forwardLane: Lane = getLanes(graph, 'forward')[0];
        const backwardLane: Lane = getLanes(graph, 'backward')[0];

        expect(forwardLane.startNodeId).toBe('node-1');
        expect(forwardLane.endNodeId).toBe('node-2');
        expect(backwardLane.startNodeId).toBe('node-2');
        expect(backwardLane.endNodeId).toBe('node-1');
        expect(forwardLane.centerline[0].x).toBeLessThan(
            forwardLane.centerline.at(-1)!.x,
        );
        expect(backwardLane.centerline[0].x).toBeGreaterThan(
            backwardLane.centerline.at(-1)!.x,
        );
    });

    it('creates straight centerlines at deterministic lane offsets', () => {
        const graph: LaneGraph = buildLaneGraph(
            createSingleRoad('one-way-four-lane'),
        );

        expect(graph.lanes.map(getStartZ)).toEqual([
            0.9375, 0.3125, -0.3125, -0.9375,
        ]);
        expect(graph.lanes.every(hasStraightHorizontalCenterline)).toBe(true);
    });

    it('creates finite continuous centerlines for curved roads', () => {
        const result: AddRoadSegmentResult = addCurvedRoadSegment(
            createRoadNetwork(),
            null,
            START_POINT,
            { x: 5, z: 5 },
            null,
            END_POINT,
            'two-lane',
        );
        const network: RoadNetwork = expectAddSuccess(result).network;
        const graph: LaneGraph = buildLaneGraph(network);

        expect(graph.lanes).toHaveLength(2);
        expect(graph.lanes.every(hasFiniteContinuousCenterline)).toBe(true);
        expect(graph.lanes.map((lane: Lane) => lane.centerline)).toEqual(
            buildLaneGraph(network).lanes.map((lane: Lane) => lane.centerline),
        );
    });

    it('keeps lane endpoints on the rendered boundaries of curved junctions', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'a', point: { x: -8, z: 0 } },
                { id: 'j', point: { x: 0, z: 0 } },
                { id: 'b', point: { x: 6, z: -2 } },
            ],
            segments: [
                {
                    id: 'straight',
                    startNodeId: 'a',
                    endNodeId: 'j',
                    profile: 'two-lane',
                },
                {
                    id: 'curve',
                    startNodeId: 'j',
                    endNodeId: 'b',
                    profile: 'two-lane',
                    controlPoint: { x: 3, z: -1 },
                },
            ],
        };
        const graph: LaneGraph = buildLaneGraph(network);
        const layout: RoadRenderLayout = createRoadRenderLayout(network);
        const curveSection: RoadRenderSection = layout.sections.find(
            (section) => section.id === 'curve',
        )!;
        const straightSection: RoadRenderSection = layout.sections.find(
            (section) => section.id === 'straight',
        )!;
        const lane: Lane = graph.lanes.find(
            (candidate) => candidate.id === 'curve:backward:0',
        )!;
        const straightLane: Lane = graph.lanes.find(
            (candidate) => candidate.id === 'straight:forward:0',
        )!;
        const expectedEndpoint: RoadPoint = calculatePathOffsetPoint(
            curveSection.pathPoints,
            0,
            -LANE_WIDTH / 2,
        );
        const expectedStraightEndpoint: RoadPoint = calculatePathOffsetPoint(
            straightSection.pathPoints,
            straightSection.pathPoints.length - 1,
            LANE_WIDTH / 2,
        );

        expect(lane.centerline.at(-1)).toEqual(expectedEndpoint);
        expect(straightLane.centerline.at(-1)).toEqual(
            expectedStraightEndpoint,
        );
    });

    it('retains a conservative rejection when no sedan-safe path exists', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'west', point: { x: -10, z: 0 } },
                { id: 'center', point: { x: 0, z: 0 } },
                { id: 'east', point: { x: 0.1, z: -2.8 } },
            ],
            segments: [
                {
                    id: 'west-road',
                    startNodeId: 'west',
                    endNodeId: 'center',
                    profile: 'two-lane',
                },
                {
                    id: 'branch-road',
                    startNodeId: 'center',
                    endNodeId: 'east',
                    profile: 'two-lane',
                    controlPoint: { x: -1.2, z: 3 },
                },
            ],
        };
        const graph: LaneGraph = buildLaneGraph(network);
        const connectionId: string =
            'center:west-road:forward:0:branch-road:forward:0:right';
        const rawTrajectories: ResolvedLaneConnectionTrajectories =
            resolveLaneConnectionTrajectories(graph.lanes, graph.connections);
        const trajectory: LaneConnectionTrajectory | undefined =
            rawTrajectories.trajectories.find(
                (candidate) => candidate.connectionId === connectionId,
            );
        const layout: RoadRenderLayout = createRoadRenderLayout(network);

        expect(trajectory).toBeDefined();
        expect(
            isVehiclePathWithinPavement(
                layout,
                trajectory!.points,
                VEHICLE_TYPES.sedan.length,
                VEHICLE_TYPES.sedan.width,
            ),
        ).toBe(false);
        expect(graph.trajectoryIssues).toContainEqual({
            connectionId,
            reason: 'unsafe-vehicle-footprint',
        });
        expect(
            graph.trajectories.some(
                (candidate) => candidate.connectionId === connectionId,
            ),
        ).toBe(false);
    });

    it('replaces a connector that leaves junction pavement with a contained trajectory', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'center', point: { x: 0, z: 0 } },
                { id: 'east', point: { x: 1, z: 0 } },
                { id: 'north-east', point: { x: 0.7071, z: 0.7071 } },
                { id: 'west', point: { x: -1, z: 0 } },
            ],
            segments: [
                {
                    id: 'east-road',
                    startNodeId: 'east',
                    endNodeId: 'center',
                    profile: 'two-lane',
                },
                {
                    id: 'north-east-road',
                    startNodeId: 'north-east',
                    endNodeId: 'center',
                    profile: 'two-lane',
                },
                {
                    id: 'west-road',
                    startNodeId: 'west',
                    endNodeId: 'center',
                    profile: 'two-lane',
                },
            ],
        };
        const graph: LaneGraph = buildLaneGraph(network);
        const connectionId: string =
            'center:east-road:forward:0:north-east-road:backward:0:left';
        const rawTrajectories: ResolvedLaneConnectionTrajectories =
            resolveLaneConnectionTrajectories(graph.lanes, graph.connections);
        const rawTrajectory: LaneConnectionTrajectory | undefined =
            rawTrajectories.trajectories.find(
                (trajectory) => trajectory.connectionId === connectionId,
            );
        const layout: RoadRenderLayout = createRoadRenderLayout(network);

        expect(rawTrajectory).toBeDefined();
        expect(
            isVehiclePathWithinPavement(
                layout,
                rawTrajectory!.points,
                VEHICLE_TYPES.sedan.length,
                VEHICLE_TYPES.sedan.width,
            ),
        ).toBe(false);
        expect(graph.trajectoryIssues).not.toContainEqual({
            connectionId,
            reason: 'unsafe-vehicle-footprint',
        });

        const trajectory: LaneConnectionTrajectory | undefined =
            graph.trajectories.find(
                (candidate) => candidate.connectionId === connectionId,
            );

        expect(trajectory).toBeDefined();
        expect(trajectory!.points).not.toEqual(rawTrajectory!.points);
        expect(
            isVehiclePathWithinPavement(
                layout,
                trajectory!.points,
                LARGEST_PASSENGER_CAR_DIMENSIONS.length,
                LARGEST_PASSENGER_CAR_DIMENSIONS.width,
            ),
        ).toBe(true);
    });

    it('recovers sedan turns in the editor acute junction fixture', () => {
        const graph: LaneGraph = buildLaneGraph(ACUTE_EDITOR_JUNCTION_NETWORK);
        const rawTrajectories: ResolvedLaneConnectionTrajectories =
            resolveLaneConnectionTrajectories(graph.lanes, graph.connections);
        const layout: RoadRenderLayout = createRoadRenderLayout(
            ACUTE_EDITOR_JUNCTION_NETWORK,
        );
        const recoveredConnectionIds: readonly string[] = [
            'node-3:segment-3:backward:0:segment-2:forward:1:left',
            'node-5:segment-5:backward:0:segment-4:forward:1:left',
            'node-7:segment-7:backward:0:segment-6:forward:1:left',
        ];

        expect(graph.lanes).toHaveLength(22);
        expect(graph.connections).toHaveLength(24);
        expect(rawTrajectories.trajectories).toHaveLength(24);
        expect(graph.trajectories).toHaveLength(24);
        expect(graph.trajectoryIssues).toEqual([]);

        for (const connectionId of recoveredConnectionIds) {
            const trajectory: LaneConnectionTrajectory =
                graph.trajectories.find(
                    (candidate) => candidate.connectionId === connectionId,
                )!;

            expect(
                isVehiclePathWithinPavement(
                    layout,
                    trajectory.points,
                    VEHICLE_TYPES.hatchback.length,
                    VEHICLE_TYPES.hatchback.width,
                ),
            ).toBe(true);
            expect(
                isVehiclePathWithinPavement(
                    layout,
                    trajectory.points,
                    VEHICLE_TYPES.sedan.length,
                    VEHICLE_TYPES.sedan.width,
                ),
            ).toBe(true);
        }

        expect(
            graph.trajectories.every((trajectory) =>
                isVehiclePathWithinPavement(
                    layout,
                    trajectory.points,
                    VEHICLE_TYPES.sedan.length,
                    VEHICLE_TYPES.sedan.width,
                ),
            ),
        ).toBe(true);
    });

    it('aligns every junction lane endpoint with its trimmed road section', () => {
        const graph: LaneGraph = buildLaneGraph(ACUTE_EDITOR_JUNCTION_NETWORK);
        const layout: RoadRenderLayout = createRoadRenderLayout(
            ACUTE_EDITOR_JUNCTION_NETWORK,
        );

        for (const lane of graph.lanes) {
            const section: RoadRenderSection = layout.sections.find(
                (candidate) => candidate.id === lane.segmentId,
            )!;
            const endpointAtStart: RoadPoint =
                lane.direction === 'forward'
                    ? lane.centerline[0]
                    : lane.centerline.at(-1)!;
            const endpointAtEnd: RoadPoint =
                lane.direction === 'forward'
                    ? lane.centerline.at(-1)!
                    : lane.centerline[0];
            const profile: RoadProfile =
                ACUTE_EDITOR_JUNCTION_NETWORK.segments.find(
                    (segment) => segment.id === lane.segmentId,
                )!.profile;
            const totalLaneCount: number = Math.round(
                getRoadWidth(profile) / lane.width,
            );
            const rightmostOffset: number =
                getRoadWidth(profile) / 2 - lane.width / 2;
            const offset: number =
                lane.direction === 'forward'
                    ? rightmostOffset - lane.index * lane.width
                    : -(rightmostOffset - lane.index * lane.width);

            if (section.hasStartJunction) {
                expect(endpointAtStart).toEqual(
                    calculatePathOffsetPoint(section.pathPoints, 0, offset),
                );
            }

            if (section.hasEndJunction) {
                expect(endpointAtEnd).toEqual(
                    calculatePathOffsetPoint(
                        section.pathPoints,
                        section.pathPoints.length - 1,
                        offset,
                    ),
                );
            }

            expect(totalLaneCount).toBeGreaterThan(0);
        }
    });

    it('keeps every optimized editor trajectory inside Sedan pavement', () => {
        const graph: LaneGraph = buildLaneGraph(ACUTE_EDITOR_JUNCTION_NETWORK);
        const layout: RoadRenderLayout = createRoadRenderLayout(
            ACUTE_EDITOR_JUNCTION_NETWORK,
        );

        for (const trajectory of graph.trajectories) {
            if (trajectory.points.length < 2) {
                continue;
            }

            expect(
                findFirstVehiclePavementViolation(
                    layout,
                    trajectory.points,
                    VEHICLE_TYPES.sedan.length,
                    VEHICLE_TYPES.sedan.width,
                ),
            ).toBeNull();
        }
    });

    it('uses stable lane IDs regardless of road segment input order', () => {
        const firstRoad: Extract<
            AddRoadSegmentResult,
            { readonly success: true }
        > = expectAddSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                START_POINT,
                null,
                END_POINT,
                'two-lane',
            ),
        );
        const secondRoad: Extract<
            AddRoadSegmentResult,
            { readonly success: true }
        > = expectAddSuccess(
            addRoadSegment(
                firstRoad.network,
                null,
                { x: 20, z: 0 },
                null,
                { x: 30, z: 0 },
                'one-way-one-lane',
            ),
        );
        const reorderedNetwork: RoadNetwork = {
            ...secondRoad.network,
            segments: [...secondRoad.network.segments].reverse(),
        };

        expect(buildLaneGraph(reorderedNetwork).lanes.map(getLaneId)).toEqual(
            buildLaneGraph(secondRoad.network).lanes.map(getLaneId),
        );
    });

    it('connects compatible lanes across a shared road node', () => {
        const firstRoad: Extract<
            AddRoadSegmentResult,
            { readonly success: true }
        > = expectAddSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                START_POINT,
                null,
                END_POINT,
                'two-lane',
            ),
        );
        const network: RoadNetwork = expectAddSuccess(
            addRoadSegment(
                firstRoad.network,
                firstRoad.segment.endNodeId,
                END_POINT,
                null,
                { x: 20, z: 0 },
                'two-lane',
            ),
        ).network;
        const graph: LaneGraph = buildLaneGraph(network);

        expect(graph.lanes).toHaveLength(4);
        expect(graph.connections).toHaveLength(2);
    });

    it('reflects T and X intersection segment splits', () => {
        const horizontalRoad: Extract<
            AddRoadSegmentResult,
            { readonly success: true }
        > = expectAddSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
        );
        const tIntersection: Extract<
            InsertRoadSegmentResult,
            { readonly success: true }
        > = expectInsertSuccess(
            insertRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 0 },
            ),
        );
        const xIntersection: Extract<
            InsertRoadSegmentResult,
            { readonly success: true }
        > = expectInsertSuccess(
            insertRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
            ),
        );

        expect(buildLaneGraph(tIntersection.network).lanes).toHaveLength(6);
        expect(buildLaneGraph(xIntersection.network).lanes).toHaveLength(8);
    });

    it('reflects curved road segments split at intersections', () => {
        const verticalRoad: Extract<
            AddRoadSegmentResult,
            { readonly success: true }
        > = expectAddSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: 0, z: -5 }, null, {
                x: 0,
                z: 5,
            }),
        );
        const intersection: Extract<
            InsertCurvedRoadSegmentResult,
            { readonly success: true }
        > = expectCurvedInsertSuccess(
            insertCurvedRoadSegment(
                verticalRoad.network,
                null,
                { x: -5, z: -2 },
                { x: 0, z: 2 },
                null,
                { x: 5, z: -2 },
            ),
        );

        expect(intersection.network.segments).toHaveLength(4);
        expect(buildLaneGraph(intersection.network).lanes).toHaveLength(8);
    });

    it('preserves lane widths for mixed-width connected roads', () => {
        const firstRoad: Extract<
            AddRoadSegmentResult,
            { readonly success: true }
        > = expectAddSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                START_POINT,
                null,
                END_POINT,
                'one-way-four-lane',
            ),
        );
        const network: RoadNetwork = expectAddSuccess(
            addRoadSegment(
                firstRoad.network,
                firstRoad.segment.endNodeId,
                END_POINT,
                null,
                { x: 20, z: 0 },
                'two-lane',
            ),
        ).network;
        const graph: LaneGraph = buildLaneGraph(network);

        expect(graph.lanes).toHaveLength(6);
        expect(graph.lanes.map((lane: Lane) => lane.width)).toEqual([
            LANE_WIDTH,
            LANE_WIDTH,
            LANE_WIDTH,
            LANE_WIDTH,
            LANE_WIDTH,
            LANE_WIDTH,
        ]);
    });

    it('removes lanes when their parent road segment is removed', () => {
        const road: Extract<AddRoadSegmentResult, { readonly success: true }> =
            expectAddSuccess(
                addRoadSegment(
                    createRoadNetwork(),
                    null,
                    START_POINT,
                    null,
                    { x: 2, z: 0 },
                    'two-lane',
                ),
            );
        const removal: RemoveRoadSectionResult = removeRoadSection(
            road.network,
            road.segment.id,
            {
                x: 1,
                z: 0,
            },
        );

        expect(removal.success).toBe(true);

        if (!removal.success) {
            throw new Error(
                `Expected road removal to succeed, got ${removal.error}`,
            );
        }

        expect(buildLaneGraph(removal.network).lanes).toHaveLength(0);
    });

    it('skips missing, non-finite, and zero-length geometry without mutation', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'node-a', point: { x: 0, z: 0 } },
                { id: 'node-b', point: { x: 0, z: 0 } },
                { id: 'node-c', point: { x: Number.NaN, z: 1 } },
            ],
            segments: [
                {
                    id: 'segment-zero-length',
                    startNodeId: 'node-a',
                    endNodeId: 'node-b',
                    profile: 'two-lane',
                },
                {
                    id: 'segment-non-finite',
                    startNodeId: 'node-a',
                    endNodeId: 'node-c',
                    profile: 'two-lane',
                },
                {
                    id: 'segment-missing-node',
                    startNodeId: 'node-a',
                    endNodeId: 'node-missing',
                    profile: 'two-lane',
                },
            ],
        };
        const nodesBeforeBuild: readonly RoadPoint[] = network.nodes.map(
            (node) => ({ ...node.point }),
        );
        const segmentsBeforeBuild: readonly string[] = network.segments.map(
            (segment) => segment.id,
        );

        const graph: LaneGraph = buildLaneGraph(network);

        expect(graph.lanes).toEqual([]);
        expect(network.nodes.map((node) => node.point)).toEqual(
            nodesBeforeBuild,
        );
        expect(network.segments.map((segment) => segment.id)).toEqual(
            segmentsBeforeBuild,
        );
    });

    it('returns frozen lane graph data', () => {
        const graph: LaneGraph = buildLaneGraph(createSingleRoad('two-lane'));

        expect(Object.isFrozen(graph)).toBe(true);
        expect(Object.isFrozen(graph.lanes)).toBe(true);
        expect(Object.isFrozen(graph.lanes[0])).toBe(true);
        expect(Object.isFrozen(graph.lanes[0].centerline)).toBe(true);
        expect(Object.isFrozen(graph.lanes[0].centerline[0])).toBe(true);
    });
});

describe('lane graph with road editor history', () => {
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

    it('rebuilds lanes from the road network after undo and redo', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadTool('one-way-two-lane', 'straight');
        roadEditor.placeRoadPoint(START_POINT);
        roadEditor.placeRoadPoint(END_POINT);

        expect(
            buildLaneGraph(useRoadEditorStore.getState().network).lanes,
        ).toHaveLength(2);

        roadEditor.undo();

        expect(
            buildLaneGraph(useRoadEditorStore.getState().network).lanes,
        ).toHaveLength(0);

        roadEditor.redo();

        expect(
            buildLaneGraph(useRoadEditorStore.getState().network).lanes,
        ).toHaveLength(2);
    });
});

function createSingleRoad(profile: RoadProfile): RoadNetwork {
    return expectAddSuccess(
        addRoadSegment(
            createRoadNetwork(),
            null,
            START_POINT,
            null,
            END_POINT,
            profile,
        ),
    ).network;
}

function getLanes(
    graph: LaneGraph,
    direction: Lane['direction'],
): readonly Lane[] {
    return graph.lanes.filter((lane: Lane) => lane.direction === direction);
}

function getStartZ(lane: Lane): number {
    return lane.centerline[0].z;
}

function getLaneId(lane: Lane): string {
    return lane.id;
}

function hasStraightHorizontalCenterline(lane: Lane): boolean {
    const startZ: number = lane.centerline[0].z;

    return lane.centerline.every((point: RoadPoint) => point.z === startZ);
}

function hasFiniteContinuousCenterline(lane: Lane): boolean {
    return lane.centerline.every(
        (point: RoadPoint, index: number) =>
            Number.isFinite(point.x) &&
            Number.isFinite(point.z) &&
            (index === 0 || hasFiniteStep(lane.centerline[index - 1], point)),
    );
}

function hasFiniteStep(from: RoadPoint, to: RoadPoint): boolean {
    const distance: number = Math.hypot(to.x - from.x, to.z - from.z);

    return distance > 0 && distance < 2;
}

function expectAddSuccess(
    result: AddRoadSegmentResult,
): Extract<AddRoadSegmentResult, { readonly success: true }> {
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
): Extract<InsertRoadSegmentResult, { readonly success: true }> {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(
            `Expected road insertion to succeed, got ${result.error}`,
        );
    }

    return result;
}

function expectCurvedInsertSuccess(
    result: InsertCurvedRoadSegmentResult,
): Extract<InsertCurvedRoadSegmentResult, { readonly success: true }> {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(
            `Expected road insertion to succeed, got ${result.error}`,
        );
    }

    return result;
}
