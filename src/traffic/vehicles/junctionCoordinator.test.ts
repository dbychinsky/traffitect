import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import {
    createTrafficSignPlacements,
    type TrafficSignPlacement,
} from '#/traffic/signs/trafficSignPlacement';
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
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
    type JunctionAdmissionDecision,
} from '#/traffic/vehicles/junctionCoordinator';
import type { TrafficSignalAdmission } from '#/traffic/signals/trafficSignalAdmission';
import { createCourtesyConfiguration } from '#/traffic/vehicles/junctionCourtesy';
import { NARROWING_JUNCTION_NETWORK } from '#/traffic/lanes/narrowingJunction.fixture';

describe('JunctionCoordinator', () => {
    it('admits a safe movement when its priority competitor is blocked by a different occupied movement', () => {
        const { coordinator, priority, yielding, occupant } =
            createOccupiedPriorityJunction();
        const yieldingVehicle = createStandingApproach(yielding, 'yielding');
        const priorityVehicle = createStandingApproach(priority, 'priority');
        const occupiedVehicle: JunctionVehicleState = {
            connectionId: occupant.id,
            id: 'occupant',
            isInConnection: true,
        };
        const decision = coordinator.getAdmissionDecision([
            yieldingVehicle,
            priorityVehicle,
            occupiedVehicle,
        ]);
        expect(decision.yieldingVehicleIds).not.toContain('yielding');
        expect(decision.yieldingVehicleIds).toContain('priority');
        const nextDecision = coordinator.getAdmissionDecision([
            yieldingVehicle,
            priorityVehicle,
            occupiedVehicle,
        ]);
        expect(nextDecision.yieldingVehicleIds).not.toContain('yielding');
        expect(nextDecision.yieldingVehicleIds).toContain('priority');
    });

    it('does not waive priority for a committed competitor blocked by an occupant', () => {
        const { coordinator, priority, yielding, occupant } =
            createOccupiedPriorityJunction();
        const decision = coordinator.getAdmissionDecision([
            createStandingApproach(yielding, 'yielding'),
            {
                ...createStandingApproach(priority, 'priority'),
                isCommittedToEntry: true,
            },
            { connectionId: occupant.id, id: 'occupant', isInConnection: true },
        ]);
        expect(decision.yieldingVehicleIds).toContain('yielding');
    });

    it('does not admit a movement that conflicts with the junction occupant', () => {
        const { coordinator, priority, yielding } =
            createOccupiedPriorityJunction();
        const decision = coordinator.getAdmissionDecision([
            createStandingApproach(yielding, 'yielding'),
            { connectionId: priority.id, id: 'occupant', isInConnection: true },
        ]);
        expect(decision.yieldingVehicleIds).toContain('yielding');
    });

    it('retains the grant while a formerly blocked priority vehicle becomes available', () => {
        const { coordinator, priority, yielding, occupant } =
            createOccupiedPriorityJunction();
        const yieldingVehicle = createStandingApproach(yielding, 'yielding');
        const priorityVehicle = createStandingApproach(priority, 'priority');
        expect(
            coordinator.getAdmissionDecision([
                yieldingVehicle,
                priorityVehicle,
                {
                    connectionId: occupant.id,
                    id: 'occupant',
                    isInConnection: true,
                },
            ]).yieldingVehicleIds,
        ).not.toContain('yielding');
        const decision = coordinator.getAdmissionDecision([
            { ...yieldingVehicle, isCommittedToEntry: true },
            priorityVehicle,
        ]);
        expect(decision.yieldingVehicleIds).toContain('priority');
        expect(decision.yieldingVehicleIds).not.toContain('yielding');
    });

    it('restores priority after the occupant leaves if the yielding driver can still stop', () => {
        const { coordinator, priority, yielding, occupant } =
            createOccupiedPriorityJunction();
        const yieldingVehicle = createStandingApproach(yielding, 'yielding');
        const priorityVehicle = createStandingApproach(priority, 'priority');
        coordinator.getAdmissionDecision([
            yieldingVehicle,
            priorityVehicle,
            { connectionId: occupant.id, id: 'occupant', isInConnection: true },
        ]);
        const decision = coordinator.getAdmissionDecision([
            yieldingVehicle,
            priorityVehicle,
        ]);
        expect(decision.yieldingVehicleIds).toContain('yielding');
        expect(decision.yieldingVehicleIds).not.toContain('priority');
    });

    it('admits a safe movement past a stationary priority vehicle with a blocked exit', () => {
        const { coordinator, priority, yielding } =
            createRightHandPriorityJunction();
        const priorityVehicle: JunctionVehicleState = createStandingApproach(
            priority,
            'blocked-priority',
        );
        const yieldingVehicle: JunctionVehicleState = createStandingApproach(
            yielding,
            'available-yielding',
        );

        const decision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision(
                [priorityVehicle, yieldingVehicle],
                new Set([priority.id]),
            );

        expect(decision.yieldingVehicleIds).toContain(priorityVehicle.id);
        expect(decision.yieldingVehicleIds).not.toContain(yieldingVehicle.id);
        expect(decision.deadlockBreakResolutions).toBe(0);
        expect(decision.priorityCycleResolutions).toBe(0);
    });

    it('restores priority when the priority vehicle exit becomes available', () => {
        const { coordinator, priority, yielding } =
            createRightHandPriorityJunction();
        const priorityVehicle: JunctionVehicleState = createStandingApproach(
            priority,
            'priority',
        );
        const yieldingVehicle: JunctionVehicleState = createStandingApproach(
            yielding,
            'yielding',
        );

        expect(
            coordinator.getAdmissionDecision(
                [priorityVehicle, yieldingVehicle],
                new Set([priority.id]),
            ).yieldingVehicleIds,
        ).not.toContain(yieldingVehicle.id);

        const decision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision([
                priorityVehicle,
                yieldingVehicle,
            ]);

        expect(decision.yieldingVehicleIds).toContain(yieldingVehicle.id);
        expect(decision.yieldingVehicleIds).not.toContain(priorityVehicle.id);
    });

    it('does not waive priority for a committed vehicle with a blocked exit', () => {
        const { coordinator, priority, yielding } =
            createRightHandPriorityJunction();
        const yieldingVehicle: JunctionVehicleState = createStandingApproach(
            yielding,
            'yielding',
        );
        const priorityVehicle: JunctionVehicleState = createStandingApproach(
            priority,
            'committed-priority',
        );
        coordinator.getAdmissionDecision([priorityVehicle]);
        const committedPriorityVehicle: JunctionVehicleState = {
            ...priorityVehicle,
            isCommittedToEntry: true,
        };

        const decision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision(
                [committedPriorityVehicle, yieldingVehicle],
                new Set([priority.id]),
            );

        expect(decision.yieldingVehicleIds).toContain(yieldingVehicle.id);
    });

    it('keeps yielding to a priority vehicle occupying the junction', () => {
        const { coordinator, priority, yielding } =
            createRightHandPriorityJunction();
        const yieldingVehicle: JunctionVehicleState = createStandingApproach(
            yielding,
            'yielding',
        );
        const priorityOccupant: JunctionVehicleState = {
            connectionId: priority.id,
            id: 'priority-occupant',
            isInConnection: true,
        };

        const decision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision(
                [priorityOccupant, yieldingVehicle],
                new Set([priority.id]),
            );

        expect(decision.yieldingVehicleIds).toContain(yieldingVehicle.id);
    });

    it('keeps a yielding vehicle stopped when its own exit is blocked', () => {
        const { coordinator, priority, yielding } =
            createRightHandPriorityJunction();
        const priorityVehicle: JunctionVehicleState = createStandingApproach(
            priority,
            'blocked-priority',
        );
        const yieldingVehicle: JunctionVehicleState = createStandingApproach(
            yielding,
            'blocked-yielding',
        );

        const decision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision(
                [priorityVehicle, yieldingVehicle],
                new Set([priority.id, yielding.id]),
            );

        expect(decision.yieldingVehicleIds).toContain(yieldingVehicle.id);
    });

    it('protects an existing crossing grant when a priority exit clears', () => {
        const { coordinator, priority, yielding } =
            createRightHandPriorityJunction();
        const priorityVehicle: JunctionVehicleState = createStandingApproach(
            priority,
            'priority',
        );
        const yieldingVehicle: JunctionVehicleState = createStandingApproach(
            yielding,
            'yielding',
        );

        expect(
            coordinator.getAdmissionDecision(
                [priorityVehicle, yieldingVehicle],
                new Set([priority.id]),
            ).yieldingVehicleIds,
        ).not.toContain(yieldingVehicle.id);

        const committedYieldingVehicle: JunctionVehicleState = {
            ...yieldingVehicle,
            isCommittedToEntry: true,
        };
        const clearanceDecision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision([
                priorityVehicle,
                committedYieldingVehicle,
            ]);

        expect(clearanceDecision.yieldingVehicleIds).toContain(
            priorityVehicle.id,
        );
        expect(clearanceDecision.yieldingVehicleIds).not.toContain(
            committedYieldingVehicle.id,
        );

        const crossingDecision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision([
                priorityVehicle,
                {
                    ...committedYieldingVehicle,
                    isInConnection: true,
                },
            ]);

        expect(crossingDecision.yieldingVehicleIds).toContain(
            priorityVehicle.id,
        );
        expect(crossingDecision.yieldingVehicleIds).not.toContain(
            committedYieldingVehicle.id,
        );
    });

    it('does not let multiple blocked priority approaches hold a safe movement', () => {
        const { coordinator, blockedPriorities, yielding } =
            createMultipleBlockedPriorityJunction();
        const priorityVehicles: JunctionVehicleState[] = blockedPriorities.map(
            (connection, index) =>
                createStandingApproach(connection, `blocked-${index}`),
        );
        const yieldingVehicle: JunctionVehicleState = createStandingApproach(
            yielding,
            'available-yielding',
        );
        const blockedConnectionIds: ReadonlySet<string> = new Set(
            blockedPriorities.map((connection) => connection.id),
        );

        const decision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision(
                [...priorityVehicles, yieldingVehicle],
                blockedConnectionIds,
            );

        expect(decision.yieldingVehicleIds).not.toContain(yieldingVehicle.id);
        expect(decision.deadlockBreakResolutions).toBe(0);
    });

    it('never grants a red signal movement or lets courtesy bypass it', () => {
        const { coordinator, connection } = createStraightJunction();
        const redApproach: JunctionVehicleState = {
            ...createApproach(connection, 1, false),
            signalAdmission: 'stopped',
        };

        const decision = coordinator.getAdmissionDecision([redApproach]);

        expect(decision.yieldingVehicleIds).toContain('vehicle');
        expect(decision.deadlockBreakResolutions).toBe(0);
        expect(decision.courtesyOfferedYieldingVehicleIds).not.toContain(
            'vehicle',
        );
    });

    it('does not apply approach priority between protected signal movements', () => {
        const { coordinator, connection } = createStraightJunction();
        const permittedApproach: JunctionVehicleState = {
            ...createApproach(connection, 1, false),
            signalAdmission: 'protected',
        };

        expect(
            coordinator.getAdmissionDecision([permittedApproach])
                .yieldingVehicleIds,
        ).not.toContain('vehicle');
    });

    it('makes right-on-red yield to protected and permissive conflicting traffic', () => {
        const graph: LaneGraph = buildLaneGraph(createEqualCrossNetwork());
        const coordinator = new JunctionCoordinator(graph);
        const protectedPair = findRightTurnConflict(graph, 'straight');
        const leftTurnPair = findRightTurnConflict(graph, 'left');

        const conflictingPriorityCases: readonly {
            readonly id: string;
            readonly priority: ReturnType<typeof findRightTurnConflict>;
            readonly signalAdmission: TrafficSignalAdmission;
        }[] = [
            {
                id: 'protected',
                priority: protectedPair,
                signalAdmission: 'protected',
            },
            {
                id: 'permissive-left',
                priority: leftTurnPair,
                signalAdmission: 'permissive',
            },
        ];
        for (const {
            id,
            priority,
            signalAdmission,
        } of conflictingPriorityCases) {
            const rightOnRed = createSignalApproach(
                priority.rightTurn,
                'right-on-red',
                'right-on-red',
                0,
                0,
            );
            const priorityVehicle = createSignalApproach(
                priority.otherMovement,
                id,
                signalAdmission,
                1,
                0,
            );
            const decision = coordinator.getAdmissionDecision([
                rightOnRed,
                priorityVehicle,
            ]);

            expect(decision.yieldingVehicleIds).toContain('right-on-red');
        }
    });

    it('lets a right turn on red proceed after conflicting priority traffic clears', () => {
        const graph: LaneGraph = buildLaneGraph(createEqualCrossNetwork());
        const coordinator = new JunctionCoordinator(graph);
        const { rightTurn, otherMovement } = findRightTurnConflict(
            graph,
            'straight',
        );
        const rightOnRed = createSignalApproach(
            rightTurn,
            'right-on-red',
            'right-on-red',
            0,
            0,
        );
        const arrivingPriority = createSignalApproach(
            otherMovement,
            'priority',
            'protected',
            2,
            1,
        );

        expect(
            coordinator.getAdmissionDecision([rightOnRed, arrivingPriority])
                .yieldingVehicleIds,
        ).toContain('right-on-red');
        expect(
            coordinator.getAdmissionDecision([rightOnRed]).yieldingVehicleIds,
        ).not.toContain('right-on-red');
    });

    it('admits simultaneous compatible right-on-red requests', () => {
        const graph: LaneGraph = buildLaneGraph(createEqualCrossNetwork());
        const coordinator = new JunctionCoordinator(graph);
        const westRightTurn = graph.connections.find(
            (connection) =>
                connection.sourceLaneId === 'west-road:forward:0' &&
                connection.movement === 'right',
        );
        const eastRightTurn = graph.connections.find(
            (connection) =>
                connection.sourceLaneId === 'east-road:forward:0' &&
                connection.movement === 'right',
        );
        if (westRightTurn === undefined || eastRightTurn === undefined) {
            throw new Error('Expected opposing right-turn movements.');
        }
        const decision = coordinator.getAdmissionDecision([
            createSignalApproach(
                westRightTurn,
                'right-one',
                'right-on-red',
                0,
                0,
            ),
            createSignalApproach(
                eastRightTurn,
                'right-two',
                'right-on-red',
                0,
                0,
            ),
        ]);

        expect(decision.yieldingVehicleIds).not.toContain('right-one');
        expect(decision.yieldingVehicleIds).not.toContain('right-two');
    });

    it('blocks right-on-red for an occupied junction or blocked receiving lane', () => {
        const graph: LaneGraph = buildLaneGraph(createEqualCrossNetwork());
        const coordinator = new JunctionCoordinator(graph);
        const { rightTurn, otherMovement } = findRightTurnConflict(
            graph,
            'straight',
        );
        const rightOnRed = createSignalApproach(
            rightTurn,
            'right-on-red',
            'right-on-red',
            0,
            0,
        );

        expect(
            coordinator.getAdmissionDecision([
                rightOnRed,
                {
                    connectionId: otherMovement.id,
                    id: 'occupant',
                    isInConnection: true,
                },
            ]).yieldingVehicleIds,
        ).toContain('right-on-red');
        expect(
            coordinator.getAdmissionDecision(
                [rightOnRed],
                new Set([rightTurn.id]),
            ).yieldingVehicleIds,
        ).toContain('right-on-red');
    });

    it('lets an isolated permissive left turn enter', () => {
        const { coordinator, side } = createMainAndSideJunction();
        const permissiveLeft: JunctionVehicleState = {
            ...createWaitingSide(side, 3),
            signalAdmission: 'permissive',
        };

        expect(
            coordinator.getAdmissionDecision([permissiveLeft])
                .yieldingVehicleIds,
        ).not.toContain('side');
    });

    it('makes a permissive left turn yield to an approaching protected movement', () => {
        const { coordinator, main, side } = createMainAndSideJunction();
        const decision = coordinator.getAdmissionDecision([
            {
                ...createWaitingSide(side, 3),
                signalAdmission: 'permissive',
            },
            {
                ...createOncomingMain(main, 2),
                signalAdmission: 'protected',
            },
        ]);

        expect(decision.yieldingVehicleIds).toContain('side');
    });

    it('uses the priority graph to yield to an unsignalized oncoming straight movement', () => {
        const { coordinator, main, side } = createMainAndSideJunction();
        const decision = coordinator.getAdmissionDecision([
            {
                ...createWaitingSide(side, 3),
                signalAdmission: 'permissive',
            },
            createOncomingMain(main, 2),
        ]);

        expect(decision.yieldingVehicleIds).toContain('side');
    });

    it('keeps permissive entry clear of a committed conflicting vehicle', () => {
        const { coordinator, main, side } = createMainAndSideJunction();
        const decision = coordinator.getAdmissionDecision([
            {
                ...createWaitingSide(side, 3),
                signalAdmission: 'permissive',
            },
            {
                ...createApproach(main, 2, true, 'committed'),
                coordinationSeconds: 0,
                signalAdmission: 'stopped',
                speed: 2,
            },
        ]);

        expect(decision.yieldingVehicleIds).toContain('side');
    });

    it('does not offer a courtesy waiver to a permissive signal movement', () => {
        const graph: LaneGraph = buildLaneGraph(createEqualCrossNetwork());
        const main = graph.connections.find(
            (connection) =>
                connection.sourceLaneId === 'east-road:forward:0' &&
                connection.movement === 'straight',
        );
        const side = graph.connections.find(
            (connection) =>
                connection.sourceLaneId === 'west-road:forward:0' &&
                connection.movement === 'left',
        );
        if (main === undefined || side === undefined) {
            throw new Error(
                'Expected the oncoming straight and left movements.',
            );
        }
        const coordinator = new JunctionCoordinator(
            graph,
            DEFAULT_FIXED_STEP_SECONDS,
            [],
            createCourtesyConfiguration({
                averageAcceptanceProbability: 1,
                minimumWaitingSeconds: 0,
            }),
        );
        const decision = coordinator.getAdmissionDecision([
            {
                ...createWaitingSide(side, 3),
                signalAdmission: 'permissive',
            },
            createArrivingMain(main, 'main'),
        ]);

        expect(decision.yieldingVehicleIds).toContain('side');
        expect(decision.courtesyOfferedYieldingVehicleIds).not.toContain(
            'main',
        );
        expect(coordinator.getCourtesyDiagnostics().opportunities).toBe(0);
    });

    it('continues yielding to each consecutive priority vehicle until the gap is safe', () => {
        const { coordinator, main, side } = createMainAndSideJunction();
        const permissiveLeft: JunctionVehicleState = {
            ...createWaitingSide(side, 3),
            signalAdmission: 'permissive',
        };
        const firstPriorityVehicle: JunctionVehicleState = {
            ...createOncomingMain(main, 1),
            id: 'first-priority',
            signalAdmission: 'protected',
        };
        const secondPriorityVehicle: JunctionVehicleState = {
            ...createOncomingMain(main, 3.2),
            id: 'second-priority',
            signalAdmission: 'protected',
        };

        expect(
            coordinator.getAdmissionDecision([
                permissiveLeft,
                firstPriorityVehicle,
                secondPriorityVehicle,
            ]).yieldingVehicleIds,
        ).toContain('side');
        expect(
            coordinator.getAdmissionDecision([
                permissiveLeft,
                secondPriorityVehicle,
            ]).yieldingVehicleIds,
        ).toContain('side');
        expect(
            coordinator.getAdmissionDecision([
                permissiveLeft,
                { ...secondPriorityVehicle, coordinationSeconds: 3.6 },
            ]).yieldingVehicleIds,
        ).not.toContain('side');
    });

    it('allows a permissive turn when a priority vehicle arrives after its clearance gap', () => {
        const { coordinator, main, side } = createMainAndSideJunction();
        const decision = coordinator.getAdmissionDecision([
            {
                ...createWaitingSide(side, 3),
                signalAdmission: 'permissive',
            },
            {
                ...createOncomingMain(main, 3.6),
                signalAdmission: 'protected',
            },
        ]);

        expect(decision.yieldingVehicleIds).not.toContain('side');
    });

    it('does not grant a newly committed permissive turn into an unsafe gap but lets an existing grant clear', () => {
        const { coordinator, main, side } = createMainAndSideJunction();
        const permissiveLeft: JunctionVehicleState = {
            ...createWaitingSide(side, 3, true),
            signalAdmission: 'permissive',
        };
        const priorityStraight: JunctionVehicleState = {
            ...createOncomingMain(main, 1),
            signalAdmission: 'protected',
        };

        expect(
            coordinator.getAdmissionDecision([permissiveLeft, priorityStraight])
                .yieldingVehicleIds,
        ).toContain('side');

        const existingGrantCoordinator =
            createMainAndSideJunction().coordinator;
        const uncommittedLeft: JunctionVehicleState = {
            ...permissiveLeft,
            isCommittedToEntry: false,
        };
        expect(
            existingGrantCoordinator.getAdmissionDecision([uncommittedLeft])
                .yieldingVehicleIds,
        ).not.toContain('side');
        expect(
            existingGrantCoordinator.getAdmissionDecision([
                permissiveLeft,
                priorityStraight,
            ]).yieldingVehicleIds,
        ).not.toContain('side');
    });

    it('does not let a permissive grant overlap another conflicting permissive movement', () => {
        const { coordinator, main, side } = createMainAndSideJunction();
        const decision = coordinator.getAdmissionDecision([
            {
                ...createWaitingSide(side, 3),
                signalAdmission: 'permissive',
            },
            {
                ...createApproach(main, 1, false, 'conflicting'),
                clearanceSeconds: 3,
                coordinationSeconds: 0,
                signalAdmission: 'permissive',
                speed: 0,
            },
        ]);

        expect(
            ['side', 'conflicting'].filter((id) =>
                decision.yieldingVehicleIds.has(id),
            ),
        ).toHaveLength(1);
    });

    it('allows compatible permissive opposing movements to proceed together', () => {
        const graph: LaneGraph = buildLaneGraph(createEqualCrossNetwork());
        const coordinator = new JunctionCoordinator(graph);
        const westbound = findConnectionBetween(
            graph,
            'west-road:forward:0',
            'east-road:backward:0',
        );
        const eastbound = findConnectionBetween(
            graph,
            'east-road:forward:0',
            'west-road:backward:0',
        );
        const decision = coordinator.getAdmissionDecision([
            {
                ...createApproach(westbound, 1, false, 'westbound'),
                clearanceSeconds: 3,
                coordinationSeconds: 0,
                signalAdmission: 'permissive',
                speed: 0,
            },
            {
                ...createApproach(eastbound, 1, false, 'eastbound'),
                clearanceSeconds: 3,
                coordinationSeconds: 0,
                signalAdmission: 'permissive',
                speed: 0,
            },
        ]);

        expect(decision.yieldingVehicleIds).not.toContain('westbound');
        expect(decision.yieldingVehicleIds).not.toContain('eastbound');
    });

    it('keeps permissive movement stopped for an occupied junction or a blocked receiving lane', () => {
        const { coordinator, main, side } = createMainAndSideJunction();
        const permissiveLeft: JunctionVehicleState = {
            ...createWaitingSide(side, 3),
            signalAdmission: 'permissive',
        };

        expect(
            coordinator.getAdmissionDecision([
                permissiveLeft,
                {
                    connectionId: main.id,
                    id: 'occupant',
                    isInConnection: true,
                },
            ]).yieldingVehicleIds,
        ).toContain('side');
        expect(
            coordinator.getAdmissionDecision(
                [permissiveLeft],
                new Set([side.id]),
            ).yieldingVehicleIds,
        ).toContain('side');
    });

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

        const nextDecision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision([priorityApproach, minorApproach]);

        expect(nextDecision.yieldingVehicleIds).not.toContain('priority');
        expect(nextDecision.yieldingVehicleIds).toContain('minor');
    });

    it('measures the merge fairness threshold in simulation seconds', () => {
        const getMinorDecision: (fixedStepSeconds: number) => boolean = (
            fixedStepSeconds: number,
        ): boolean => {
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

    it('never lets merge fairness override a merge ordered by road weight', () => {
        const { blocker, coordinator, minor, priority } =
            createWeightedMergeJunction();
        const minorApproach: JunctionVehicleState = createApproach(
            minor,
            1,
            false,
            'minor',
        );

        // The minor approach waits 2 s behind a conflicting vehicle, far beyond
        // the 0.5 s merge fairness threshold.
        for (let tick: number = 0; tick < 120; tick += 1) {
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

        const decision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision([
                createApproach(priority, 1, false, 'priority'),
                minorApproach,
            ]);

        expect(decision.yieldingVehicleIds).toContain('minor');
        expect(decision.yieldingVehicleIds).not.toContain('priority');
    });

    describe('oncoming vehicles on a heavier road', () => {
        it('makes a lighter road wait for a heavier road vehicle that would arrive before it clears', () => {
            const { coordinator, main, side } = createMainAndSideJunction();
            const decision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    createWaitingSide(side, 3),
                    createOncomingMain(main, 2),
                ]);

            expect(decision.yieldingVehicleIds).toContain('side');
        });

        it('lets the lighter road go when the heavier road vehicle arrives after the gap', () => {
            const { coordinator, main, side } = createMainAndSideJunction();
            const decision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    createWaitingSide(side, 3),
                    createOncomingMain(main, 3.6),
                ]);

            expect(decision.yieldingVehicleIds).not.toContain('side');
        });

        it('does not wait for a heavier road vehicle that is standing or blocked', () => {
            const { coordinator, main, side } = createMainAndSideJunction();

            expect(
                coordinator.getAdmissionDecision([
                    createWaitingSide(side, 3),
                    createOncomingMain(main, 1, 0.1),
                ]).yieldingVehicleIds,
            ).not.toContain('side');
            expect(
                coordinator.getAdmissionDecision(
                    [createWaitingSide(side, 3), createOncomingMain(main, 1)],
                    new Set([main.id]),
                ).yieldingVehicleIds,
            ).not.toContain('side');
        });

        it('keeps a vehicle going that can no longer stop comfortably', () => {
            const { coordinator, main, side } = createMainAndSideJunction();
            const decision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    createWaitingSide(side, 3, true),
                    createOncomingMain(main, 1),
                ]);

            expect(decision.yieldingVehicleIds).not.toContain('side');
        });

        it('revokes the grant of a lighter road vehicle when a heavier road vehicle arrives', () => {
            const { coordinator, main, side } = createMainAndSideJunction();
            const waitingSide: JunctionVehicleState = createWaitingSide(
                side,
                3,
            );

            expect(
                coordinator.getAdmissionDecision([waitingSide])
                    .yieldingVehicleIds,
            ).not.toContain('side');

            const decision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    waitingSide,
                    {
                        ...createApproach(main, 2, false, 'main'),
                        coordinationSeconds: 0,
                        speed: 2,
                    },
                ]);

            expect(decision.yieldingVehicleIds).toContain('side');
            expect(decision.yieldingVehicleIds).not.toContain('main');
        });

        it('does not count a lighter road vehicle as deadlocked while it waits', () => {
            const { coordinator, main, side } = createMainAndSideJunction();
            const decision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    createWaitingSide(side, 3),
                    createOncomingMain(main, 2),
                ]);

            expect(decision.deadlockBreakResolutions).toBe(0);
            expect(decision.yieldingVehicleIds).toContain('side');
        });

        it('ignores distant vehicles of equal weight', () => {
            const graph: LaneGraph = createTJunctionGraph(
                'two-lane',
                'two-lane',
            );
            const coordinator = new JunctionCoordinator(graph);
            const first: LaneConnection = findConnectionBetween(
                graph,
                'west-road:forward:0',
                'east-road:forward:0',
            );
            const second: LaneConnection = findConnectionBetween(
                graph,
                'north-road:forward:0',
                'east-road:forward:0',
            );
            const decision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    createWaitingSide(second, 3),
                    createOncomingMain(first, 1),
                ]);

            // Equal roads use priority to the right, which can form cycles, so
            // only road weight triggers waiting for distant vehicles.
            expect(decision.yieldingVehicleIds).not.toContain('side');
        });
    });

    describe('courtesy for a long-waiting vehicle', () => {
        const courtesyWaitSteps: number = Math.round(
            10 / DEFAULT_FIXED_STEP_SECONDS,
        );

        it('makes an arriving vehicle with priority let a long-waiting side road vehicle go first', () => {
            const { coordinator, main, side } = createMainAndSideJunction();
            const waitingSide: JunctionVehicleState = createWaitingSide(
                side,
                3,
            );
            const arrivingMain: JunctionVehicleState = createArrivingMain(
                main,
                'main',
            );

            for (let tick: number = 1; tick < courtesyWaitSteps; tick += 1) {
                expect(
                    coordinator.getAdmissionDecision([
                        waitingSide,
                        arrivingMain,
                    ]).yieldingVehicleIds,
                ).toContain('side');
            }

            const decision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([waitingSide, arrivingMain]);

            expect(decision.yieldingVehicleIds).toContain('side');
            expect(decision.yieldingVehicleIds).not.toContain('main');
            expect(decision.givingWayVehicleIds.size).toBe(0);
        });

        it('lets a vehicle with priority that can no longer brake comfortably pass first', () => {
            const { coordinator, main, side } = createMainAndSideJunction();
            const waitingSide: JunctionVehicleState = createWaitingSide(
                side,
                3,
            );

            for (let tick: number = 1; tick < courtesyWaitSteps; tick += 1) {
                coordinator.getAdmissionDecision([
                    waitingSide,
                    createArrivingMain(main, 'main'),
                ]);
            }

            const committedDecision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    waitingSide,
                    {
                        ...createArrivingMain(main, 'committed-main'),
                        approachDistance: 0.4,
                        isCommittedToEntry: true,
                    },
                ]);

            expect(committedDecision.yieldingVehicleIds).toContain('side');
            expect(committedDecision.yieldingVehicleIds).not.toContain(
                'committed-main',
            );
            expect(committedDecision.givingWayVehicleIds.size).toBe(0);

            // A multilane junction never creates voluntary courtesy.
            const nextDecision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    waitingSide,
                    createArrivingMain(main, 'next-main'),
                ]);

            expect(nextDecision.yieldingVehicleIds).toContain('side');
            expect(nextDecision.givingWayVehicleIds.size).toBe(0);
        });

        it('keeps priority while a standing vehicle jams the receiving lane of the waiting vehicle', () => {
            const { coordinator, main, side } = createMainAndSideJunction();
            const waitingSide: JunctionVehicleState = createWaitingSide(
                side,
                3,
            );
            const arrivingMain: JunctionVehicleState = createArrivingMain(
                main,
                'main',
            );
            const blocked: ReadonlySet<string> = new Set([side.id]);

            for (let tick: number = 0; tick < courtesyWaitSteps; tick += 1) {
                coordinator.getAdmissionDecision(
                    [waitingSide, arrivingMain],
                    blocked,
                );
            }

            const jammedDecision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision(
                    [waitingSide, arrivingMain],
                    blocked,
                );

            expect(jammedDecision.yieldingVehicleIds).not.toContain('main');
            expect(jammedDecision.givingWayVehicleIds.size).toBe(0);

            // A passing vehicle does not enable courtesy at this wide junction.
            const passingDecision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision(
                    [waitingSide, arrivingMain],
                    blocked,
                    new Set(),
                );

            expect(passingDecision.yieldingVehicleIds).toContain('side');
            expect(passingDecision.givingWayVehicleIds.size).toBe(0);
        });

        it('lets a long-waiting vehicle at a YIELD sign go first', () => {
            const network: RoadNetwork = createTJunctionNetwork(
                'two-lane',
                'two-lane',
            );
            const graph: LaneGraph = buildLaneGraph(network);
            const placement: TrafficSignPlacement | undefined =
                createTrafficSignPlacements(network, graph).find(
                    (candidate) =>
                        candidate.nodeId === 'center' &&
                        candidate.segmentId === 'north-road',
                );

            if (placement === undefined) {
                throw new Error('Expected a sign placement on north-road.');
            }

            const coordinator: JunctionCoordinator = new JunctionCoordinator(
                graph,
                DEFAULT_FIXED_STEP_SECONDS,
                [],
                undefined,
                [
                    {
                        control: 'yield',
                        nodeId: placement.nodeId,
                        segmentId: placement.segmentId,
                    },
                ],
            );
            const main: LaneConnection = findConnectionBetween(
                graph,
                'west-road:forward:0',
                'east-road:forward:0',
            );
            const side: LaneConnection = findConnectionBetween(
                graph,
                'north-road:forward:0',
                'east-road:forward:0',
            );
            const waitingSide: JunctionVehicleState = {
                ...createWaitingSide(side, 3),
                approachControl: 'yield',
            };
            const arrivingMain: JunctionVehicleState = createArrivingMain(
                main,
                'main',
            );

            for (let tick: number = 2; tick < courtesyWaitSteps; tick += 1) {
                coordinator.getAdmissionDecision([waitingSide, arrivingMain]);
            }

            expect(
                coordinator.getAdmissionDecision([waitingSide, arrivingMain])
                    .yieldingVehicleIds,
            ).toContain('side');

            const decision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([waitingSide, arrivingMain]);

            expect(decision.yieldingVehicleIds).toContain('side');
            expect(decision.givingWayVehicleIds.size).toBe(0);
        });
    });

    it('defers only the agreeing priority driver at an eligible small junction', () => {
        const graph: LaneGraph = buildLaneGraph(
            createEligibleTJunctionNetwork(),
        );
        const coordinator: JunctionCoordinator = new JunctionCoordinator(
            graph,
            1,
            [],
            createCourtesyConfiguration({
                averageAcceptanceProbability: 1,
            }),
        );
        const main: LaneConnection = findConnectionBetween(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const side: LaneConnection = findConnectionBetween(
            graph,
            'north-road:forward:0',
            'east-road:forward:0',
        );
        const waitingSide: JunctionVehicleState = {
            ...createApproach(side, 0.3, false, 'side'),
            clearanceSeconds: 3,
            coordinationSeconds: 0,
            speed: 0,
        };
        const arrivingMain: JunctionVehicleState = {
            ...createApproach(main, 2, false, 'main'),
            clearanceSeconds: 3,
            coordinationSeconds: 0,
            speed: 2,
        };

        for (let tick: number = 0; tick < 14; tick += 1) {
            expect(
                coordinator.getAdmissionDecision([waitingSide, arrivingMain])
                    .yieldingVehicleIds,
            ).toContain('side');
        }

        const decision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision([waitingSide, arrivingMain]);

        expect(decision.yieldingVehicleIds).not.toContain('side');
        expect(decision.yieldingVehicleIds).toContain('main');
        expect(decision.courtesyOfferedYieldingVehicleIds).toEqual(
            new Set(['main']),
        );
    });

    it('preserves mandatory STOP completion before courtesy-assisted admission', () => {
        const network: RoadNetwork = createEligibleTJunctionNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const stopPlacement: TrafficSignPlacement | undefined =
            createTrafficSignPlacements(network, graph).find(
                (placement) =>
                    placement.nodeId === 'center' &&
                    placement.segmentId === 'north-road',
            );

        if (stopPlacement === undefined) {
            throw new Error('Expected a STOP placement on north-road.');
        }

        const coordinator: JunctionCoordinator = new JunctionCoordinator(
            graph,
            1,
            [],
            createCourtesyConfiguration({
                averageAcceptanceProbability: 1,
            }),
            [
                {
                    control: 'stop',
                    nodeId: stopPlacement.nodeId,
                    segmentId: stopPlacement.segmentId,
                },
            ],
        );
        const main: LaneConnection = findConnectionBetween(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const side: LaneConnection = findConnectionBetween(
            graph,
            'north-road:forward:0',
            'east-road:forward:0',
        );
        const waitingSide: JunctionVehicleState = {
            ...createApproach(side, 0.3, false, 'side'),
            approachControl: 'stop',
            clearanceSeconds: 3,
            coordinationSeconds: 0,
            hasCompletedStop: false,
            speed: 0,
        };
        const arrivingMain: JunctionVehicleState = {
            ...createApproach(main, 2, false, 'main'),
            clearanceSeconds: 3,
            coordinationSeconds: 0,
            speed: 2,
        };

        for (let tick: number = 0; tick < 15; tick += 1) {
            coordinator.getAdmissionDecision([waitingSide, arrivingMain]);
        }

        expect(
            coordinator.getAdmissionDecision([waitingSide, arrivingMain])
                .yieldingVehicleIds,
        ).toContain('side');
        expect(
            coordinator.getAdmissionDecision([
                { ...waitingSide, hasCompletedStop: true },
                arrivingMain,
            ]).yieldingVehicleIds,
        ).not.toContain('side');
    });

    it('keeps a courtesy receiver waiting for another occupied conflict', () => {
        const graph: LaneGraph = buildLaneGraph(
            createEligibleTJunctionNetwork(),
        );
        const coordinator: JunctionCoordinator = new JunctionCoordinator(
            graph,
            1,
            [],
            createCourtesyConfiguration({
                averageAcceptanceProbability: 1,
            }),
        );
        const main: LaneConnection = findConnectionBetween(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const side: LaneConnection = findConnectionBetween(
            graph,
            'north-road:forward:0',
            'east-road:forward:0',
        );
        const waitingSide: JunctionVehicleState = {
            ...createApproach(side, 0.3, false, 'side'),
            clearanceSeconds: 3,
            coordinationSeconds: 0,
            speed: 0,
        };
        const arrivingMain: JunctionVehicleState = {
            ...createApproach(main, 2, false, 'main'),
            clearanceSeconds: 3,
            coordinationSeconds: 0,
            speed: 2,
        };
        const occupiedConflict: JunctionVehicleState = {
            connectionId: main.id,
            id: 'occupied',
            isInConnection: true,
            receivingLaneId: main.targetLaneId,
        };

        for (let tick: number = 0; tick < 15; tick += 1) {
            coordinator.getAdmissionDecision([
                waitingSide,
                arrivingMain,
                occupiedConflict,
            ]);
        }

        const decision: JunctionAdmissionDecision =
            coordinator.getAdmissionDecision([
                waitingSide,
                arrivingMain,
                occupiedConflict,
            ]);

        expect(decision.yieldingVehicleIds).toContain('side');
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

    describe('deadlock break', () => {
        it('keeps a side road follower behind the main road vehicle that waits for the junction to clear', () => {
            const { coordinator, graph, main, side } =
                createMainAndSideJunction();
            const leftTurn: LaneConnection = findConnectionFrom(
                graph,
                'north-road:forward:0',
                'west-road:backward:',
            );
            const sideLeader: JunctionVehicleState = {
                connectionId: leftTurn.id,
                id: 'side-leader',
                isInConnection: true,
                receivingLaneId: leftTurn.targetLaneId,
            };
            const waitingMain: JunctionVehicleState = createStandingApproach(
                main,
                'main',
            );
            const sideFollower: JunctionVehicleState = createStandingApproach(
                side,
                'side',
            );

            expect(coordinator.yieldsTo(waitingMain, sideLeader)).toBe(true);
            expect(coordinator.yieldsTo(sideFollower, sideLeader)).toBe(false);
            expect(coordinator.yieldsTo(sideFollower, waitingMain)).toBe(true);

            const whileOccupied: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    sideLeader,
                    waitingMain,
                    sideFollower,
                ]);

            expect(whileOccupied.deadlockBreakResolutions).toBe(0);
            expect(whileOccupied.yieldingVehicleIds).toContain('main');
            expect(whileOccupied.yieldingVehicleIds).toContain('side');

            const afterLeaderLeft: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([waitingMain, sideFollower]);

            expect(afterLeaderLeft.yieldingVehicleIds).not.toContain('main');
            expect(afterLeaderLeft.yieldingVehicleIds).toContain('side');
        });
    });

    describe('oncoming vehicles behind a standing vehicle', () => {
        it('does not make a left turn wait for an oncoming vehicle that queues behind a standing vehicle', () => {
            const graph: LaneGraph = buildLaneGraph(createEqualCrossNetwork());
            const coordinator = new JunctionCoordinator(graph);
            const westLeft: LaneConnection = findConnectionBetween(
                graph,
                'west-road:forward:0',
                'south-road:backward:0',
            );
            const eastLeft: LaneConnection = findConnectionBetween(
                graph,
                'east-road:forward:0',
                'north-road:backward:0',
            );
            const westStraight: LaneConnection = findConnectionBetween(
                graph,
                'west-road:forward:0',
                'east-road:backward:0',
            );
            const eastStraight: LaneConnection = findConnectionBetween(
                graph,
                'east-road:forward:0',
                'west-road:backward:0',
            );
            const westQueued: JunctionVehicleState = {
                ...createOncomingMain(westStraight, 1),
                approachDistance: 6,
                id: 'west-queued',
            };
            const eastQueued: JunctionVehicleState = {
                ...createOncomingMain(eastStraight, 1),
                approachDistance: 6,
                id: 'east-queued',
            };

            // Each left turn would wait for the vehicle behind the other one,
            // and no vehicle could go until courtesy.
            const decision: JunctionAdmissionDecision =
                coordinator.getAdmissionDecision([
                    {
                        ...createStandingApproach(westLeft, 'west-left'),
                        clearanceSeconds: 3,
                    },
                    {
                        ...createStandingApproach(eastLeft, 'east-left'),
                        clearanceSeconds: 3,
                    },
                    westQueued,
                    eastQueued,
                ]);

            expect(
                ['west-left', 'east-left'].filter((id) =>
                    decision.yieldingVehicleIds.has(id),
                ),
            ).toHaveLength(1);
        });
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
 * Finds two merging movements that no right-of-way rule can order and a third
 * movement that conflicts with both of them.
 *
 * The west and north-west roads meet at about 24 degrees, too narrow to tell
 * which one is on the right, and both continue straight into the east road.
 * Their merge stays unresolved, so only merge fairness can order it.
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
            { id: 'north-west', point: { x: -10, z: 4.5 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'south', point: { x: 0, z: -10 } },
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
                id: 'north-west-road',
                startNodeId: 'north-west',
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
    const conflictsWith: (first: string, second: string) => boolean = (
        first: string,
        second: string,
    ): boolean =>
        decisions.some(
            (decision) =>
                (decision.firstConnectionId === first &&
                    decision.secondConnectionId === second) ||
                (decision.firstConnectionId === second &&
                    decision.secondConnectionId === first),
        );

    for (const decision of decisions) {
        if (
            decision.conflict.type !== 'merging' ||
            decision.decision !== 'unresolved'
        ) {
            continue;
        }

        // Unresolved pairs fall back to a stable connection ID order.
        const isFirstYielding: boolean =
            decision.firstConnectionId.localeCompare(
                decision.secondConnectionId,
            ) > 0;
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

/**
 * Finds a merge where a one-lane side road yields to a four-lane main road and
 * a movement that conflicts with the side-road movement.
 */
function createWeightedMergeJunction(): {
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
                profile: 'four-lane',
            },
            {
                id: 'east-road',
                startNodeId: 'center',
                endNodeId: 'east',
                profile: 'four-lane',
            },
            {
                id: 'south-road',
                startNodeId: 'south',
                endNodeId: 'center',
                profile: 'one-way-one-lane',
            },
            {
                id: 'north-road',
                startNodeId: 'center',
                endNodeId: 'north',
                profile: 'four-lane',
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

    for (const decision of decisions) {
        if (
            decision.conflict.type !== 'merging' ||
            decision.reason !== 'priority-to-heavier-road'
        ) {
            continue;
        }

        const [minorId, priorityId] =
            decision.decision === 'first-yields'
                ? [decision.firstConnectionId, decision.secondConnectionId]
                : [decision.secondConnectionId, decision.firstConnectionId];
        const minor: LaneConnection | undefined = connectionsById.get(minorId);
        const priority: LaneConnection | undefined =
            connectionsById.get(priorityId);
        const blockerDecision: IntersectionPriorityDecisionEntry | undefined =
            decisions.find(
                (candidate) =>
                    candidate !== decision &&
                    (candidate.firstConnectionId === minorId ||
                        candidate.secondConnectionId === minorId),
            );
        const blocker: LaneConnection | undefined = connectionsById.get(
            blockerDecision?.firstConnectionId === minorId
                ? blockerDecision.secondConnectionId
                : (blockerDecision?.firstConnectionId ?? ''),
        );

        if (
            minor !== undefined &&
            priority !== undefined &&
            blocker !== undefined
        ) {
            return {
                blocker,
                coordinator: new JunctionCoordinator(graph),
                minor,
                priority,
            };
        }
    }

    throw new Error('Failed to find the weighted merge junction fixture.');
}

/**
 * Builds a T junction where a four-lane main road crosses into a two-lane side
 * road.
 * The side movement yields to the main movement because of road weight.
 */
function createMainAndSideJunction(): {
    readonly coordinator: JunctionCoordinator;
    readonly graph: LaneGraph;
    readonly main: LaneConnection;
    readonly side: LaneConnection;
} {
    const graph: LaneGraph = createTJunctionGraph('four-lane', 'two-lane');
    const main: LaneConnection = findConnectionBetween(
        graph,
        'west-road:forward:0',
        'east-road:forward:0',
    );
    const side: LaneConnection = findConnectionBetween(
        graph,
        'north-road:forward:0',
        'east-road:forward:0',
    );

    return { coordinator: new JunctionCoordinator(graph), graph, main, side };
}

function createTJunctionGraph(
    mainProfile: 'four-lane' | 'two-lane',
    sideProfile: 'four-lane' | 'two-lane',
): LaneGraph {
    return buildLaneGraph(createTJunctionNetwork(mainProfile, sideProfile));
}

function createTJunctionNetwork(
    mainProfile: 'four-lane' | 'two-lane',
    sideProfile: 'four-lane' | 'two-lane',
): RoadNetwork {
    return {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
        ],
        segments: [
            {
                id: 'west-road',
                startNodeId: 'west',
                endNodeId: 'center',
                profile: mainProfile,
            },
            {
                id: 'east-road',
                startNodeId: 'center',
                endNodeId: 'east',
                profile: mainProfile,
            },
            {
                id: 'north-road',
                startNodeId: 'north',
                endNodeId: 'center',
                profile: sideProfile,
            },
        ],
    };
}

function createEligibleTJunctionNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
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
                id: 'north-road',
                startNodeId: 'north',
                endNodeId: 'center',
                profile: 'one-way-one-lane',
            },
        ],
    };
}

function findConnectionBetween(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): LaneConnection {
    const connection: LaneConnection | undefined = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === sourceLaneId &&
            candidate.targetLaneId === targetLaneId,
    );

    if (connection === undefined) {
        throw new Error(`Expected ${sourceLaneId} to ${targetLaneId}.`);
    }

    return connection;
}

function findConnectionFrom(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLanePrefix: string,
): LaneConnection {
    const connection: LaneConnection | undefined = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === sourceLaneId &&
            candidate.targetLaneId.startsWith(targetLanePrefix),
    );

    if (connection === undefined) {
        throw new Error(`Expected ${sourceLaneId} to ${targetLanePrefix}.`);
    }

    return connection;
}

