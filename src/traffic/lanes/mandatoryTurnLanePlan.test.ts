import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import { setCustomLaneMovementConfiguration } from '#/roads/markings/roadMarkingConfiguration';
import { planMandatoryTurnLane } from '#/traffic/lanes/mandatoryTurnLanePlan';
import {
    buildLaneGraph,
    type Lane,
    type LaneConnection,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import type { RoadNetwork } from '#/roads/network';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import { createVehiclePathMetrics } from '#/traffic/vehicles/vehiclePath';

describe('mandatory turn lane planning', () => {
    it.each([
        ['left', 3, 2, 'left'],
        ['right', 0, 1, 'right'],
    ] as const)(
        'identifies the adjacent lane for an intended %s turn',
        (movement, intendedIndex, currentIndex, direction) => {
            const fixture = createTurnFixture(movement, intendedIndex);
            const plan = planMandatoryTurnLane({
                graph: fixture.graph,
                currentLaneId: fixture.lanes[currentIndex].id,
                intendedLaneStepIndex: 0,
                intendedRoute: fixture.route,
            });
            expect(plan).toEqual({
                status: 'change-required',
                direction,
                nextLaneId: fixture.lanes[intendedIndex].id,
                intendedLaneId: fixture.lanes[intendedIndex].id,
                connectionId: fixture.connection.id,
                movement,
                destination: fixture.route.destination,
            });
        },
    );

    it('selects one adjacent lane at a time toward a farther intended lane', () => {
        const fixture = createTurnFixture('left', 3);
        const plan = planMandatoryTurnLane({
            graph: fixture.graph,
            currentLaneId: fixture.lanes[0].id,
            intendedLaneStepIndex: 0,
            intendedRoute: fixture.route,
        });
        expect(plan).toMatchObject({
            status: 'change-required',
            direction: 'left',
            nextLaneId: fixture.lanes[1].id,
            intendedLaneId: fixture.lanes[3].id,
        });
    });

    it('recognizes the intended lane and preserves the exact destination', () => {
        const fixture = createTurnFixture('left', 3);
        expect(
            planMandatoryTurnLane({
                graph: fixture.graph,
                currentLaneId: fixture.lanes[3].id,
                intendedLaneStepIndex: 0,
                intendedRoute: fixture.route,
            }),
        ).toEqual({
            status: 'ready',
            connectionId: fixture.connection.id,
            movement: 'left',
            destination: fixture.route.destination,
        });
    });

    it('rejects a turn removed from the effective Lane Connector graph', () => {
        const fixture = createTurnFixture('left', 3);
        const lane = fixture.lanes[3];
        const network = setCustomLaneMovementConfiguration(fixture.network, {
            owner: {
                segmentId: lane.segmentId,
                direction: lane.direction,
                laneIndex: lane.index,
                nodeId: fixture.connection.nodeId,
            },
            allowedMovements: ['straight'],
        });
        if (network === null)
            throw new Error('Expected valid lane movement configuration.');
        const restricted = buildLaneGraph(network);
        expect(
            restricted.connections.some(
                (connection) => connection.id === fixture.connection.id,
            ),
        ).toBe(false);
        expect(
            restricted.candidateConnections?.some(
                (connection) => connection.id === fixture.connection.id,
            ),
        ).toBe(true);
        expect(
            planMandatoryTurnLane({
                graph: restricted,
                currentLaneId: fixture.lanes[0].id,
                intendedLaneStepIndex: 0,
                intendedRoute: fixture.route,
            }),
        ).toEqual({ status: 'unavailable', reason: 'invalid-route' });
    });

    it('rejects an unavailable trajectory instead of using a candidate connection', () => {
        const fixture = createTurnFixture('right', 0);
        const graph = {
            ...fixture.graph,
            trajectories: fixture.graph.trajectories.filter(
                (trajectory) =>
                    trajectory.connectionId !== fixture.connection.id,
            ),
        };
        expect(
            planMandatoryTurnLane({
                graph,
                currentLaneId: fixture.lanes[1].id,
                intendedLaneStepIndex: 0,
                intendedRoute: fixture.route,
            }),
        ).toEqual({ status: 'unavailable', reason: 'invalid-route' });
    });

    it('fails closed for missing, opposing and unrelated physical lanes', () => {
        const fixture = createTurnFixture('left', 3);
        const opposing = fixture.graph.lanes.find(
            (lane) => lane.segmentId !== fixture.lanes[0].segmentId,
        );
        if (opposing === undefined) throw new Error('Expected another lane.');
        for (const id of ['missing', opposing.id]) {
            expect(
                planMandatoryTurnLane({
                    graph: fixture.graph,
                    currentLaneId: id,
                    intendedLaneStepIndex: 0,
                    intendedRoute: fixture.route,
                }),
            ).toEqual({ status: 'unavailable', reason: 'invalid-lane' });
        }
        const lane = fixture.lanes[0];
        const opposite: Lane = {
            ...lane,
            id: 'opposing-lane',
            direction: 'backward',
            startNodeId: lane.endNodeId,
            endNodeId: lane.startNodeId,
            centerline: [...lane.centerline].reverse(),
        };
        expect(
            planMandatoryTurnLane({
                graph: {
                    ...fixture.graph,
                    lanes: [...fixture.graph.lanes, opposite],
                },
                currentLaneId: opposite.id,
                intendedLaneStepIndex: 0,
                intendedRoute: fixture.route,
            }),
        ).toEqual({ status: 'unavailable', reason: 'invalid-lane' });
    });

    it('does not propose a multi-lane path with a missing intermediate lane', () => {
        const fixture = createTurnFixture('left', 3);
        const graph = {
            ...fixture.graph,
            lanes: fixture.graph.lanes.filter(
                (lane) => lane.id !== fixture.lanes[2].id,
            ),
        };
        expect(
            planMandatoryTurnLane({
                graph,
                currentLaneId: fixture.lanes[0].id,
                intendedLaneStepIndex: 0,
                intendedRoute: fixture.route,
            }),
        ).toEqual({ status: 'unavailable', reason: 'invalid-lane' });
    });

    it('does not infer an intended turn from a straight route', () => {
        const fixture = createTurnFixture('straight', 1);
        expect(
            planMandatoryTurnLane({
                graph: fixture.graph,
                currentLaneId: fixture.lanes[0].id,
                intendedLaneStepIndex: 0,
                intendedRoute: fixture.route,
            }),
        ).toEqual({ status: 'not-a-turn' });
    });

    it('rejects invalid indices and routes without their original destination', () => {
        const fixture = createTurnFixture('left', 3);
        const request = {
            graph: fixture.graph,
            currentLaneId: fixture.lanes[0].id,
            intendedLaneStepIndex: 0,
            intendedRoute: fixture.route,
        };
        expect(
            planMandatoryTurnLane({ ...request, intendedLaneStepIndex: 1 }),
        ).toEqual({ status: 'unavailable', reason: 'invalid-route' });
        expect(
            planMandatoryTurnLane({
                ...request,
                intendedRoute: { ...fixture.route, destination: undefined },
            }),
        ).toEqual({ status: 'unavailable', reason: 'invalid-route' });
    });
});

function createTurnFixture(
    movement: 'left' | 'right' | 'straight',
    index: number,
): {
    network: RoadNetwork;
    graph: LaneGraph;
    lanes: Lane[];
    connection: LaneConnection;
    route: VehicleRoute;
} {
    const fixture = createLaneChangeFixture('one-way-four-lane');
    const graph = fixture.graph;
    const firstSegment = graph.lanes[0].segmentId;
    const lanes = graph.lanes
        .filter(
            (lane) =>
                lane.segmentId === firstSegment && lane.direction === 'forward',
        )
        .sort((a, b) => a.index - b.index);
    const connection = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === lanes[index]?.id &&
            candidate.movement === movement &&
            graph.trajectories.some(
                (trajectory) => trajectory.connectionId === candidate.id,
            ),
    );
    if (connection === undefined) {
        throw new Error(
            `Missing fixture connection for ${movement} lane ${index}.`,
        );
    }
    const target = graph.lanes.find(
        (lane) => lane.id === connection.targetLaneId,
    );
    const length =
        target === undefined
            ? null
            : createVehiclePathMetrics(target.centerline)?.length;
    if (target === undefined || length === null || length === undefined) {
        throw new Error('Missing fixture target lane.');
    }
    return {
        network: fixture.network,
        graph,
        lanes,
        connection,
        route: {
            start: { laneId: lanes[index].id, distance: 5 },
            destination: { laneId: target.id, distance: length / 2 },
            steps: [
                { kind: 'lane', id: lanes[index].id },
                { kind: 'connection', id: connection.id },
                { kind: 'lane', id: target.id },
            ],
        },
    };
}
