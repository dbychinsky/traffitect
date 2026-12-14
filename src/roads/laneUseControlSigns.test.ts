import { describe, expect, it } from 'vitest';
import {
    CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK,
    MIXED_WIDTH_T_JUNCTION_NETWORK,
    PERPENDICULAR_T_JUNCTION_NETWORK,
} from '#/roads/junctionRounding.fixture';
import {
    hideLaneUseControlSigns,
    pruneRoadMarkingConfiguration,
    restoreAutomaticLaneUseControlSigns,
} from '#/roads/markings/roadMarkingConfiguration';
import { insertRoadSegment } from '#/roads/network';
import { buildLaneUseControlSigns } from '#/roads/laneUseControlSigns';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import { getLaneEndTangent } from '#/traffic/lanes/laneTangents';
import {
    getLaneUseSignClearanceRadius,
    getPedestrianSignClearanceRadius,
} from '#/roads/trafficSignDimensions';

describe('automatic lane-use control signs', () => {
    it('builds advance signs in driver lane order from effective connections', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const resolution = buildLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            graph,
        );
        const sign = resolution.signs.find(
            (candidate) =>
                candidate.type === 'r3-8' &&
                candidate.nodeId === 'junction' &&
                candidate.segmentId === 'main-west',
        );

        expect(sign).toBeDefined();
        expect(sign?.lanes).toHaveLength(2);
        expect(sign?.lanes).toEqual(
            [...graph.lanes]
                .filter(
                    (lane) =>
                        lane.endNodeId === 'junction' &&
                        lane.segmentId === 'main-west',
                )
                .sort((first, second) => second.index - first.index)
                .map((lane) =>
                    [
                        ...new Set(
                            graph.connections
                                .filter(
                                    (connection) =>
                                        connection.sourceLaneId === lane.id,
                                )
                                .map((connection) => connection.movement),
                        ),
                    ].sort(
                        (first, second) =>
                            ['left', 'straight', 'right'].indexOf(first) -
                            ['left', 'straight', 'right'].indexOf(second),
                    ),
                ),
        );
        expect(resolution.signs.map((candidate) => candidate.id)).toEqual(
            expect.arrayContaining([`lane-use:junction:main-west:r3-8`]),
        );
    });

    it('supports curved approach geometry without changing movement content', () => {
        const resolution = buildLaneUseControlSigns(
            CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK,
            buildLaneGraph(CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK),
        );

        expect(resolution.signs.length).toBeGreaterThan(0);
        expect(
            resolution.signs.every(
                (sign) =>
                    Number.isFinite(sign.position.x) &&
                    Number.isFinite(sign.position.z) &&
                    Number.isFinite(sign.headingRadians),
            ),
        ).toBe(true);
    });

    it('uses an R3-7 for a two-lane approach with one exclusive turn lane', () => {
        const network = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            markingConfiguration: {
                crosswalks: [],
                laneMovements: [
                    {
                        allowedMovements: ['right'] as const,
                        arrowVisibility: 'visible' as const,
                        direction: 'forward' as const,
                        laneIndex: 0,
                        mode: 'custom' as const,
                        nodeId: 'junction',
                        segmentId: 'main-west',
                    },
                    {
                        allowedMovements: ['straight'] as const,
                        arrowVisibility: 'visible' as const,
                        direction: 'forward' as const,
                        laneIndex: 1,
                        mode: 'custom' as const,
                        nodeId: 'junction',
                        segmentId: 'main-west',
                    },
                ],
            },
        };
        const resolution = buildLaneUseControlSigns(
            network,
            buildLaneGraph(network),
        );
        const approachSigns = resolution.signs.filter(
            (sign) =>
                sign.nodeId === 'junction' && sign.segmentId === 'main-west',
        );

        expect(approachSigns.map((sign) => sign.type)).toEqual(['r3-7-right']);
        expect(approachSigns[0]?.lanes).toEqual([['right']]);
    });

    it('generates the left-lane R3-7 on the left roadside', () => {
        const baseGraph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const approachLanes = baseGraph.lanes.filter(
            (lane) =>
                lane.endNodeId === 'junction' && lane.segmentId === 'main-east',
        );
        const orderedLanes = [...approachLanes].sort(
            (first, second) =>
                getRightmostPosition(second) - getRightmostPosition(first),
        );
        const rightmostLane = orderedLanes[0];
        const leftmostLane = orderedLanes.at(-1);
        const template = baseGraph.connections[0];
        if (
            rightmostLane === undefined ||
            leftmostLane === undefined ||
            template === undefined
        ) {
            throw new Error(
                'Expected a two-lane approach and graph connection.',
            );
        }
        const graph: LaneGraph = {
            ...baseGraph,
            lanes: approachLanes,
            connections: [
                {
                    ...template,
                    id: 'test:rightmost-straight',
                    movement: 'straight',
                    sourceLaneId: rightmostLane.id,
                },
                {
                    ...template,
                    id: 'test:leftmost-left',
                    movement: 'left',
                    sourceLaneId: leftmostLane.id,
                },
            ],
        };
        const resolution = buildLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            graph,
        );
        const sign = resolution.signs.find(
            (candidate) =>
                candidate.nodeId === 'junction' &&
                candidate.segmentId === 'main-east',
        );

        expect(sign?.type).toBe('r3-7-left');
        expect(sign?.lanes).toEqual([['left']]);
    });

    it('places signs beside the roadway instead of beyond the sidewalk', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const withoutSidewalk = buildLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            graph,
        ).signs.find(
            (sign) =>
                sign.nodeId === 'junction' && sign.segmentId === 'main-west',
        );
        const besideSidewalk = buildLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            graph,
            { obstaclePositions: [], sidewalkWidth: 0.325 },
        ).signs.find(
            (sign) =>
                sign.nodeId === 'junction' && sign.segmentId === 'main-west',
        );

        expect(withoutSidewalk).toBeDefined();
        expect(besideSidewalk).toBeDefined();
        if (withoutSidewalk === undefined || besideSidewalk === undefined) {
            throw new Error('Expected signs on both roadside treatments.');
        }
        expect(
            Math.hypot(
                besideSidewalk.position.x - withoutSidewalk.position.x,
                besideSidewalk.position.z - withoutSidewalk.position.z,
            ),
        ).toBeCloseTo(0.325 / 2);
    });

    it('does not generate a sign for an approach with unavailable movements', () => {
        const graph = buildLaneGraph({
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            markingConfiguration: {
                crosswalks: [],
                laneMovements: [
                    {
                        arrowVisibility: 'visible',
                        direction: 'forward',
                        laneIndex: 0,
                        mode: 'explicit',
                        nodeId: 'junction',
                        segmentId: 'main-west',
                        destinations: [],
                    },
                ],
            },
        });
        const resolution = buildLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            graph,
        );

        expect(
            resolution.signs.some(
                (sign) =>
                    sign.nodeId === 'junction' &&
                    sign.segmentId === 'main-west',
            ),
        ).toBe(false);
    });

    it('updates generated content when effective lane connections change', () => {
        const before = buildLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
        ).signs.find(
            (sign) =>
                sign.nodeId === 'junction' && sign.segmentId === 'main-west',
        );
        const changedNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            markingConfiguration: {
                crosswalks: [],
                laneMovements: [
                    {
                        allowedMovements: ['straight'] as const,
                        arrowVisibility: 'visible' as const,
                        direction: 'forward' as const,
                        laneIndex: 0,
                        mode: 'custom' as const,
                        nodeId: 'junction',
                        segmentId: 'main-west',
                    },
                    {
                        allowedMovements: ['straight'] as const,
                        arrowVisibility: 'visible' as const,
                        direction: 'forward' as const,
                        laneIndex: 1,
                        mode: 'custom' as const,
                        nodeId: 'junction',
                        segmentId: 'main-west',
                    },
                ],
            },
        };
        const after = buildLaneUseControlSigns(
            changedNetwork,
            buildLaneGraph(changedNetwork),
        ).signs.find(
            (sign) =>
                sign.nodeId === 'junction' && sign.segmentId === 'main-west',
        );

        expect(before).toBeDefined();
        expect(after).toBeUndefined();
    });

    it('searches farther along the approach when a roadside sign position is occupied', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const unblocked = buildLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            graph,
        );
        const blocked = buildLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            graph,
            {
                obstaclePositions: unblocked.signs.map((sign) => sign.position),
                sidewalkWidth: 0,
            },
        );
        const blockedWithReversedGraph = buildLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            { ...graph, lanes: [...graph.lanes].reverse() },
            {
                obstaclePositions: unblocked.signs.map((sign) => sign.position),
                sidewalkWidth: 0,
            },
        );
        const shortNetwork = {
            ...MIXED_WIDTH_T_JUNCTION_NETWORK,
            nodes: MIXED_WIDTH_T_JUNCTION_NETWORK.nodes.map((node) =>
                node.id === 'west' ? { ...node, point: { x: -3, z: 0 } } : node,
            ),
        };
        const short = buildLaneUseControlSigns(
            shortNetwork,
            buildLaneGraph(shortNetwork),
        );

        expect(blocked.signs).toHaveLength(unblocked.signs.length);
        expect(blockedWithReversedGraph).toEqual(blocked);
        expect(
            blocked.signs.map(({ id, type, lanes }) => ({ id, type, lanes })),
        ).toEqual(
            unblocked.signs.map(({ id, type, lanes }) => ({
                id,
                type,
                lanes,
            })),
        );
        for (const sign of blocked.signs) {
            const clearance: number =
                getLaneUseSignClearanceRadius(sign.type, sign.lanes.length) +
                getPedestrianSignClearanceRadius();
            expect(
                unblocked.signs.every(
                    (obstacle) =>
                        Math.hypot(
                            sign.position.x - obstacle.position.x,
                            sign.position.z - obstacle.position.z,
                        ) >= clearance,
                ),
            ).toBe(true);
        }
        expect(
            short.diagnostics.some(
                (diagnostic) => diagnostic.reason === 'approach-too-short',
            ),
        ).toBe(true);
    });

    it('stores only a hidden presentation override and restores automatic mode', () => {
        const approach = { nodeId: 'junction', segmentId: 'main-west' };
        const hidden = hideLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            approach,
        );

        expect(hidden?.markingConfiguration?.laneUseControlSigns).toEqual([
            { ...approach, mode: 'hidden' },
        ]);
        if (hidden === null) {
            throw new Error('Expected a valid approach override.');
        }
        expect(
            pruneRoadMarkingConfiguration(hidden)?.laneUseControlSigns,
        ).toEqual([{ ...approach, mode: 'hidden' }]);
        expect(
            restoreAutomaticLaneUseControlSigns(hidden, approach)
                .markingConfiguration?.laneUseControlSigns,
        ).toBeUndefined();
        expect(buildLaneGraph(hidden)).toEqual(
            buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
        );
    });

    it('prunes a hidden override that targets the outgoing end of a one-way road', () => {
        const network = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            segments: PERPENDICULAR_T_JUNCTION_NETWORK.segments.map(
                (segment) =>
                    segment.id === 'main-west'
                        ? { ...segment, profile: 'one-way-two-lane' as const }
                        : segment,
            ),
            markingConfiguration: {
                crosswalks: [],
                laneUseControlSigns: [
                    {
                        mode: 'hidden' as const,
                        nodeId: 'west',
                        segmentId: 'main-west',
                    },
                ],
            },
        };

        expect(
            pruneRoadMarkingConfiguration(network)?.laneUseControlSigns,
        ).toBeUndefined();
    });

    it('remaps the hidden override when the owning approach is split', () => {
        const hidden = hideLaneUseControlSigns(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            { nodeId: 'junction', segmentId: 'main-west' },
        );
        if (hidden === null) {
            throw new Error('Expected a valid approach override.');
        }
        const split = insertRoadSegment(
            hidden,
            null,
            { x: -6, z: -6 },
            null,
            { x: -6, z: 6 },
            'two-lane',
        );
        if (!split.success) {
            throw new Error(split.error);
        }
        const junctionSegment = split.network.segments.find(
            (segment) =>
                segment.id !== 'main-east' &&
                segment.id !== 'side-north' &&
                (segment.startNodeId === 'junction' ||
                    segment.endNodeId === 'junction'),
        );

        expect(junctionSegment).toBeDefined();
        expect(split.network.markingConfiguration?.laneUseControlSigns).toEqual(
            [
                {
                    mode: 'hidden',
                    nodeId: 'junction',
                    segmentId: junctionSegment?.id,
                },
            ],
        );
    });
});

function getRightmostPosition(lane: Lane): number {
    const tangent = getLaneEndTangent(lane);
    const endpoint = lane.centerline.at(-1);
    if (tangent === null || endpoint === undefined) {
        return Number.NEGATIVE_INFINITY;
    }
    return endpoint.x * -tangent.z + endpoint.z * tangent.x;
}