/**
 * Creates two equal two-lane roads that cross each other.
 * Every road ends at the centre, so its forward lane approaches the junction.
 */
function createEqualCrossNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 0, z: -10 } },
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
        ],
        segments: ['north', 'south', 'west', 'east'].map((id) => ({
            id: `${id}-road`,
            startNodeId: id,
            endNodeId: 'center',
            profile: 'two-lane',
        })),
    };
}

function createRightHandPriorityJunction(): {
    readonly coordinator: JunctionCoordinator;
    readonly priority: LaneConnection;
    readonly yielding: LaneConnection;
} {
    const graph: LaneGraph = buildLaneGraph(createEqualCrossNetwork());
    const priorityDecision: IntersectionPriorityDecisionEntry | undefined =
        buildIntersectionPriorities(
            graph,
            buildIntersectionConflicts(graph),
        ).decisions.find(
            (candidate) =>
                candidate.reason === 'priority-to-right' &&
                candidate.decision !== 'unresolved',
        );

    if (priorityDecision === undefined) {
        throw new Error('Expected a right-hand priority conflict.');
    }

    const yieldingConnectionId: string =
        priorityDecision.decision === 'first-yields'
            ? priorityDecision.firstConnectionId
            : priorityDecision.secondConnectionId;
    const priorityConnectionId: string =
        priorityDecision.decision === 'first-yields'
            ? priorityDecision.secondConnectionId
            : priorityDecision.firstConnectionId;
    const yielding: LaneConnection | undefined = graph.connections.find(
        (connection) => connection.id === yieldingConnectionId,
    );
    const priority: LaneConnection | undefined = graph.connections.find(
        (connection) => connection.id === priorityConnectionId,
    );

    if (yielding === undefined || priority === undefined) {
        throw new Error('Expected both connections in the priority conflict.');
    }

    return { coordinator: new JunctionCoordinator(graph), priority, yielding };
}

