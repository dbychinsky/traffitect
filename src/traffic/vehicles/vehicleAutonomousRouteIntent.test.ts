import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { createVehiclePathMetrics } from '#/traffic/vehicles/vehiclePath';
import {
    findFastestRouteOnRoad,
    selectTurnRouteIntent,
} from '#/traffic/vehicles/vehicleAutonomousRouteIntent';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

describe('autonomous mandatory-turn route intent', () => {
    it('assigns a shorter same-destination route to a spawned vehicle', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane', 'single');
        const currentLane = fixture.graph.lanes.find(
            (lane) =>
                lane.segmentId === fixture.graph.lanes[0].segmentId &&
                lane.direction === 'forward' &&
                lane.index === 0,
        );
        const currentMetrics =
            currentLane === undefined
                ? null
                : createVehiclePathMetrics(currentLane.centerline);
        if (currentLane === undefined || currentMetrics === null) {
            throw new Error('Expected the outermost lane.');
        }

        const selected = fixture.graph.lanes
            .map((destinationLane) => {
                const metrics = createVehiclePathMetrics(
                    destinationLane.centerline,
                );
                if (metrics === null) return null;
                const destination = {
                    distance: metrics.length / 2,
                    laneId: destinationLane.id,
                };
                const routeResult = findShortestRoute(
                    fixture.graph,
                    { distance: 0, laneId: currentLane.id },
                    destination,
                );
                if (!routeResult.success) return null;
                const intent = selectTurnRouteIntent(
                    findFastestRouteOnRoad(
                        fixture.graph,
                        currentLane,
                        0,
                        currentMetrics.length,
                        destination,
                        {},
                    ),
                    currentLane.id,
                );
                return intent === null
                    ? null
                    : { destination, intent, route: routeResult.route };
            })
            .find((candidate) => candidate !== null);
        if (selected === undefined) {
            throw new Error('Expected a shorter route from a compatible lane.');
        }

        const simulation = new VehicleSimulation(fixture.graph, null, {
            autonomousLaneChangesEnabled: true,
            experimentalLaneChangeLayout: fixture.layout,
            experimentalLaneChangeMarkings: fixture.markingSnapshot,
        });
        expect(
            simulation.spawn('autonomous-car', selected.route, 0, 1.2, 1.2),
        ).not.toBeNull();
        const runtime: VehicleRuntime = getRuntime(
            simulation,
            'autonomous-car',
        );

        expect(runtime.isAutomaticMandatoryTurnIntent).toBe(true);
        expect(runtime.mandatoryTurnIntent?.destination).toEqual(
            selected.destination,
        );
        expect(runtime.mandatoryTurnIntent?.steps[0]?.id).toBe(
            selected.intent.steps[0]?.id,
        );
        expect(runtime.mandatoryTurnIntent?.steps[0]?.id).not.toBe(
            currentLane.id,
        );
    });

    it('selects a shorter compatible-lane route to the same destination', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane', 'single');
        const lanes = fixture.graph.lanes
            .filter(
                (lane) =>
                    lane.segmentId === fixture.graph.lanes[0].segmentId &&
                    lane.direction === 'forward',
            )
            .sort((first, second) => first.index - second.index);
        const currentLane = lanes[0];
        const intendedLane = lanes[3];
        const turnConnection = fixture.graph.connections.find(
            (connection) =>
                connection.sourceLaneId === intendedLane?.id &&
                connection.movement === 'left',
        );
        const destinationLane = fixture.graph.lanes.find(
            (lane) => lane.id === turnConnection?.targetLaneId,
        );
        const destinationMetrics =
            destinationLane === undefined
                ? null
                : createVehiclePathMetrics(destinationLane.centerline);
        const currentLaneMetrics =
            currentLane === undefined
                ? null
                : createVehiclePathMetrics(currentLane.centerline);
        if (
            currentLane === undefined ||
            intendedLane === undefined ||
            destinationLane === undefined ||
            destinationMetrics === null ||
            currentLaneMetrics === null
        ) {
            throw new Error('Expected a reachable left-turn lane route.');
        }
        const destination = {
            distance: destinationMetrics.length / 2,
            laneId: destinationLane.id,
        };

        const intent = selectTurnRouteIntent(
            findFastestRouteOnRoad(
                fixture.graph,
                currentLane,
                10,
                currentLaneMetrics.length,
                destination,
                {},
            ),
            currentLane.id,
        );

        expect(intent).not.toBeNull();
        expect(intent?.destination).toEqual(destination);
        expect(intent?.steps[0]?.id).toBe(intendedLane.id);
    });

    it('does not replace the current lane route when no shorter route exists', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane', 'single');
        const runtime: VehicleRuntime = getRuntime(
            fixture.simulation,
            'lane-change-vehicle',
        );
        const currentPath = runtime.routePaths[runtime.routeStepIndex];
        if (currentPath?.step.kind !== 'lane') {
            throw new Error('Expected the vehicle to start on a lane.');
        }
        const currentLane = fixture.graph.lanes.find(
            (lane) => lane.id === currentPath.step.id,
        );
        const destination = runtime.route?.destination;
        if (currentLane === undefined || destination === undefined) {
            throw new Error('Expected a lane route destination.');
        }

        expect(
            selectTurnRouteIntent(
                findFastestRouteOnRoad(
                    fixture.graph,
                    currentLane,
                    runtime.currentVehicle.progress,
                    currentPath.metrics.length,
                    destination,
                    {},
                ),
                currentLane.id,
            ),
        ).toBeNull();
    });
});

function getRuntime(
    simulation: ReturnType<typeof createLaneChangeFixture>['simulation'],
    vehicleId: string,
): VehicleRuntime {
    const vehicles = Reflect.get(simulation, 'vehicles') as Map<
        string,
        VehicleRuntime
    >;
    const runtime: VehicleRuntime | undefined = vehicles.get(vehicleId);
    if (runtime === undefined) throw new Error('Missing fixture runtime.');
    return runtime;
}
