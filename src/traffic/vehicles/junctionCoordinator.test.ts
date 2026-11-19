import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import {
    buildLaneGraph,
    type LaneConnection,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import {
    buildIntersectionConflicts,
    buildIntersectionPriorities,
    type IntersectionPriorityDecisionEntry,
} from '#/traffic/intersections';
import {
    JunctionCoordinator,
    type JunctionVehicleState,
} from './junctionCoordinator';

describe('JunctionCoordinator', () => {
    it('revokes a grant on a blocked connection while the vehicle can still stop', () => {
        const { coordinator, connection } = createStraightJunction();

        expect(
            coordinator.getAdmissionDecision([
                createApproach(connection, 2, false),
            ]).yieldingVehicleIds,
        ).not.toContain('vehicle');
        expect(
            coordinator.getAdmissionDecision(
                [createApproach(connection, 1.5, false)],
                new Set([connection.id]),
            ).yieldingVehicleIds,
        ).toContain('vehicle');
    });

    it('keeps a grant on a blocked connection once the vehicle is committed to entry', () => {
        const { coordinator, connection } = createStraightJunction();

        expect(
            coordinator.getAdmissionDecision([
                createApproach(connection, 2, false),
            ]).yieldingVehicleIds,
        ).not.toContain('vehicle');
        expect(
            coordinator.getAdmissionDecision(
                [createApproach(connection, 0.2, true)],
                new Set([connection.id]),
            ).yieldingVehicleIds,
        ).not.toContain('vehicle');
    });

    it('keeps a fresh grant for the priority merge when its competitor has waited as long', () => {
        const { blocker, coordinator, minor, priority } =
            createMergingJunction();
        const priorityApproach: JunctionVehicleState = createApproach(
            priority,
            1,
            false,
            'priority',
        );
        const minorApproach: JunctionVehicleState = createApproach(
            minor,
            1,
            false,
            'minor',
        );
        const blockingVehicle: JunctionVehicleState = {
            connectionId: blocker.id,
            id: 'blocker',
            isInConnection: true,
            receivingLaneId: blocker.targetLaneId,
        };

        for (let tick: number = 0; tick < 40; tick += 1) {
            expect(
                coordinator.getAdmissionDecision([
                    priorityApproach,
                    minorApproach,
                    blockingVehicle,
                ]).yieldingVehicleIds,
            ).toContain('priority');
        }

        expect(
            coordinator.getAdmissionDecision([priorityApproach, minorApproach])
                .yieldingVehicleIds,
        ).not.toContain('priority');

        const nextDecision = coordinator.getAdmissionDecision([
            priorityApproach,
            minorApproach,
        ]);

        expect(nextDecision.yieldingVehicleIds).not.toContain('priority');
        expect(nextDecision.yieldingVehicleIds).toContain('minor');
    });

    it('measures the merge fairness threshold in simulation seconds', () => {
        const getMinorDecision = (fixedStepSeconds: number): boolean => {
            const { blocker, coordinator, minor, priority } =
                createMergingJunction(fixedStepSeconds);
            const minorApproach: JunctionVehicleState = createApproach(
                minor,
                1,
                false,
                'minor',
            );

            // The minor approach waits 20 steps behind a conflicting vehicle.
            for (let tick: number = 0; tick < 20; tick += 1) {
                coordinator.getAdmissionDecision([
                    minorApproach,
                    {
                        connectionId: blocker.id,
                        id: 'blocker',
                        isInConnection: true,
                        receivingLaneId: blocker.targetLaneId,
                    },
                ]);
            }

            return coordinator
                .getAdmissionDecision([
                    createApproach(priority, 1, false, 'priority'),
                    minorApproach,
                ])
                .yieldingVehicleIds.has('minor');
        };

        // 20 steps are 0.33 s at 60 Hz and 0.67 s at 30 Hz.
        expect(getMinorDecision(1 / 60)).toBe(true);
        expect(getMinorDecision(1 / 30)).toBe(false);
    });

    it('does not admit a committed vehicle onto a blocked connection without a grant', () => {
        const { coordinator, connection } = createStraightJunction();

        expect(
            coordinator.getAdmissionDecision(
                [createApproach(connection, 0.2, true)],
                new Set([connection.id]),
            ).yieldingVehicleIds,
        ).toContain('vehicle');
    });

    it('keeps the grant of a committed follower while its leader occupies the same connection', () => {
        const { coordinator, connection } = createStraightJunction();
        const leaderInConnection: JunctionVehicleState = {
            connectionId: connection.id,
            id: 'leader',
            isInConnection: true,
            receivingLaneId: connection.targetLaneId,
        };

        expect(
            coordinator.getAdmissionDecision([
                leaderInConnection,
                createApproach(connection, 2, false, 'follower'),
            ]).yieldingVehicleIds,
        ).not.toContain('follower');
        expect(
            coordinator.getAdmissionDecision(
                [
                    leaderInConnection,
                    createApproach(connection, 0.6, true, 'follower'),
                ],
                new Set([connection.id]),
            ).yieldingVehicleIds,
        ).not.toContain('follower');
    });
});

function createStraightJunction(): {
    readonly connection: LaneConnection;
    readonly coordinator: JunctionCoordinator;
} {
    const network: RoadNetwork = {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
        ],
        segments: [
            {
                id: 'west-road',
                startNodeId: 'west',
                endNodeId: 'center',
                profile: 'two-lane',
            },
            {
                id: 'east-road',
                startNodeId: 'center',
                endNodeId: 'east',
                profile: 'two-lane',
            },
        ],
    };
    const graph: LaneGraph = buildLaneGraph(network);
    const connection: LaneConnection | undefined = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === 'west-road:forward:0' &&
            candidate.targetLaneId === 'east-road:forward:0',
    );

    if (connection === undefined) {
        throw new Error('Failed to find the straight junction connection.');
    }

    return { connection, coordinator: new JunctionCoordinator(graph) };
}