function createOccupiedPriorityJunction(): {
    readonly coordinator: JunctionCoordinator;
    readonly priority: LaneConnection;
    readonly yielding: LaneConnection;
    readonly occupant: LaneConnection;
} {
    const graph = buildLaneGraph(NARROWING_JUNCTION_NETWORK);
    const controls = [
        {
            control: 'yield' as const,
            nodeId: 'residential-junction',
            segmentId: 'western-connection',
        },
        {
            control: 'yield' as const,
            nodeId: 'residential-junction',
            segmentId: 'western-main',
        },
    ];
    const decisions = buildIntersectionPriorities(
        graph,
        buildIntersectionConflicts(graph),
        [],
        controls,
    ).decisions;
    const conflicts = (first: string, second: string): boolean =>
        decisions.some(
            (decision) =>
                (decision.firstConnectionId === first &&
                    decision.secondConnectionId === second) ||
                (decision.firstConnectionId === second &&
                    decision.secondConnectionId === first),
        );
    for (const decision of decisions) {
        if (
            decision.nodeId !== 'residential-junction' ||
            decision.reason !== 'traffic-sign-control'
        )
            continue;
        const yieldingId =
            decision.decision === 'first-yields'
                ? decision.firstConnectionId
                : decision.secondConnectionId;
        const priorityId =
            decision.decision === 'first-yields'
                ? decision.secondConnectionId
                : decision.firstConnectionId;
        const yielding = graph.connections.find(
            (connection) => connection.id === yieldingId,
        );
        const priority = graph.connections.find(
            (connection) => connection.id === priorityId,
        );
        const occupant = graph.connections.find(
            (connection) =>
                connection.nodeId === 'residential-junction' &&
                connection.id !== yieldingId &&
                connection.id !== priorityId &&
                conflicts(connection.id, priorityId) &&
                !conflicts(connection.id, yieldingId),
        );
        if (yielding && priority && occupant) {
            return {
                coordinator: new JunctionCoordinator(
                    graph,
                    undefined,
                    [],
                    undefined,
                    controls,
                ),
                priority,
                yielding,
                occupant,
            };
        }
    }
    throw new Error(
        'Expected an occupied movement that blocks only the priority approach.',
    );
}

