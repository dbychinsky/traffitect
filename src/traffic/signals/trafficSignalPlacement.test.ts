import { describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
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
