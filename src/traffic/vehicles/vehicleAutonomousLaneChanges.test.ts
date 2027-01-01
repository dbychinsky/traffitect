import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    createRoadNetwork,
    findNearestRoadNode,
    insertRoadSegment,
    type RoadNetwork,
} from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { createLaneChangeMarkingSnapshot } from '#/traffic/lanes/laneChangeMarkingSnapshot';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { ExperimentalLaneChangeGeometry } from '#/traffic/vehicles/vehicleSimulationTypes';

const VEHICLE_ID: string = 'lane-change-vehicle';

describe('autonomous lane-change setting', () => {
    it('distributes traffic with the gameplay opt-in', () => {
        const simulation = createAutonomousSimulation(
            createLaneChangeFixture(
                'one-way-four-lane',
                'traffic-queue-avoidance',
            ),
        );
        advance(simulation, 30);

        expect(
            simulation.getLaneChangeStatistics().countsByCause[
                'traffic-distribution'
            ].completed,
        ).toBeGreaterThan(0);
    });

    it.each([
        ['straight', 1],
        ['right', 0],
    ] as const)(
        'before a %s movement moves around a slower vehicle %i times',
        (movement, expectedChanges) => {
            const simulation = createAutonomousSimulation(
                createLaneChangeFixture(
                    'one-way-four-lane',
                    'overtake-slow-leader',
                ),
                movement,
            );
            advance(simulation, 40);

            expect(simulation.getLaneChangeStatistics().records).toHaveLength(
                expectedChanges,
            );
        },
    );

    it('does not pass when the turn follows too soon', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'overtake-slow-leader',
        );
        const { graph, simulation } = fixture;
        const vehicleId: string = fixture.preset.controlledVehicleId;
        const route = simulation.getVehicleRoute(vehicleId);
        if (route === null) throw new Error('Expected a fixture route.');
        expect(
            simulation.setExperimentalMandatoryTurnRoute(
                vehicleId,
                createRouteWithMovement(graph, route, 'right'),
            ),
        ).toBe(true);
        advance(simulation, 40);

        expect(simulation.getLaneChangeStatistics().records).toEqual([]);
    });

    it('finishes a pass after a road edit', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'overtake-slow-leader',
        );
        const simulation = fixture.simulation;
        const vehicleId: string = fixture.preset.controlledVehicleId;
        simulation.resume();
        for (let step = 0; step < 200; step += 1) {
            simulation.advance(0.1);
            if (
                simulation.getLaneChangeStatistics().countsByCause.overtaking
                    .completed > 0
            ) {
                break;
            }
        }
        expect(simulation.getOvertakingPhase(vehicleId)).toBe('passing');

        const { graph, geometry } = createSnapshot(
            connectRoad(fixture.network, { x: 0, z: 120 }, { x: 40, z: 120 }),
        );
        const edited = simulation.reconcileLaneGraph(graph, {}, geometry);
        expect(edited.getOvertakingPhase(vehicleId)).toBe('passing');
        advance(edited, 40);

        expect(
            edited.getLaneChangeStatistics().countsByCause['overtaking-return']
                .completed,
        ).toBe(1);
    });

    it('prepares for a turn after several junctions', () => {
        const { graph, geometry } = createSnapshot(createLateTurnNetwork());
        const leftTurn = graph.connections.find(
            (connection) =>
                connection.movement === 'left' &&
                connection.sourceLaneId.endsWith(':forward:3'),
        );
        const start: Lane | undefined = graph.lanes.find(
            ({ centerline, id }) =>
                centerline[0].x < -69 && id.endsWith(':forward:1'),
        );
        if (leftTurn === undefined || start === undefined) {
            throw new Error('Expected a left turn.');
        }
        const destination = { distance: 10, laneId: leftTurn.targetLaneId };
        const route = findShortestRoute(
            graph,
            { distance: 0, laneId: start.id },
            destination,
        );
        if (!route.success) throw new Error('Expected a route.');
        const simulation = new VehicleSimulation(graph, null, {
            autonomousLaneChangesEnabled: true,
            experimentalLaneChangeLayout: geometry.layout,
            experimentalLaneChangeMarkings: geometry.markings,
        });
        expect(simulation.spawn('car', route.route)).not.toBeNull();
        advance(simulation, 100);

        const { records } = simulation.getLaneChangeStatistics();
        // The car starts in the second of four lanes and turns from the last one.
        expect(records.map((record) => record.cause)).toEqual([
            'mandatory-turn',
            'mandatory-turn',
        ]);
        expect(records.at(-1)?.targetLaneId).toBe(leftTurn.sourceLaneId);
        expect(simulation.getVehicle('car')?.path?.id).toBe(destination.laneId);
    });

    it('fails closed without marking geometry and keeps current vehicles', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane', 'single');
        const simulation = new VehicleSimulation(fixture.graph);
        const route = fixture.simulation.getVehicleRoute(VEHICLE_ID);
        if (route === null) throw new Error('Expected a fixture route.');
        expect(simulation.spawn(VEHICLE_ID, route)).not.toBeNull();
        const vehicleBefore = simulation.getVehicle(VEHICLE_ID);

        expect(simulation.setAutonomousLaneChangesEnabled(true)).toBe(false);

        expect(simulation.getVehicle(VEHICLE_ID)).toEqual(vehicleBefore);
    });

    it('does not replace vehicles or routes when enabled on a live simulation', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane', 'single');
        const simulation = fixture.simulation;
        const initialVehicle = simulation.getVehicle(VEHICLE_ID);
        const initialDestination =
            simulation.getVehicleRoute(VEHICLE_ID)?.destination;
        if (initialVehicle === null || initialDestination === undefined) {
            throw new Error('Expected a running vehicle route.');
        }

        expect(
            simulation.setAutonomousLaneChangesEnabled(true, {
                layout: fixture.layout,
                markings: fixture.markingSnapshot,
            }),
        ).toBe(true);

        expect(simulation.getVehicle(VEHICLE_ID)).toEqual(initialVehicle);
        expect(simulation.getVehicleRoute(VEHICLE_ID)?.destination).toEqual(
            initialDestination,
        );
        expect(simulation.getVehicles().map((vehicle) => vehicle.id)).toEqual([
            VEHICLE_ID,
        ]);
    });

    it('lets an accepted physical maneuver finish after disabling autonomy', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane', 'single');
        const simulation = fixture.simulation;
        expect(
            simulation.setAutonomousLaneChangesEnabled(true, {
                layout: fixture.layout,
                markings: fixture.markingSnapshot,
            }),
        ).toBe(true);
        expect(
            simulation.requestLaneChange(VEHICLE_ID, 'left', 6).success,
        ).toBe(true);
        simulation.advance(0.6);
        expect(simulation.getLaneChange(VEHICLE_ID)?.phase).toBe('executing');
        const vehicleIds: readonly string[] = simulation
            .getVehicles()
            .map((vehicle) => vehicle.id);
        const destination = simulation.getVehicleRoute(VEHICLE_ID)?.destination;

        expect(simulation.setAutonomousLaneChangesEnabled(false)).toBe(true);
        expect(simulation.getLaneChange(VEHICLE_ID)?.phase).toBe('executing');
        expect(simulation.getVehicles().map((vehicle) => vehicle.id)).toEqual(
            vehicleIds,
        );

        for (let step = 0; step < 200; step += 1) {
            if (simulation.getLaneChange(VEHICLE_ID) === null) break;
            simulation.advance(0.1);
        }

        expect(simulation.getLaneChange(VEHICLE_ID)).toBeNull();
        expect(simulation.getVehicle(VEHICLE_ID)?.movementState).toBe(
            'running',
        );
        expect(simulation.getVehicleRoute(VEHICLE_ID)?.destination).toEqual(
            destination,
        );
        expect(simulation.getVehicles().map((vehicle) => vehicle.id)).toEqual(
            vehicleIds,
        );
    });
});