function createMultipleBlockedPriorityJunction(): {
    readonly blockedPriorities: readonly LaneConnection[];
    readonly coordinator: JunctionCoordinator;
    readonly yielding: LaneConnection;
} {
    const graph: LaneGraph = buildLaneGraph(createEqualCrossNetwork());
    const priorityDecisions: readonly IntersectionPriorityDecisionEntry[] =
        buildIntersectionPriorities(
            graph,
            buildIntersectionConflicts(graph),
        ).decisions.filter(
            (decision) =>
                decision.reason === 'priority-to-right' &&
                decision.decision !== 'unresolved',
        );
    const connectionsById: ReadonlyMap<string, LaneConnection> = new Map(
        graph.connections.map((connection) => [connection.id, connection]),
    );
    const prioritiesByYieldingConnection: Map<string, Set<string>> = new Map();

    for (const decision of priorityDecisions) {
        const yieldingConnectionId: string =
            decision.decision === 'first-yields'
                ? decision.firstConnectionId
                : decision.secondConnectionId;
        const priorityConnectionId: string =
            decision.decision === 'first-yields'
                ? decision.secondConnectionId
                : decision.firstConnectionId;
        const priorities: Set<string> =
            prioritiesByYieldingConnection.get(yieldingConnectionId) ??
            new Set();
        priorities.add(priorityConnectionId);
        prioritiesByYieldingConnection.set(yieldingConnectionId, priorities);
    }

    for (const [
        yieldingConnectionId,
        priorityConnectionIds,
    ] of prioritiesByYieldingConnection) {
        if (priorityConnectionIds.size < 2) {
            continue;
        }

        const yielding: LaneConnection | undefined =
            connectionsById.get(yieldingConnectionId);
        const blockedPriorities: LaneConnection[] = [
            ...priorityConnectionIds,
        ].flatMap((connectionId) => {
            const connection: LaneConnection | undefined =
                connectionsById.get(connectionId);
            return connection === undefined ? [] : [connection];
        });

        if (yielding !== undefined && blockedPriorities.length >= 2) {
            return {
                blockedPriorities,
                coordinator: new JunctionCoordinator(graph),
                yielding,
            };
        }
    }

    throw new Error(
        'Expected one movement yielding to two priority movements.',
    );
}

