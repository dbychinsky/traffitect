import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import {
    buildLaneGraph,
    type LaneConnection,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import {
    createCourtesyConfiguration,
    findEligibleCourtesyJunctionNodeIds,
    JunctionCourtesyController,
} from '#/traffic/vehicles/junctionCourtesy';
import type { JunctionVehicleState } from '#/traffic/vehicles/junctionCoordinator';

const FIXED_STEP_SECONDS: number = 1;
const CENTER_NODE_ID: string = 'center';

describe('JunctionCourtesyController', () => {
    it('recognizes a two-lane T junction and a compact four-way junction', () => {
        const tJunction: LaneGraph = buildLaneGraph(createEligibleTJunction());
        const fourWay: LaneGraph = buildLaneGraph(createFourWayJunction());

        expect(findEligibleCourtesyJunctionNodeIds(tJunction)).toEqual(
            new Set([CENTER_NODE_ID]),
        );
        expect(findEligibleCourtesyJunctionNodeIds(fourWay)).toEqual(
            new Set([CENTER_NODE_ID]),
        );
    });

    it('allows a single-lane one-way approach', () => {
        const graph: LaneGraph = buildLaneGraph(createEligibleTJunction());
        const controller: JunctionCourtesyController =
            createCourtesyController(graph);
        const side: LaneConnection = findConnection(
            graph,
            'north-road:forward:0',
            'east-road:forward:0',
        );

        expect(controller.isEligibleJunction(CENTER_NODE_ID)).toBe(true);
        expect(side.sourceLaneId).toBe('north-road:forward:0');
    });

    it('rejects a multilane approach, a large junction, signals, and unsupported semantics', () => {
        const multilane: LaneGraph = buildLaneGraph(createMultilaneTJunction());
        const large: LaneGraph = buildLaneGraph(createLargeJunction());
        const compact: LaneGraph = buildLaneGraph(createFourWayJunction());

        expect(findEligibleCourtesyJunctionNodeIds(multilane)).toEqual(
            new Set(),
        );
        expect(findEligibleCourtesyJunctionNodeIds(large)).toEqual(new Set());
        expect(
            findEligibleCourtesyJunctionNodeIds(
                compact,
                createCourtesyConfiguration({
                    signalControlledNodeIds: new Set([CENTER_NODE_ID]),
                }),
            ),
        ).toEqual(new Set());
        expect(
            findEligibleCourtesyJunctionNodeIds(
                compact,
                createCourtesyConfiguration({
                    unsupportedJunctionNodeIds: new Set([CENTER_NODE_ID]),
                }),
            ),
        ).toEqual(new Set());
    });

    it('does not create an opportunity before fifteen seconds of waiting', () => {
        const fixture: CourtesyFixture = createCourtesyFixture();

        for (let tick: number = 0; tick < 14; tick += 1) {
            fixture.controller.advance(fixture.vehicles, fixture.vehicles);
        }

        expect(
            fixture.controller.getEligibleReceivers(
                fixture.vehicles,
                new Set(),
            ),
        ).toEqual([]);
    });

    it('makes a receiver eligible after fifteen seconds of continuous waiting', () => {
        const fixture: CourtesyFixture = createCourtesyFixture();

        for (let tick: number = 0; tick < 15; tick += 1) {
            fixture.controller.advance(fixture.vehicles, fixture.vehicles);
        }

        expect(
            fixture.controller.getEligibleReceivers(
                fixture.vehicles,
                new Set(),
            ),
        ).toEqual([fixture.receiver]);
    });

    it('evaluates a successful opportunity once and creates one agreement', () => {
        const fixture: CourtesyFixture = createCourtesyFixture();
        advanceWaitingThreshold(fixture);

        const events = fixture.controller.evaluateOpportunity(
            fixture.opportunity,
        );

        expect(events.offeredYieldingVehicleIds).toEqual(new Set(['main']));
        expect(fixture.controller.getAgreement(CENTER_NODE_ID)).toMatchObject({
            receivingVehicleId: 'side',
            state: 'offered',
            yieldingVehicleId: 'main',
        });
        expect(fixture.controller.getDiagnostics()).toMatchObject({
            activeAgreements: 1,
            opportunities: 1,
        });
    });

    it('does not guarantee courtesy after prolonged waiting', () => {
        const fixture: CourtesyFixture = createCourtesyFixture({
            averageAcceptanceProbability: 0,
        });
        advanceWaitingThreshold(fixture);

        fixture.controller.evaluateOpportunity(fixture.opportunity);

        expect(fixture.controller.getAgreement(CENTER_NODE_ID)).toBeNull();
        expect(fixture.controller.getDiagnostics()).toMatchObject({
            opportunities: 1,
            rejectedOffers: 1,
        });
    });

    it('does not allow a high-speed driver to yield', () => {
        const fixture: CourtesyFixture = createCourtesyFixture();
        const fastYieldingVehicle: JunctionVehicleState = {
            ...fixture.giver,
            speed: 3,
        };

        expect(fixture.controller.canYieldSafely(fastYieldingVehicle)).toBe(
            false,
        );
    });

    it('does not offer courtesy into a blocked receiving lane', () => {
        const fixture: CourtesyFixture = createCourtesyFixture();
        advanceWaitingThreshold(fixture);

        expect(
            fixture.controller.getEligibleReceivers(
                fixture.vehicles,
                new Set([fixture.receiver.connectionId]),
            ),
        ).toEqual([]);
        expect(fixture.controller.getDiagnostics().opportunities).toBe(0);
    });

    it('expires an offer and prevents immediate retries during cooldown', () => {
        const fixture: CourtesyFixture = createCourtesyFixture();
        advanceWaitingThreshold(fixture);
        fixture.controller.evaluateOpportunity(fixture.opportunity);

        for (let tick: number = 0; tick < 5; tick += 1) {
            fixture.controller.advance(fixture.vehicles, fixture.vehicles);
        }

        expect(fixture.controller.getAgreement(CENTER_NODE_ID)).toBeNull();
        expect(fixture.controller.getDiagnostics()).toMatchObject({
            expiredOrCancelledAgreements: 1,
        });
        expect(
            fixture.controller.evaluateOpportunity(fixture.opportunity)
                .offeredYieldingVehicleIds,
        ).toHaveLength(0);

        for (let tick: number = 0; tick < 15; tick += 1) {
            fixture.controller.advance(fixture.vehicles, fixture.vehicles);
        }

        expect(
            fixture.controller.evaluateOpportunity(fixture.opportunity)
                .offeredYieldingVehicleIds,
        ).toEqual(new Set(['main']));
    });

    it('completes safely after the receiver enters before offer expiry', () => {
        const fixture: CourtesyFixture = createCourtesyFixture();
        advanceWaitingThreshold(fixture);
        fixture.controller.evaluateOpportunity(fixture.opportunity);
        const insideConnection: JunctionVehicleState = {
            ...fixture.receiver,
            isInConnection: true,
        };

        fixture.controller.advance(
            [fixture.giver],
            [fixture.giver, insideConnection],
        );
        const events = fixture.controller.advance(
            [fixture.giver],
            [fixture.giver],
        );

        expect(events.completedReceivingVehicleIds).toEqual(new Set(['side']));
        expect(fixture.controller.getDiagnostics()).toMatchObject({
            completedAgreements: 1,
        });
    });
});

interface CourtesyFixture {
    readonly controller: JunctionCourtesyController;
    readonly giver: JunctionVehicleState;
    readonly opportunity: {
        readonly junctionNodeId: string;
        readonly receivingConnectionId: string;
        readonly receivingVehicleId: string;
        readonly yieldingVehicleId: string;
    };
    readonly receiver: JunctionVehicleState;
    readonly vehicles: readonly JunctionVehicleState[];
}

function createCourtesyFixture(
    overrides: Parameters<typeof createCourtesyConfiguration>[0] = {},
): CourtesyFixture {
    const graph: LaneGraph = buildLaneGraph(createEligibleTJunction());
    const receiverConnection: LaneConnection = findConnection(
        graph,
        'north-road:forward:0',
        'east-road:forward:0',
    );
    const giverConnection: LaneConnection = findConnection(
        graph,
        'west-road:forward:0',
        'east-road:forward:0',
    );
    const receiver: JunctionVehicleState = createApproach(
        receiverConnection,
        'side',
        0,
    );
    const giver: JunctionVehicleState = createApproach(
        giverConnection,
        'main',
        2,
    );

    return {
        controller: createCourtesyController(graph, overrides),
        giver,
        opportunity: {
            junctionNodeId: CENTER_NODE_ID,
            receivingConnectionId: receiver.connectionId,
            receivingVehicleId: receiver.id,
            yieldingVehicleId: giver.id,
        },
        receiver,
        vehicles: [receiver, giver],
    };
}

function createCourtesyController(
    graph: LaneGraph,
    overrides: Parameters<typeof createCourtesyConfiguration>[0] = {},
): JunctionCourtesyController {
    return new JunctionCourtesyController(
        graph,
        FIXED_STEP_SECONDS,
        createCourtesyConfiguration({
            averageAcceptanceProbability: 1,
            ...overrides,
        }),
    );
}

function advanceWaitingThreshold(fixture: CourtesyFixture): void {
    for (let tick: number = 0; tick < 15; tick += 1) {
        fixture.controller.advance(fixture.vehicles, fixture.vehicles);
    }
}

function createApproach(
    connection: LaneConnection,
    id: string,
    speed: number,
): JunctionVehicleState {
    return {
        approachDistance: 1,
        approachLaneId: connection.sourceLaneId,
        clearanceSeconds: 2,
        connectionId: connection.id,
        coordinationSeconds: 0,
        id,
        isCommittedToEntry: false,
        isInConnection: false,
        receivingLaneId: connection.targetLaneId,
        speed,
    };
}

function findConnection(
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

function createEligibleTJunction(): RoadNetwork {
    return {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: CENTER_NODE_ID, point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
        ],
        segments: [
            {
                endNodeId: CENTER_NODE_ID,
                id: 'west-road',
                profile: 'two-lane',
                startNodeId: 'west',
            },
            {
                endNodeId: 'east',
                id: 'east-road',
                profile: 'two-lane',
                startNodeId: CENTER_NODE_ID,
            },
            {
                endNodeId: CENTER_NODE_ID,
                id: 'north-road',
                profile: 'one-way-one-lane',
                startNodeId: 'north',
            },
        ],
    };
}

function createFourWayJunction(): RoadNetwork {
    return {
        nodes: [
            { id: CENTER_NODE_ID, point: { x: 0, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 0, z: -10 } },
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
        ],
        segments: ['north', 'south', 'west', 'east'].map((id) => ({
            endNodeId: CENTER_NODE_ID,
            id: `${id}-road`,
            profile: 'two-lane' as const,
            startNodeId: id,
        })),
    };
}

function createMultilaneTJunction(): RoadNetwork {
    return {
        ...createEligibleTJunction(),
        segments: createEligibleTJunction().segments.map((segment) =>
            segment.id === 'west-road'
                ? { ...segment, profile: 'four-lane' as const }
                : segment,
        ),
    };
}

function createLargeJunction(): RoadNetwork {
    const network: RoadNetwork = createFourWayJunction();

    return {
        nodes: [...network.nodes, { id: 'north-east', point: { x: 8, z: 8 } }],
        segments: [
            ...network.segments,
            {
                endNodeId: CENTER_NODE_ID,
                id: 'north-east-road',
                profile: 'two-lane',
                startNodeId: 'north-east',
            },
        ],
    };
}