function advance(simulation: VehicleSimulation, seconds: number): void {
    simulation.resume();
    for (let step = 0; step < seconds * 10; step += 1) simulation.advance(0.1);
}

function connectRoad(
    network: RoadNetwork,
    start: RoadPoint,
    end: RoadPoint,
    profile: RoadProfile = 'two-lane',
): RoadNetwork {
    const result = insertRoadSegment(
        network,
        findNearestRoadNode(network, start, 0.1)?.id ?? null,
        start,
        findNearestRoadNode(network, end, 0.1)?.id ?? null,
        end,
        profile,
    );
    if (!result.success) throw new Error(result.error);
    return result.network;
}

/**
 * Creates three short roads before a four-lane road. The only direct left turn
 * at its end starts in the leftmost lane; the outer lane needs a detour.
 */
function createLateTurnNetwork(): RoadNetwork {
    let network: RoadNetwork = createRoadNetwork();
    const roads: readonly (readonly [
        number,
        number,
        number,
        number,
        RoadProfile?,
    ])[] = [
        [-70, 0, -50, 0, 'one-way-four-lane'],
        [-50, 0, -30, 0, 'one-way-four-lane'],
        [-30, 0, -10, 0, 'one-way-four-lane'],
        [-10, 0, 70, 0, 'one-way-four-lane'],
        [70, 0, 110, 0],
        [70, 0, 70, 40],
        [70, 0, 70, -40],
        [70, 40, 110, 40],
        [110, 40, 110, 0],
    ];
    for (const [startX, startZ, endX, endZ, profile] of roads) {
        network = connectRoad(
            network,
            { x: startX, z: startZ },
            { x: endX, z: endZ },
            profile,
        );
    }
    return network;
}