/**
 * Finds two merging movements with a deterministic priority order and a third
 * movement that conflicts with both of them.
 */
function createMergingJunction(fixedStepSeconds?: number): {
    readonly blocker: LaneConnection;
    readonly coordinator: JunctionCoordinator;
    readonly minor: LaneConnection;
    readonly priority: LaneConnection;
} {
    const network: RoadNetwork = {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'south', point: { x: 0, z: -10 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'center', point: { x: 0, z: 0 } },
        ],
        segments: [
            {
                id: 'west-road',
                startNodeId: 'west',
                endNodeId: 'center',
                profile: 'two-lane',
            },
            {
                id: 'east-road',
                startNodeId: 'center',
                endNodeId: 'east',
                profile: 'two-lane',
            },
            {
                id: 'south-road',
                startNodeId: 'south',
                endNodeId: 'center',
                profile: 'two-lane',
            },
            {
                id: 'north-road',
                startNodeId: 'center',
                endNodeId: 'north',
                profile: 'two-lane',
            },
        ],
    };
    const graph: LaneGraph = buildLaneGraph(network);
    const decisions: readonly IntersectionPriorityDecisionEntry[] =
        buildIntersectionPriorities(
            graph,
            buildIntersectionConflicts(graph),
        ).decisions;
    const connectionsById: ReadonlyMap<string, LaneConnection> = new Map(
        graph.connections.map((connection) => [connection.id, connection]),
    );
    const conflictsWith = (first: string, second: string): boolean =>
        decisions.some(
            (decision) =>
                (decision.firstConnectionId === first &&
                    decision.secondConnectionId === second) ||
                (decision.firstConnectionId === second &&
                    decision.secondConnectionId === first),
        );

    for (const decision of decisions) {
        if (decision.conflict.type !== 'merging') {
            continue;
        }

        // Unresolved pairs fall back to a stable connection ID order.
        const isFirstYielding: boolean =
            decision.decision === 'first-yields' ||
            (decision.decision !== 'second-yields' &&
                decision.firstConnectionId.localeCompare(
                    decision.secondConnectionId,
                ) > 0);
        const [minorId, priorityId] = isFirstYielding
            ? [decision.firstConnectionId, decision.secondConnectionId]
            : [decision.secondConnectionId, decision.firstConnectionId];
        const minor: LaneConnection | undefined = connectionsById.get(minorId);
        const priority: LaneConnection | undefined =
            connectionsById.get(priorityId);
        const blocker: LaneConnection | undefined = graph.connections.find(
            (candidate) =>
                candidate.sourceLaneId !== minor?.sourceLaneId &&
                candidate.sourceLaneId !== priority?.sourceLaneId &&
                conflictsWith(candidate.id, minorId) &&
                conflictsWith(candidate.id, priorityId),
        );

        if (
            minor !== undefined &&
            priority !== undefined &&
            blocker !== undefined
        ) {
            return {
                blocker,
                coordinator: new JunctionCoordinator(graph, fixedStepSeconds),
                minor,
                priority,
            };
        }
    }

    throw new Error('Failed to find the merging junction fixture.');
}

function createApproach(
    connection: LaneConnection,
    approachDistance: number,
    isCommittedToEntry: boolean,
    id: string = 'vehicle',
): JunctionVehicleState {
    return {
        approachDistance,
        approachLaneId: connection.sourceLaneId,
        connectionId: connection.id,
        id,
        isCommittedToEntry,
        isInConnection: false,
        receivingLaneId: connection.targetLaneId,
    };
}
