import { describe, expect, it } from 'vitest';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { NARROWING_JUNCTION_NETWORK } from '#/traffic/lanes/narrowingJunction.fixture';
import { resolveAutomaticNarrowing } from '#/traffic/lanes/automaticNarrowing';
import { resolvePhysicalLaneConnections } from '#/traffic/lanes/laneConnectivity';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { generateAutomaticSignalProgram } from '#/traffic/signals/trafficSignalProgram';

/** A crossing that three lanes of the west road approach. */
function createWideCrossing(profileAhead: RoadProfile): RoadNetwork {
    const road = (
        id: string,
        startNodeId: string,
        endNodeId: string,
        profile: RoadProfile,
    ) => ({ id, startNodeId, endNodeId, profile });

    return {
        nodes: [
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'west', point: { x: -30, z: 0 } },
            { id: 'east', point: { x: 30, z: 0 } },
            { id: 'north', point: { x: 0, z: 30 } },
            { id: 'south', point: { x: 0, z: -30 } },
        ],
        segments: [
            road('west', 'west', 'center', 'asymmetric-3-forward-2-backward'),
            road('east', 'center', 'east', profileAhead),
            road('north', 'center', 'north', 'two-lane'),
            road('south', 'center', 'south', 'two-lane'),
        ],
    };
}

describe('automatic narrowing', () => {
    it('narrows when a safe alternative route preserves the receiving lane', () => {
        const network = NARROWING_JUNCTION_NETWORK;
        const graph = buildLaneGraph({
            ...network,
            nodes: [
                ...network.nodes,
                { id: 'loop-south', point: { x: 25, z: 15 } },
                { id: 'loop-north', point: { x: 25, z: -15 } },
            ],
            segments: [
                ...network.segments,
                {
                    id: 'loop-south-road',
                    startNodeId: 'employment-south',
                    endNodeId: 'loop-south',
                    profile: 'two-lane',
                },
                {
                    id: 'loop-east-road',
                    startNodeId: 'loop-south',
                    endNodeId: 'loop-north',
                    profile: 'two-lane',
                },
                {
                    id: 'loop-north-road',
                    startNodeId: 'loop-north',
                    endNodeId: 'employment-north',
                    profile: 'two-lane',
                },
            ],
        });

        expect(graph.connections).not.toContainEqual(
            expect.objectContaining({
                nodeId: 'employment-junction',
                sourceLaneId: 'eastern-connection:backward:1',
                targetLaneId: 'bottleneck:backward:0',
            }),
        );
        expect(
            findShortestRoute(
                graph,
                { laneId: 'eastern-connection:backward:1', distance: 0 },
                { laneId: 'bottleneck:backward:0', distance: 0 },
            ).success,
        ).toBe(true);
        expect(
            generateAutomaticSignalProgram(graph, 'employment-junction')
                .success,
        ).toBe(true);
    });

    it.each<[RoadProfile, readonly string[]]>([
        ['two-lane', ['right', 'straight', 'left']],
        ['four-lane', ['right,straight', 'straight', 'left']],
    ])(
        'sends only as many of three lanes straight as a %s road ahead has',
        (profileAhead, expectedMovements) => {
            const graph = buildLaneGraph(createWideCrossing(profileAhead));

            expect(
                [0, 1, 2].map((index) =>
                    graph.connections
                        .filter(
                            ({ sourceLaneId }) =>
                                sourceLaneId === `west:forward:${index}`,
                        )
                        .map(({ movement }) => movement)
                        .sort()
                        .join(),
                ),
            ).toEqual(expectedMovements);
        },
    );

    it('applies a safe narrowing assignment when connectivity is preserved', () => {
        const graph = buildLaneGraph(NARROWING_JUNCTION_NETWORK);
        const automatic = resolvePhysicalLaneConnections(
            graph.lanes,
        ).connections;
        const result = resolveAutomaticNarrowing(
            graph.lanes,
            automatic,
            graph.candidateConnections ?? [],
            [...graph.trajectories, ...(graph.candidateTrajectories ?? [])],
            new Set(['employment-junction']),
            () => true,
        );

        expect(result).not.toContainEqual(
            expect.objectContaining({
                nodeId: 'employment-junction',
                sourceLaneId: 'eastern-connection:backward:1',
                targetLaneId: 'bottleneck:backward:0',
            }),
        );
        expect(result).toContainEqual(
            expect.objectContaining({
                nodeId: 'employment-junction',
                sourceLaneId: 'eastern-connection:backward:1',
                movement: 'left',
            }),
        );
    });

    it('retains the original assignment when connectivity cannot be preserved', () => {
        const graph = buildLaneGraph(NARROWING_JUNCTION_NETWORK);
        const automatic = resolvePhysicalLaneConnections(
            graph.lanes,
        ).connections;
        const result = resolveAutomaticNarrowing(
            graph.lanes,
            automatic,
            graph.candidateConnections ?? [],
            [...graph.trajectories, ...(graph.candidateTrajectories ?? [])],
            new Set(['employment-junction']),
            () => false,
        );

        expect(result).toEqual(automatic);
    });

    it('retains the original assignment when turns have no safe trajectories', () => {
        const graph = buildLaneGraph(NARROWING_JUNCTION_NETWORK);
        const automatic = resolvePhysicalLaneConnections(
            graph.lanes,
        ).connections;
        const turnIds = new Set(
            automatic
                .filter((connection) => connection.movement !== 'straight')
                .map((connection) => connection.id),
        );
        const trajectories = [
            ...graph.trajectories,
            ...(graph.candidateTrajectories ?? []),
        ].filter((trajectory) => !turnIds.has(trajectory.connectionId));
        const result = resolveAutomaticNarrowing(
            graph.lanes,
            automatic,
            graph.candidateConnections ?? [],
            trajectories,
            new Set(['employment-junction']),
            () => true,
        );

        expect(result).toEqual(automatic);
    });
});