function findRightTurnConflict(
    graph: LaneGraph,
    otherMovementType: 'left' | 'straight',
): {
    readonly otherMovement: LaneConnection;
    readonly rightTurn: LaneConnection;
} {
    const conflicts = buildIntersectionConflicts(graph).conflicts;
    for (const rightTurn of graph.connections) {
        if (rightTurn.nodeId !== 'center' || rightTurn.movement !== 'right') {
            continue;
        }

        const conflict = conflicts.find((candidate) => {
            const otherConnectionId =
                candidate.firstConnectionId === rightTurn.id
                    ? candidate.secondConnectionId
                    : candidate.secondConnectionId === rightTurn.id
                      ? candidate.firstConnectionId
                      : null;
            return graph.connections.some(
                (connection) =>
                    connection.id === otherConnectionId &&
                    connection.movement === otherMovementType,
            );
        });
        const otherMovement =
            conflict === undefined
                ? undefined
                : graph.connections.find(
                      (connection) =>
                          connection.id ===
                          (conflict.firstConnectionId === rightTurn.id
                              ? conflict.secondConnectionId
                              : conflict.firstConnectionId),
                  );
        if (conflict !== undefined && otherMovement !== undefined) {
            return { otherMovement, rightTurn };
        }
    }

    throw new Error(
        `Expected a right turn conflicting with ${otherMovementType}.`,
    );
}

