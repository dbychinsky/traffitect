import { describe, expect, it } from 'vitest';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { VehicleRoute, Vehicle } from '#/traffic/vehicles/vehicleModel';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type {
    TurnSignalSide,
    VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';
import type { RoutingResult } from '#/traffic/routing/model';

const STEP_SECONDS: number = 1 / 30;
const WEST_LANE: string = 'west-road:forward:0';

describe('vehicle signals in the simulation', () => {
    it('turns the left signal on ahead of a left turn and keeps it until the junction is left', () => {
        const graph: LaneGraph = createCrossGraph();
        const simulation: VehicleSimulation = createSimulation(graph);
        const route: VehicleRoute = createRoute(
            graph,
            WEST_LANE,
            'south-road:backward:0',
        );
        const timeline: Map<string, boolean> = new Map();

        simulation.spawn('car', route, 0, 2, 2);

        let isOnTooEarly: boolean = false;
        let isOffInsideJunction: boolean = false;
        let signalAtExit: string | null = null;

        for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
            simulation.advance(STEP_SECONDS);

            const vehicle: Vehicle | null = simulation.getVehicle('car');
            const signal: TurnSignalSide | null =
                simulation.getVehicleSignals().get('car')?.turnSignal ?? null;

            if (vehicle?.movementState !== 'running') {
                break;
            }

            if (vehicle.path?.id === WEST_LANE && vehicle.progress < 2) {
                isOnTooEarly ||= signal !== null;
            }

            if (vehicle.path?.kind === 'connection') {
                isOffInsideJunction ||= signal !== 'left';
                timeline.set('inside', true);
            }

            if (
                vehicle.path?.kind === 'lane' &&
                vehicle.path.id === 'south-road:backward:0' &&
                vehicle.progress > 2
            ) {
                signalAtExit = signal;
            }
        }

        expect(timeline.get('inside')).toBe(true);
        expect(isOnTooEarly).toBe(false);
        expect(isOffInsideJunction).toBe(false);
        expect(signalAtExit).toBeNull();
    });

    it('signals right for a right turn and never for a straight movement', () => {
        const graph: LaneGraph = createCrossGraph();

        // Heading south, a turn to the east is a turn to the right.
        expect(
            collectTurnSignals(
                graph,
                'north-road:forward:0',
                'east-road:forward:0',
            ),
        ).toEqual(new Set(['right']));
        expect(
            collectTurnSignals(graph, WEST_LANE, 'east-road:forward:0'),
        ).toEqual(new Set());
    });

    it('starts the signal before the stop line, while the vehicle still drives', () => {
        const graph: LaneGraph = createCrossGraph();
        const simulation: VehicleSimulation = createSimulation(graph);

        simulation.spawn(
            'car',
            createRoute(graph, WEST_LANE, 'south-road:backward:0'),
            0,
            2,
            2,
        );

        let firstSignalDistance: number | null = null;

        for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
            simulation.advance(STEP_SECONDS);

            const vehicle: Vehicle | null = simulation.getVehicle('car');

            if (
                firstSignalDistance === null &&
                simulation.getVehicleSignals().get('car')?.turnSignal ===
                    'left' &&
                vehicle?.path?.kind === 'lane'
            ) {
                firstSignalDistance = 9.4 - vehicle.progress;
            }
        }

        expect(firstSignalDistance).not.toBeNull();
        expect(firstSignalDistance ?? 0).toBeGreaterThan(2);
    });

    it('lights the brake lights when the vehicle stands or slows down and not while it cruises', () => {
        const graph: LaneGraph = createCrossGraph();
        const simulation: VehicleSimulation = createSimulation(graph);

        simulation.spawn('standing', createStraightRoute(graph), 0, 0, 0);
        simulation.spawn('cruising', createStraightRoute(graph), 5, 2, 2);
        simulation.advance(STEP_SECONDS * 5);

        const signals: ReadonlyMap<string, VehicleSignalState> =
            simulation.getVehicleSignals();

        expect(signals.get('standing')?.brakeLights).toBe(true);
        expect(signals.get('cruising')?.brakeLights).toBe(false);
    });

    it('keeps headlights and tail lights on for active vehicles only', () => {
        const graph: LaneGraph = createCrossGraph();
        const simulation: VehicleSimulation = createSimulation(graph);

        simulation.spawn('car', createStraightRoute(graph), 0, 2, 2);

        expect(simulation.getVehicleSignals().get('car')).toMatchObject({
            hazardLights: false,
            headlights: true,
            tailLights: true,
        });

        simulation.reset();

        expect(simulation.getVehicleSignals().size).toBe(0);
    });
});

function collectTurnSignals(
    graph: LaneGraph,
    startLaneId: string,
    targetLaneId: string,
): ReadonlySet<string> {
    const simulation: VehicleSimulation = createSimulation(graph);
    const seen: Set<string> = new Set();

    simulation.spawn(
        'car',
        createRoute(graph, startLaneId, targetLaneId),
        0,
        2,
        2,
    );

    for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
        simulation.advance(STEP_SECONDS);

        const signal: TurnSignalSide | null =
            simulation.getVehicleSignals().get('car')?.turnSignal ?? null;

        if (signal !== null) {
            seen.add(signal);
        }
    }

    return seen;
}

function createSimulation(graph: LaneGraph): VehicleSimulation {
    return new VehicleSimulation(graph, null, {
        fixedStepSeconds: STEP_SECONDS,
    });
}

function createStraightRoute(graph: LaneGraph): VehicleRoute {
    return createRoute(graph, WEST_LANE, 'east-road:forward:0');
}

function createRoute(
    graph: LaneGraph,
    startLaneId: string,
    targetLaneId: string,
): VehicleRoute {
    const result: RoutingResult = findShortestRoute(
        graph,
        { distance: 0, laneId: startLaneId },
        { distance: 4, laneId: targetLaneId },
    );

    if (!result.success) {
        throw new Error(`Expected a route to ${targetLaneId}.`);
    }

    return createVehicleRouteSnapshot(result.route);
}

function createCrossGraph(): LaneGraph {
    return buildLaneGraph({
        nodes: [
            { id: 'west', point: { x: -12, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 12, z: 0 } },
            { id: 'north', point: { x: 0, z: 12 } },
            { id: 'south', point: { x: 0, z: -12 } },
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
                startNodeId: 'north',
                endNodeId: 'center',
                profile: 'two-lane',
            },
        ],
    });
}
