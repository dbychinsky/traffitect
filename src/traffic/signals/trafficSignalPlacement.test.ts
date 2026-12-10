import { describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import {
    createAsymmetricTJunctionNetwork,
    createMixedFourWayNetwork,
    ASYMMETRIC_ROAD_PROFILES,
} from '#/roads/asymmetricNetwork.fixture';
import { reverseAsymmetricRoadProfile } from '#/roads/model';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import { getRoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import { buildPedestrianCrossingSignAssemblies } from '#/roads/pedestrianCrossingSigns';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { generateAutomaticSignalProgram } from '#/traffic/signals/trafficSignalProgram';
import { getDisplayedSignalIndication } from '#/traffic/signals/trafficSignalPresentation';
import { TrafficSignalRuntime } from '#/traffic/signals/trafficSignalRuntime';
import { createTrafficSignalPlacements } from '#/traffic/signals/trafficSignalPlacement';
import {
    SIGNAL_HEAD_HALF_HEIGHT,
    SIGNAL_HEAD_HEIGHT,
    SIGNAL_SUPPORT_HEIGHT,
} from '#/traffic/signals/trafficSignalPlacement';
import {
    LARGEST_PASSENGER_CAR_DIMENSIONS,
    VEHICLE_TYPES,
} from '#/traffic/vehicles/vehicleTypes';

describe('traffic signal placement', () => {
    it('clears generated pedestrian sign supports and crosswalk pavement', () => {
        const network = PERPENDICULAR_T_JUNCTION_NETWORK;
        const graph = buildLaneGraph(network);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) throw new Error('Expected signal program.');
        const layout = createRoadRenderLayout(network);
        const crosswalks = buildMapCrosswalks(
            network,
            layout,
            graph,
            getRoadMarkingStandard('US'),
        );
        const signs = buildPedestrianCrossingSignAssemblies(
            crosswalks,
            new Map(
                network.segments.map((segment) => [
                    segment.id,
                    segment.profile,
                ]),
            ),
            'US',
        );
        expect(crosswalks.length).toBeGreaterThan(0);
        expect(signs.length).toBeGreaterThan(0);
        const placements = createTrafficSignalPlacements(
            { ...network, trafficSignalControllers: [generated.controller] },
            graph,
            [],
            signs.map((sign) => sign.position),
        );
        const supports = placements.filter((item) => item.isSupportPrimary);
        expect(supports.some((item) => item.polePosition !== null)).toBe(true);
        for (const support of supports) {
            if (support.polePosition === null) continue;
            expect(
                doesCircleIntersectRenderedPavement(
                    layout,
                    support.polePosition,
                    0.018,
                ),
            ).toBe(false);
            for (const sign of signs) {
                expect(
                    Math.hypot(
                        support.polePosition.x - sign.position.x,
                        support.polePosition.z - sign.position.z,
                    ),
                ).toBeGreaterThanOrEqual(0.7);
            }
        }
    });

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'preserves roadside support when the %s segment is reversed',
        (profile) => {
            const original = {
                ...PERPENDICULAR_T_JUNCTION_NETWORK,
                segments: PERPENDICULAR_T_JUNCTION_NETWORK.segments.map(
                    (segment) =>
                        segment.id === 'main-west'
                            ? { ...segment, profile }
                            : segment,
                ),
            };
            const reversed = {
                ...original,
                segments: original.segments.map((segment) =>
                    segment.id === 'main-west'
                        ? {
                              ...segment,
                              startNodeId: segment.endNodeId,
                              endNodeId: segment.startNodeId,
                              profile: reverseAsymmetricRoadProfile(profile),
                          }
                        : segment,
                ),
            };
            const position = (network: typeof original) => {
                const graph = buildLaneGraph(network);
                const generated = generateAutomaticSignalProgram(
                    graph,
                    'junction',
                );
                if (!generated.success)
                    throw new Error('Expected signal program.');
                const placement = createTrafficSignalPlacements(
                    {
                        ...network,
                        trafficSignalControllers: [generated.controller],
                    },
                    graph,
                ).find(
                    (item) =>
                        item.isSupportPrimary &&
                        graph.connections.some(
                            (connection) =>
                                connection.id === item.connectionId &&
                                graph.lanes.some(
                                    (lane) =>
                                        lane.id === connection.sourceLaneId &&
                                        lane.segmentId === 'main-west',
                                ),
                        ),
                );
                if (placement?.polePosition == null)
                    throw new Error('Expected support.');
                return placement.polePosition;
            };
            const first = position(original);
            const second = position(reversed);
            expect(second.x).toBeCloseTo(first.x);
            expect(second.z).toBeCloseTo(first.z);
        },
    );

    it('places supports on curved asymmetric approaches with valid controllers', () => {
        const fixture = createAsymmetricTJunctionNetwork();
        const segment = fixture.segments[0];
        const network = {
            ...fixture,
            segments: fixture.segments.map((item) =>
                item.id === segment.id
                    ? { ...item, controlPoint: { x: -5, z: 1 } }
                    : item,
            ),
        };
        const junctionId = segment.endNodeId;
        const graph = buildLaneGraph(network);
        const generated = generateAutomaticSignalProgram(graph, junctionId);
        if (!generated.success)
            throw new Error(`Expected signal program: ${generated.error}.`);
        const placements = createTrafficSignalPlacements(
            { ...network, trafficSignalControllers: [generated.controller] },
            graph,
        );
        const support = placements.find(
            (placement) =>
                placement.isSupportPrimary &&
                graph.connections.some(
                    (connection) =>
                        connection.id === placement.connectionId &&
                        graph.lanes.some(
                            (lane) =>
                                lane.id === connection.sourceLaneId &&
                                lane.segmentId === segment.id,
                        ),
                ),
        );
        expect(support?.polePosition).not.toBeNull();
        if (support?.polePosition == null)
            throw new Error('Expected curved approach support.');
        expect(
            doesCircleIntersectRenderedPavement(
                createRoadRenderLayout(network),
                support.polePosition,
                0.018,
            ),
        ).toBe(false);
    });

    it.each([0, Math.PI / 3])(
        'keeps supports outside mixed asymmetric intersections rotated by %s',
        (angle) => {
            for (const fixture of [
                createAsymmetricTJunctionNetwork(),
                createMixedFourWayNetwork(),
            ]) {
                const rotate = (point: { x: number; z: number }) => ({
                    x: point.x * Math.cos(angle) - point.z * Math.sin(angle),
                    z: point.x * Math.sin(angle) + point.z * Math.cos(angle),
                });
                const network = {
                    ...fixture,
                    nodes: fixture.nodes.map((node) => ({
                        ...node,
                        point: rotate(node.point),
                    })),
                };
                const node = network.nodes.find(
                    (item) => Math.hypot(item.point.x, item.point.z) < 0.001,
                );
                if (node === undefined) throw new Error('Expected junction.');
                const graph = buildLaneGraph(network);
                const generated = generateAutomaticSignalProgram(
                    graph,
                    node.id,
                );
                if (!generated.success)
                    throw new Error(
                        `Expected signal program: ${generated.error}.`,
                    );
                const placements = createTrafficSignalPlacements(
                    {
                        ...network,
                        trafficSignalControllers: [generated.controller],
                    },
                    graph,
                );
                const supports = placements.filter(
                    (item) => item.isSupportPrimary,
                );
                expect(supports.length).toBeGreaterThan(1);
                for (const support of supports) {
                    if (support.polePosition === null) {
                        expect(support.supportDiagnostic).toBe(
                            'no-valid-support',
                        );
                    } else {
                        expect(
                            doesCircleIntersectRenderedPavement(
                                createRoadRenderLayout(network),
                                support.polePosition,
                                0.018,
                            ),
                        ).toBe(false);
                    }
                }
            }
        },
    );

    it.each([
        'two-lane',
        'four-lane',
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
        'asymmetric-1-forward-2-backward',
        'asymmetric-2-forward-1-backward',
        'asymmetric-2-forward-3-backward',
        'asymmetric-3-forward-2-backward',
    ] as const)('places supports outside pavement on %s', (profile) => {
        const network = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            segments: PERPENDICULAR_T_JUNCTION_NETWORK.segments.map(
                (segment) =>
                    segment.id === 'main-west'
                        ? { ...segment, profile }
                        : segment,
            ),
        };
        const graph = buildLaneGraph(network);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) throw new Error('Expected signal program.');
        const placements = createTrafficSignalPlacements(
            { ...network, trafficSignalControllers: [generated.controller] },
            graph,
        );
        const outerLane = graph.lanes.find(
            (lane) =>
                lane.segmentId === 'main-west' &&
                lane.direction === 'forward' &&
                lane.index === 0,
        );
        if (outerLane === undefined) throw new Error('Expected outer lane.');
        const placement = placements.find((item) =>
            graph.connections.some(
                (connection) =>
                    item.connectionIds.includes(connection.id) &&
                    connection.sourceLaneId === outerLane.id,
            ),
        );
        if (placement?.polePosition == null)
            throw new Error('Expected a valid support.');
        const end = outerLane.centerline.at(-1);
        const previous = outerLane.centerline.at(-2);
        if (end === undefined || previous === undefined)
            throw new Error('Expected lane tangent.');
        const length = Math.hypot(end.x - previous.x, end.z - previous.z);
        const rightOffset =
            ((placement.polePosition.x - end.x) * -(end.z - previous.z) +
                (placement.polePosition.z - end.z) * (end.x - previous.x)) /
            length;
        expect(rightOffset).toBeCloseTo(outerLane.width / 2 + 0.18);
        expect(
            doesCircleIntersectRenderedPavement(
                createRoadRenderLayout(network),
                placement.polePosition,
                0.018,
            ),
        ).toBe(false);
    });

    it('uses an alternative support position and reports when all positions are blocked', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) throw new Error('Expected signal program.');
        const network = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            trafficSignalControllers: [generated.controller],
        };
        const initial = createTrafficSignalPlacements(network, graph);
        const primary = initial.find((item) => item.isSupportPrimary);
        if (primary?.polePosition == null)
            throw new Error('Expected a support.');
        const connection = graph.connections.find(
            (item) => item.id === primary.connectionId,
        );
        const lane = graph.lanes.find(
            (item) => item.id === connection?.sourceLaneId,
        );
        if (lane === undefined) throw new Error('Expected an incoming lane.');
        const end = lane.centerline.at(-1);
        const previous = lane.centerline.at(-2);
        if (end === undefined || previous === undefined)
            throw new Error('Expected lane tangent.');
        const length = Math.hypot(end.x - previous.x, end.z - previous.z);
        const tangent = {
            x: (end.x - previous.x) / length,
            z: (end.z - previous.z) / length,
        };
        const sign = (distance: number) => ({
            id: `block-${distance}`,
            type: 'stop' as const,
            headingRadians: 0,
            nodeId: 'junction',
            segmentId: lane.segmentId,
            position: {
                x: primary.polePosition!.x - tangent.x * distance,
                z: primary.polePosition!.z - tangent.z * distance,
            },
        });
        const alternative = createTrafficSignalPlacements(
            { ...network, trafficSigns: [sign(0)] },
            graph,
        ).find((item) => item.headId === primary.headId);
        expect(alternative?.polePosition).not.toEqual(primary.polePosition);
        expect(alternative?.supportDiagnostic).toBeNull();
        const generatedSignAlternative = createTrafficSignalPlacements(
            network,
            graph,
            [],
            [sign(0).position],
        ).find((item) => item.headId === primary.headId);
        expect(generatedSignAlternative?.polePosition).toEqual(
            alternative?.polePosition,
        );
        const pole = primary.polePosition;
        const stripeAlternative = createTrafficSignalPlacements(
            network,
            graph,
            [],
            [],
            [
                {
                    id: 'stripe',
                    crosswalkId: 'crosswalk',
                    corners: [
                        { x: pole.x - 0.1, z: pole.z - 0.1 },
                        { x: pole.x + 0.1, z: pole.z - 0.1 },
                        { x: pole.x + 0.1, z: pole.z + 0.1 },
                        { x: pole.x - 0.1, z: pole.z + 0.1 },
                    ],
                },
            ],
        ).find((item) => item.headId === primary.headId);
        expect(stripeAlternative?.polePosition).not.toEqual(
            primary.polePosition,
        );
        expect(stripeAlternative?.supportDiagnostic).toBeNull();
        const blocked = createTrafficSignalPlacements(
            {
                ...network,
                trafficSigns: Array.from({ length: 14 }, (_, index) =>
                    sign(index * 0.5),
                ),
            },
            graph,
        );
        const missing = blocked.find((item) => item.headId === primary.headId);
        expect(missing?.polePosition).toBeNull();
        expect(missing?.supportDiagnostic).toBe('no-valid-support');
        expect(blocked.map((item) => item.headId)).toEqual(
            initial.map((item) => item.headId),
        );
    });

    it('groups conventional shared movements into circular heads that follow runtime', () => {
        const network = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            nodes: [
                ...PERPENDICULAR_T_JUNCTION_NETWORK.nodes,
                { id: 'south', point: { x: 0, z: -12 } },
            ],
            segments: [
                ...PERPENDICULAR_T_JUNCTION_NETWORK.segments.map((segment) => ({
                    ...segment,
                    profile: 'two-lane' as const,
                })),
                {
                    id: 'side-south',
                    startNodeId: 'south',
                    endNodeId: 'junction',
                    profile: 'two-lane' as const,
                },
            ],
        };
        const graph = buildLaneGraph(network);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) throw new Error('Expected signal program.');
        const controller = generated.controller;
        const placements = createTrafficSignalPlacements(
            { ...network, trafficSignalControllers: [controller] },
            graph,
        );
        expect(placements).toHaveLength(4);
        const runtime = new TrafficSignalRuntime(controller);
        for (const placement of placements) {
            expect(placement.connectionIds).toHaveLength(3);
            expect(placement.indication).toBe('circular');
            expect(placement.isRedCircular).toBe(true);
            for (const connectionId of placement.connectionIds) {
                expect(
                    getDisplayedSignalIndication(
                        controller,
                        runtime.getSnapshot(),
                        connectionId,
                    ),
                ).toBe(runtime.getIndication(connectionId));
            }
        }
        runtime.advance(controller.phases[0].greenSeconds);
        for (const placement of placements) {
            for (const connectionId of placement.connectionIds) {
                expect(
                    getDisplayedSignalIndication(
                        controller,
                        runtime.getSnapshot(),
                        connectionId,
                    ),
                ).toBe(runtime.getIndication(connectionId));
            }
        }
    });

    it('keeps independently controlled right turns separate with a circular red when allowed', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) throw new Error('Expected signal program.');
        const right = graph.connections.find(
            (item) => item.movement === 'right',
        );
        if (right === undefined) throw new Error('Expected a right turn.');
        const controller = {
            ...generated.controller,
            phases: [
                ...generated.controller.phases.map((phase) => ({
                    ...phase,
                    movementConnectionIds: phase.movementConnectionIds.filter(
                        (id) => id !== right.id,
                    ),
                })),
                {
                    id: 'independent-right',
                    greenSeconds: 10,
                    movementConnectionIds: [right.id],
                },
            ],
        };
        const placements = createTrafficSignalPlacements(
            {
                ...PERPENDICULAR_T_JUNCTION_NETWORK,
                trafficSignalControllers: [controller],
            },
            graph,
        );
        const rightHead = placements.find((item) =>
            item.connectionIds.includes(right.id),
        );
        expect(rightHead?.connectionIds).toEqual([right.id]);
        expect(rightHead?.indication).toBe('right');
        expect(rightHead?.isRedCircular).toBe(true);
        const sameLane = graph.connections.find(
            (item) =>
                item.sourceLaneId === right.sourceLaneId &&
                item.id !== right.id,
        );
        expect(sameLane).toBeDefined();
        expect(
            placements.find((item) => item.connectionIds.includes(sameLane!.id))
                ?.headId,
        ).not.toBe(rightHead?.headId);
    });

    it('keeps a prohibited right-on-red movement on a separate red-arrow head', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) throw new Error('Expected signal program.');
        const right = graph.connections.find(
            (item) => item.movement === 'right',
        );
        if (right === undefined) throw new Error('Expected a right turn.');
        const controller = {
            ...generated.controller,
            movementPermissions: generated.controller.movementPermissions?.map(
                (permission) =>
                    permission.connectionId === right.id
                        ? {
                              ...permission,
                              rightOnRedPolicy: 'prohibited' as const,
                          }
                        : permission,
            ),
        };
        const placements = createTrafficSignalPlacements(
            {
                ...PERPENDICULAR_T_JUNCTION_NETWORK,
                trafficSignalControllers: [controller],
            },
            graph,
        );
        const head = placements.find((item) =>
            item.connectionIds.includes(right.id),
        );
        expect(head?.indication).toBe('right');
        expect(head?.isRedCircular).toBe(false);
    });

    it('keeps a protected left turn on a directional head', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) throw new Error('Expected signal program.');
        const left = graph.connections.find((item) => item.movement === 'left');
        if (left === undefined) throw new Error('Expected a left turn.');
        const controller = {
            ...generated.controller,
            movementPermissions: generated.controller.movementPermissions?.map(
                (permission) =>
                    permission.connectionId === left.id
                        ? { ...permission, kind: 'protected' as const }
                        : permission,
            ),
            phases: [
                ...generated.controller.phases.map((phase) => ({
                    ...phase,
                    movementConnectionIds: phase.movementConnectionIds.filter(
                        (id) => id !== left.id,
                    ),
                })),
                {
                    id: 'protected-left',
                    greenSeconds: 10,
                    movementConnectionIds: [left.id],
                },
            ],
        };
        const placements = createTrafficSignalPlacements(
            {
                ...PERPENDICULAR_T_JUNCTION_NETWORK,
                trafficSignalControllers: [controller],
            },
            graph,
        );
        const head = placements.find((item) =>
            item.connectionIds.includes(left.id),
        );
        expect(head?.indication).toBe('left');
        expect(head?.connectionIds).toEqual([left.id]);
    });

    it('produces the same placements when graph collections are reordered', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) throw new Error('Expected signal program.');
        const network = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            trafficSignalControllers: [generated.controller],
        };
        const placements = createTrafficSignalPlacements(network, graph);
        const reorderedPlacements = createTrafficSignalPlacements(
            {
                ...network,
                segments: [...network.segments].reverse(),
            },
            {
                ...graph,
                lanes: [...graph.lanes].reverse(),
                connections: [...graph.connections].reverse(),
            },
        );

        expect(reorderedPlacements).toEqual(placements);
    });

    it('aligns the pole top and mast arm with the top of each signal housing', () => {
        expect(SIGNAL_SUPPORT_HEIGHT).toBeCloseTo(
            SIGNAL_HEAD_HEIGHT + SIGNAL_HEAD_HALF_HEIGHT,
        );
    });
    it.each([0, Math.PI / 4, Math.PI / 2, Math.PI, (3 * Math.PI) / 2])(
        'orders movement heads from the driver perspective at rotation %s',
        (angle) => {
            const network = {
                ...PERPENDICULAR_T_JUNCTION_NETWORK,
                nodes: PERPENDICULAR_T_JUNCTION_NETWORK.nodes.map((node) => ({
                    ...node,
                    point: {
                        x:
                            node.point.x * Math.cos(angle) -
                            node.point.z * Math.sin(angle),
                        z:
                            node.point.x * Math.sin(angle) +
                            node.point.z * Math.cos(angle),
                    },
                })),
            };
            const graph = buildLaneGraph(network);
            const generated = generateAutomaticSignalProgram(graph, 'junction');
            if (!generated.success) throw new Error('Expected signal program.');
            const placements = createTrafficSignalPlacements(
                {
                    ...network,
                    trafficSignalControllers: [
                        {
                            ...generated.controller,
                            rightOnRedPolicy: 'prohibited',
                        },
                    ],
                },
                graph,
            );
            const order = { left: 0, straight: 1, right: 2 } as const;
            let comparisons = 0;
            for (const lane of graph.lanes) {
                const heads = placements.filter((placement) =>
                    graph.connections.some(
                        (connection) =>
                            connection.id === placement.connectionId &&
                            connection.sourceLaneId === lane.id,
                    ),
                );
                const end = lane.centerline.at(-1);
                const previous = lane.centerline.at(-2);
                if (
                    heads.length < 2 ||
                    end === undefined ||
                    previous === undefined
                )
                    continue;
                const tangent = {
                    x: end.x - previous.x,
                    z: end.z - previous.z,
                };
                for (const first of heads) {
                    for (const second of heads) {
                        if (order[first.movement] >= order[second.movement])
                            continue;
                        const relativeRight =
                            (second.headPosition.z - first.headPosition.z) *
                                tangent.x -
                            (second.headPosition.x - first.headPosition.x) *
                                tangent.z;
                        expect(relativeRight).toBeGreaterThan(0);
                        comparisons += 1;
                    }
                }
            }
            expect(comparisons).toBeGreaterThan(0);
        },
    );

    it('keeps the signal height proportional to passenger cars', () => {
        expect(SIGNAL_HEAD_HEIGHT).toBeLessThan(
            LARGEST_PASSENGER_CAR_DIMENSIONS.length,
        );
        expect(SIGNAL_HEAD_HEIGHT).toBeGreaterThan(
            VEHICLE_TYPES.hatchback.height,
        );
    });

    it('places heads and one stop line/support per incoming road approach', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) {
            throw new Error('Expected the T-junction to support signals.');
        }
        const network = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            trafficSignalControllers: [generated.controller],
        };
        const placements = createTrafficSignalPlacements(network, graph);
        const incomingApproachCount = new Set(
            graph.connections
                .filter((connection) => connection.nodeId === 'junction')
                .map(
                    (connection) =>
                        graph.lanes.find(
                            (lane) => lane.id === connection.sourceLaneId,
                        )?.segmentId,
                ),
        ).size;

        expect(placements.length).toBeGreaterThan(incomingApproachCount);
        expect(
            placements.filter((placement) => placement.isStopLinePrimary),
        ).toHaveLength(
            new Set(
                graph.connections
                    .filter((connection) => connection.nodeId === 'junction')
                    .map((connection) => connection.sourceLaneId),
            ).size,
        );
        expect(
            placements.filter((placement) => placement.isSupportPrimary),
        ).toHaveLength(incomingApproachCount);
        expect(
            placements.every(
                (placement) =>
                    Number.isFinite(placement.headPosition.x) &&
                    Number.isFinite(placement.headPosition.z) &&
                    Number.isFinite(placement.rotationY),
            ),
        ).toBe(true);
        for (const placement of placements) {
            const connection = graph.connections.find(
                (candidate) => candidate.id === placement.connectionId,
            );
            const lane = graph.lanes.find(
                (candidate) => candidate.id === connection?.sourceLaneId,
            );
            const end = lane?.centerline.at(-1);
            const previous = lane?.centerline.at(-2);
            if (end === undefined || previous === undefined) {
                throw new Error('Expected an incoming lane.');
            }
            const dx = end.x - previous.x;
            const dz = end.z - previous.z;
            const length = Math.hypot(dx, dz);
            const setback =
                ((end.x - placement.headPosition.x) * dx +
                    (end.z - placement.headPosition.z) * dz) /
                length;
            expect(setback).toBeCloseTo(0.3);
        }
    });

    it('aligns stop lines to each incoming lane and the crossing stop distance', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) throw new Error('Expected signal program.');
        const placements = createTrafficSignalPlacements(
            {
                ...PERPENDICULAR_T_JUNCTION_NETWORK,
                trafficSignalControllers: [generated.controller],
            },
            graph,
            [{ nodeId: 'junction', segmentId: 'side-north', distance: 1 }],
        );
        for (const placement of placements.filter(
            (item) => item.isStopLinePrimary,
        )) {
            const connection = graph.connections.find(
                (item) => item.id === placement.connectionId,
            );
            const lane = graph.lanes.find(
                (item) => item.id === connection?.sourceLaneId,
            );
            if (lane === undefined) throw new Error('Expected lane.');
            const end = lane.centerline.at(-1);
            if (end === undefined) throw new Error('Expected lane end.');
            const midpoint = {
                x: (placement.stopLineStart.x + placement.stopLineEnd.x) / 2,
                z: (placement.stopLineStart.z + placement.stopLineEnd.z) / 2,
            };
            expect(
                Math.hypot(midpoint.x - end.x, midpoint.z - end.z),
            ).toBeCloseTo(lane.segmentId === 'side-north' ? 1.02 : 0.5);
            expect(
                Math.hypot(
                    placement.stopLineEnd.x - placement.stopLineStart.x,
                    placement.stopLineEnd.z - placement.stopLineStart.z,
                ),
            ).toBeCloseTo(lane.width - 0.04);
        }
    });

    it.each(['two-lane', 'four-lane'] as const)(
        'keeps every movement head within its source lane on %s roads',
        (profile) => {
            const offsetsByLane = new Map<string, number[]>();
            const network = {
                ...PERPENDICULAR_T_JUNCTION_NETWORK,
                segments: PERPENDICULAR_T_JUNCTION_NETWORK.segments.map(
                    (segment) => ({
                        ...segment,
                        profile,
                    }),
                ),
            };
            const graph = buildLaneGraph(network);
            const generated = generateAutomaticSignalProgram(graph, 'junction');
            if (!generated.success) throw new Error('Expected signal program.');
            const placements = createTrafficSignalPlacements(
                {
                    ...network,
                    trafficSignalControllers: [
                        {
                            ...generated.controller,
                            rightOnRedPolicy: 'prohibited',
                        },
                    ],
                },
                graph,
            );
            for (const placement of placements) {
                const connection = graph.connections.find(
                    (item) => item.id === placement.connectionId,
                );
                const lane = graph.lanes.find(
                    (item) => item.id === connection?.sourceLaneId,
                );
                const end = lane?.centerline.at(-1);
                const previous = lane?.centerline.at(-2);
                if (
                    lane === undefined ||
                    end === undefined ||
                    previous === undefined
                ) {
                    throw new Error('Expected incoming lane.');
                }
                const dx = end.x - previous.x;
                const dz = end.z - previous.z;
                const lateralOffset =
                    ((placement.headPosition.x - end.x) * dz -
                        (placement.headPosition.z - end.z) * dx) /
                    Math.hypot(dx, dz);
                expect(Math.abs(lateralOffset)).toBeLessThan(lane.width / 2);
                offsetsByLane.set(lane.id, [
                    ...(offsetsByLane.get(lane.id) ?? []),
                    lateralOffset,
                ]);
            }
            expect(
                [...offsetsByLane.values()].some(
                    (offsets) => offsets.length > 1,
                ),
            ).toBe(true);
            for (const offsets of offsetsByLane.values()) {
                expect(
                    offsets.reduce((sum, offset) => sum + offset, 0),
                ).toBeCloseTo(0);
            }
        },
    );

    it('keeps disabled controllers present with unlit signal placements', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) {
            throw new Error('Expected the T-junction to support signals.');
        }
        const placements = createTrafficSignalPlacements(
            {
                ...PERPENDICULAR_T_JUNCTION_NETWORK,
                trafficSignalControllers: [
                    { ...generated.controller, enabled: false },
                ],
            },
            graph,
        );

        expect(placements.length).toBeGreaterThan(0);
        expect(placements.every((placement) => !placement.isEnabled)).toBe(
            true,
        );
    });
});