function createSignalApproach(
    connection: LaneConnection,
    id: string,
    signalAdmission: TrafficSignalAdmission,
    speed: number,
    coordinationSeconds: number,
): JunctionVehicleState {
    return {
        ...createApproach(connection, 0.5, false, id),
        clearanceSeconds: 2,
        coordinationSeconds,
        hasCompletedStop: true,
        signalAdmission,
        speed,
    };
}

/**
 * Creates a vehicle that stands at its stop line inside the coordination
 * window.
 */
function createStandingApproach(
    connection: LaneConnection,
    id: string,
): JunctionVehicleState {
    return {
        ...createApproach(connection, 0.5, false, id),
        coordinationSeconds: 0,
        speed: 0,
    };
}

/**
 * Creates a vehicle at the stop line that needs the given time to clear the
 * junction.
 */
function createWaitingSide(
    connection: LaneConnection,
    clearanceSeconds: number,
    isCommittedToEntry: boolean = false,
): JunctionVehicleState {
    return {
        ...createApproach(connection, 0.3, isCommittedToEntry, 'side'),
        clearanceSeconds,
        coordinationSeconds: 0,
        speed: 0,
    };
}

/**
 * Creates a moving vehicle that is still outside the coordination window.
 */
function createOncomingMain(
    connection: LaneConnection,
    coordinationSeconds: number,
    speed: number = 2,
): JunctionVehicleState {
    return {
        ...createApproach(connection, 8, false, 'main'),
        coordinationSeconds,
        isDistant: true,
        speed,
    };
}

/**
 * Creates a moving vehicle inside the coordination window that can still brake
 * comfortably.
 */
function createArrivingMain(
    connection: LaneConnection,
    id: string,
): JunctionVehicleState {
    return {
        ...createApproach(connection, 2, false, id),
        coordinationSeconds: 0,
        speed: 2,
    };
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