function createSnapshot(network: RoadNetwork): {
    readonly geometry: ExperimentalLaneChangeGeometry;
    readonly graph: LaneGraph;
} {
    const graph: LaneGraph = buildLaneGraph(network);
    const layout = createRoadRenderLayout(network);
    return {
        geometry: {
            layout,
            markings: createLaneChangeMarkingSnapshot(
                network,
                graph,
                layout,
                [],
                'US',
            ),
        },
        graph,
    };
}

/**
 * Finds a route that leaves the fixture road with the given movement.
 */
function createRouteWithMovement(
    graph: LaneGraph,
    route: VehicleRoute,
    movement: 'right' | 'straight',
): VehicleRoute {
    const start = route.start;
    const connection = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === start?.laneId &&
            candidate.movement === movement,
    );
    const result =
        start === undefined || connection === undefined
            ? null
            : findShortestRoute(graph, start, {
                  distance: 10,
                  laneId: connection.targetLaneId,
              });
    if (result?.success !== true) throw new Error('Expected a route.');
    return result.route;
}

function createAutonomousSimulation(
    fixture: ReturnType<typeof createLaneChangeFixture>,
    movement?: 'right' | 'straight',
): VehicleSimulation {
    const simulation = new VehicleSimulation(fixture.graph, null, {
        experimentalLaneChangeLayout: fixture.layout,
        experimentalLaneChangeMarkings: fixture.markingSnapshot,
    });
    for (const vehicleId of fixture.vehicleIds) {
        const vehicle = fixture.simulation.getVehicle(vehicleId);
        const route = fixture.simulation.getVehicleRoute(vehicleId);
        if (vehicle === null || route === null) {
            throw new Error(`Missing fixture vehicle ${vehicleId}.`);
        }
        if (
            simulation.spawn(
                vehicleId,
                movement === undefined
                    ? route
                    : createRouteWithMovement(fixture.graph, route, movement),
                0,
                vehicle.speed,
                vehicle.desiredSpeed,
            ) === null
        ) {
            throw new Error(`Could not spawn fixture vehicle ${vehicleId}.`);
        }
    }
    if (
        !simulation.setAutonomousLaneChangesEnabled(true, {
            layout: fixture.layout,
            markings: fixture.markingSnapshot,
        })
    ) {
        throw new Error('Could not enable autonomous lane changes.');
    }
    return simulation;
}
