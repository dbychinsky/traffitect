import { beforeEach, describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    calculatePathOffsetPoint,
    createRoadRenderLayout,
    isVehiclePathWithinPavement,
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
} from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { buildLaneGraph, type Lane, type LaneGraph } from './laneGraph';
import { resolveLaneConnectionTrajectories } from './laneTrajectories';
import { VEHICLE_TYPES } from '../vehicles/vehicleTypes';

const START_POINT: RoadPoint = { x: 0, z: 0 };
const END_POINT: RoadPoint = { x: 10, z: 0 };
const LANE_WIDTH: number = 0.625;

describe('buildLaneGraph', () => {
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
        const layout = createRoadRenderLayout(network);
        const curveSection = layout.sections.find(
            (section) => section.id === 'curve',
        )!;
        const straightSection = layout.sections.find(
            (section) => section.id === 'straight',
        )!;
        const lane: Lane = graph.lanes.find(
            (candidate) => candidate.id === 'curve:backward:0',
        )!;
        const straightLane: Lane = graph.lanes.find(
            (candidate) => candidate.id === 'straight:forward:0',
        )!;
        const expectedEndpoint = calculatePathOffsetPoint(
            curveSection.pathPoints,
            0,
            -LANE_WIDTH / 2,
        );
        const expectedStraightEndpoint = calculatePathOffsetPoint(
            straightSection.pathPoints,
            straightSection.pathPoints.length - 1,
            LANE_WIDTH / 2,
        );

        expect(lane.centerline.at(-1)).toEqual(expectedEndpoint);
        expect(straightLane.centerline.at(-1)).toEqual(
            expectedStraightEndpoint,
        );
    });

    it('rejects an acute curved connector that cannot contain a sedan footprint', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'west', point: { x: -10, z: 0 } },
                { id: 'center', point: { x: 0, z: 0 } },
                { id: 'east', point: { x: 10, z: 0 } },
                { id: 'branch', point: { x: 0, z: 10 } },
            ],
            segments: [
                {
                    id: 'west-road',
                    startNodeId: 'west',
                    endNodeId: 'center',
                    profile: 'four-lane',
                },
                {
                    id: 'east-road',
                    startNodeId: 'center',
                    endNodeId: 'east',
                    profile: 'four-lane',
                },
                {
                    id: 'branch-road',
                    startNodeId: 'center',
                    endNodeId: 'branch',
                    profile: 'two-lane',
                    controlPoint: { x: 0, z: 4 },
                },
            ],
        };
        const graph: LaneGraph = buildLaneGraph(network);
        const connectionId: string =
            'center:branch-road:backward:0:west-road:backward:0:left';
        const rawTrajectories = resolveLaneConnectionTrajectories(
            graph.lanes,
            graph.connections,
        );
        const trajectory = rawTrajectories.trajectories.find(
            (candidate) => candidate.connectionId === connectionId,
        );
        const layout = createRoadRenderLayout(network);

        expect(trajectory).toBeDefined();
        expect(
            isVehiclePathWithinPavement(
                layout,
                trajectory!.points,
                VEHICLE_TYPES.hatchback.length,
                VEHICLE_TYPES.hatchback.width,
            ),
        ).toBe(true);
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
        const removal = removeRoadSection(road.network, road.segment.id, {
            x: 1,
            z: 0,
        });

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
        const roadEditor = useRoadEditorStore.getState();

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
