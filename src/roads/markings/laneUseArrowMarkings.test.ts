import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import type { LaneMovementConfiguration } from '#/traffic/lanes/laneMovementConfiguration';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { resolveLaneUseArrowMarkings } from '#/roads/markings/laneUseArrowMarkings';
import type { RoadMarking } from '#/roads/markings/roadMarkings';
import type { ResolvedTrafficControlMarking } from '#/roads/markings/trafficControlMarkings';
import { createLaneMovementOwnerLaneId } from '#/traffic/lanes/laneMovementConfiguration';
import {
    setLaneMovementEditorMovements,
    toggleLaneConnection,
} from '#/state/laneMovementEditing';

describe('lane-use arrow markings', () => {
    it('renders default arrows before a lane connector configuration exists', () => {
        const network: RoadNetwork = createCustomMovementNetwork(['left']);
        const graph: LaneGraph = buildLaneGraph(network);

        expect(
            resolveLaneUseArrowMarkings(
                graph,
                [],
                DEFAULT_ROAD_MARKING_STANDARD,
                [],
                [],
            ),
        ).toContainEqual(
            expect.objectContaining({
                id: 'lane-use-arrow:center:west-road:forward:0',
                symbol: { arrow: 'left', type: 'lane-use-arrow' },
            }),
        );
    });

    it('measures STOP-line clearance from the upstream paint edge', () => {
        const network: RoadNetwork = createCustomMovementNetwork(['left']);
        const graph: LaneGraph = buildLaneGraph(network);
        const getArrowJunctionEdge = (stopDistance: number): number => {
            const marking: RoadMarking | undefined =
                resolveLaneUseArrowMarkings(
                    graph,
                    network.markingConfiguration?.laneMovements ?? [],
                    DEFAULT_ROAD_MARKING_STANDARD,
                    [],
                    [createStopLine(2, stopDistance)],
                ).find(
                    (candidate) =>
                        candidate.id ===
                        'lane-use-arrow:center:west-road:forward:0',
                );
            if (marking?.kind !== 'pavement-symbol') {
                throw new Error('Expected a lane-use arrow.');
            }
            return Math.max(...marking.polygons.flat().map((point) => point.x));
        };

        expect(getArrowJunctionEdge(2) - getArrowJunctionEdge(2.4)).toBeCloseTo(
            0.4,
            6,
        );
    });

    it('keeps combined movement arrows inside their source lane width', () => {
        const network = createCustomMovementNetwork([
            'left',
            'straight',
            'right',
        ]);
        const graph = buildLaneGraph(network);
        const markings = resolveLaneUseArrowMarkings(
            graph,
            network.markingConfiguration?.laneMovements ?? [],
            DEFAULT_ROAD_MARKING_STANDARD,
            [],
            [],
        );

        for (const marking of markings) {
            const lane = graph.lanes.find((candidate) =>
                marking.id.endsWith(
                    createLaneMovementOwnerLaneId({
                        direction: candidate.direction,
                        laneIndex: candidate.index,
                        nodeId: 'center',
                        segmentId: candidate.segmentId,
                    }),
                ),
            );
            if (lane === undefined) {
                throw new Error('Expected each arrow to belong to a lane.');
            }
            const end = lane.centerline.at(-1);
            const previous = lane.centerline.at(-2);
            if (end === undefined || previous === undefined) {
                throw new Error('Expected a valid lane direction.');
            }
            const directionLength = Math.hypot(
                end.x - previous.x,
                end.z - previous.z,
            );
            const lateral = {
                x: -(end.z - previous.z) / directionLength,
                z: (end.x - previous.x) / directionLength,
            };
            const offsets = marking.polygons.flatMap((polygon) =>
                polygon.map(
                    (point) => point.x * lateral.x + point.z * lateral.z,
                ),
            );

            expect(
                Math.max(...offsets) - Math.min(...offsets),
            ).toBeLessThanOrEqual(lane.width * 0.5 + 0.000001);
            const longitudinal = { x: lateral.z, z: -lateral.x };
            const distances = marking.polygons.flatMap((polygon) =>
                polygon.map(
                    (point) =>
                        point.x * longitudinal.x + point.z * longitudinal.z,
                ),
            );
            expect(
                Math.max(...distances) - Math.min(...distances),
            ).toBeLessThanOrEqual(lane.width * 1.1 + 0.000001);
        }
    });

    it('keeps an explicitly hidden arrow hidden', () => {
        const network: RoadNetwork = createCustomMovementNetwork(['left']);
        const graph: LaneGraph = buildLaneGraph(network);
        const configurations = (
            network.markingConfiguration?.laneMovements ?? []
        ).map((configuration) => ({
            ...configuration,
            arrowVisibility: 'hidden' as const,
        }));

        const markings = resolveLaneUseArrowMarkings(
            graph,
            configurations,
            DEFAULT_ROAD_MARKING_STANDARD,
            [],
            [],
        );

        expect(markings).not.toContainEqual(
            expect.objectContaining({
                id: 'lane-use-arrow:center:west-road:forward:0',
            }),
        );
    });

    it('renders a supported visible effective movement combination', () => {
        const network: RoadNetwork = createCustomMovementNetwork(['left']);
        const graph: LaneGraph = buildLaneGraph(network);
        const configurations: readonly LaneMovementConfiguration[] =
            network.markingConfiguration?.laneMovements ?? [];

        expect(
            resolveLaneUseArrowMarkings(
                graph,
                configurations,
                DEFAULT_ROAD_MARKING_STANDARD,
                [],
                [],
            ).find(
                (marking) =>
                    marking.id === 'lane-use-arrow:center:west-road:forward:0',
            ),
        ).toMatchObject({
            kind: 'pavement-symbol',
            symbol: { arrow: 'left', type: 'lane-use-arrow' },
        });
    });

    it('renders the all-direction combination supported by the US profile', () => {
        const network: RoadNetwork = createCustomMovementNetwork([
            'left',
            'straight',
            'right',
        ]);
        const graph: LaneGraph = buildLaneGraph(network);

        expect(
            resolveLaneUseArrowMarkings(
                graph,
                network.markingConfiguration?.laneMovements ?? [],
                DEFAULT_ROAD_MARKING_STANDARD,
                [],
                [],
            ).find(
                (marking) =>
                    marking.id === 'lane-use-arrow:center:west-road:forward:0',
            ),
        ).toMatchObject({
            symbol: {
                arrow: 'through-left-right',
                type: 'lane-use-arrow',
            },
        });
    });

    it('updates the pavement arrow when a lane connection is toggled', () => {
        const configured: RoadNetwork = createCustomMovementNetwork(['left']);
        const graph: LaneGraph = buildLaneGraph(configured);
        const destination = (graph.candidateConnections ?? []).find(
            (connection) =>
                connection.sourceLaneId === 'west-road:forward:0' &&
                connection.movement === 'right' &&
                !graph.connections.some(
                    (candidate) => candidate.id === connection.id,
                ),
        );

        if (destination === undefined) {
            throw new Error('Expected an available right-turn connection.');
        }
        const lane = graph.lanes.find(
            (candidate) => candidate.id === destination.targetLaneId,
        );
        if (lane === undefined)
            throw new Error('Expected the destination lane.');

        const updated: RoadNetwork | null = toggleLaneConnection(
            configured,
            graph,
            {
                direction: 'forward',
                laneIndex: 0,
                nodeId: 'center',
                segmentId: 'west-road',
            },
            {
                direction: lane.direction,
                laneIndex: lane.index,
                segmentId: lane.segmentId,
            },
        );
        if (updated === null) throw new Error('Expected a valid lane edit.');
        const updatedGraph: LaneGraph = buildLaneGraph(updated);

        expect(
            updatedGraph.connections.some(
                (connection) => connection.id === destination.id,
            ),
        ).toBe(true);
        expect(
            resolveLaneUseArrowMarkings(
                updatedGraph,
                updated.markingConfiguration?.laneMovements ?? [],
                DEFAULT_ROAD_MARKING_STANDARD,
                [],
                [],
            ).find(
                (marking) =>
                    marking.id === 'lane-use-arrow:center:west-road:forward:0',
            ),
        ).toMatchObject({
            symbol: {
                arrow: 'left-right',
                type: 'lane-use-arrow',
            },
        });
    });
});

function createCustomMovementNetwork(
    allowedMovements: readonly ('left' | 'straight' | 'right')[],
): RoadNetwork {
    const network: RoadNetwork = {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 0, z: -10 } },
        ] satisfies readonly RoadNode[],
        segments: [
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
            createSegment('north-road', 'center', 'north'),
            createSegment('south-road', 'center', 'south'),
        ],
    };
    const graph: LaneGraph = buildLaneGraph(network);
    const configuredNetwork: RoadNetwork | null =
        setLaneMovementEditorMovements(
            network,
            graph,
            {
                direction: 'forward',
                laneIndex: 0,
                nodeId: 'center',
                segmentId: 'west-road',
            },
            allowedMovements,
        );

    if (configuredNetwork === null) {
        throw new Error(
            'Expected the lane movement configuration to be valid.',
        );
    }

    return configuredNetwork;
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return {
        endNodeId,
        id,
        profile: 'four-lane',
        startNodeId,
    };
}

function createStopLine(
    distanceFromJunction: number,
    stopDistance: number,
): ResolvedTrafficControlMarking {
    return {
        distanceFromJunction,
        marking: {
            color: 'white',
            id: 'stop-line:center:west-road',
            kind: 'stop-line',
            parent: { id: 'center|west-road', type: 'approach' },
            path: {
                endDistance: 1,
                points: [
                    { x: -distanceFromJunction, z: 0 },
                    { x: -distanceFromJunction, z: 1 },
                ],
                startDistance: 0,
            },
            role: 'traffic-control',
            width: 0.3,
        },
        nodeId: 'center',
        segmentId: 'west-road',
        source: 'automatic',
        stopDistance,
        type: 'stop-line',
    };
}
