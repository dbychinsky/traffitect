import { describe, expect, it } from 'vitest';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { createLaneChangeMarkingSnapshot } from '#/traffic/lanes/laneChangeMarkingSnapshot';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { calculateLaneLength } from '#/traffic/routing/laneEndpoints';
import type { CalculatedRoute } from '#/traffic/routing/model';
import {
    createBlockNetwork,
    getBlockSide,
    type BlockSide,
} from '#/traffic/routing/roadBlock.fixture';
import {
    findShortestRoute,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';
import { createVehicleDriver } from '#/traffic/vehicles/vehicleDrivers';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const NETWORK = createBlockNetwork('two-lane', 'two-lane');
const GRAPH: LaneGraph = buildLaneGraph(NETWORK);
const CAR_ID: string = 'car';

describe('driving around a queue', () => {
    it('changes the rest of a trip when a queue appears on the planned road', () => {
        const simulation: VehicleSimulation = createSimulation();
        const side: BlockSide = startTrip(simulation);
        blockRoad(simulation, side);
        advance(simulation, 25);

        expect(getVisitedSide(simulation)).toBe(getOtherSide(side));
        expect(simulation.getVehicleRoute(CAR_ID)?.destination?.laneId).toBe(
            'end:forward:0',
        );
    });

    it('keeps the plan on free roads', () => {
        const simulation: VehicleSimulation = createSimulation();
        const side: BlockSide = startTrip(simulation);
        advance(simulation, 25);

        expect(getVisitedSide(simulation)).toBe(side);
    });

    it('never changes the route of a vehicle without a driver', () => {
        const simulation: VehicleSimulation = createSimulation();
        const side: BlockSide = startTrip(simulation, false);
        blockRoad(simulation, side);
        advance(simulation, 25);

        expect(getVisitedSide(simulation)).toBe(side);
    });

    it('starts new trips on the road without a queue', () => {
        const simulation: VehicleSimulation = createSimulation();
        const side: BlockSide = getSide(findTrip());
        blockRoad(simulation, side);
        advance(simulation, 30);

        expect(getSide(findTrip(simulation.getTripRouteOptions()))).toBe(
            getOtherSide(side),
        );
    });

    it('ignores queues unless the simulation enables it', () => {
        const simulation = new VehicleSimulation(GRAPH);
        blockRoad(simulation, 'north');
        advance(simulation, 30);

        expect(simulation.getTripRouteOptions()).toEqual({});
    });
});

function createSimulation(): VehicleSimulation {
    const layout = createRoadRenderLayout(NETWORK);

    return new VehicleSimulation(GRAPH, null, {
        autonomousLaneChangesEnabled: true,
        avoidsCongestion: true,
        experimentalLaneChangeLayout: layout,
        experimentalLaneChangeMarkings: createLaneChangeMarkingSnapshot(
            NETWORK,
            GRAPH,
            layout,
            [],
            'US',
        ),
    });
}

function findTrip(options?: RouteSearchOptions): CalculatedRoute {
    const result = findShortestRoute(
        GRAPH,
        { distance: 0, laneId: 'start:forward:0' },
        { distance: 10, laneId: 'end:forward:0' },
        options,
    );
    if (!result.success) throw new Error('Expected a route.');

    return result.route;
}

function startTrip(
    simulation: VehicleSimulation,
    hasDriver: boolean = true,
): BlockSide {
    const route: CalculatedRoute = findTrip();
    const vehicle = simulation.spawn(
        CAR_ID,
        route,
        0,
        0,
        undefined,
        'sedan',
        hasDriver ? { driver: createVehicleDriver('sedan', CAR_ID) } : {},
    );
    if (vehicle === null) throw new Error('Expected a vehicle.');

    return getSide(route);
}

/** Fills the long road of one side with standing vehicles. */
function blockRoad(simulation: VehicleSimulation, side: BlockSide): void {
    const lane: Lane | undefined = GRAPH.lanes.find(
        ({ id }) => id === `${side}:forward:0`,
    );
    if (lane === undefined) throw new Error('Expected a lane.');

    const laneId: string = lane.id;
    const laneLength: number = calculateLaneLength(lane);
    for (let index: number = 0; index < 20; index += 1) {
        const vehicleId: string = `standing-${index}`;
        const vehicle = simulation.spawn(
            vehicleId,
            {
                destination: { distance: laneLength, laneId },
                start: { distance: 0, laneId },
                steps: [{ id: laneId, kind: 'lane' }],
            },
            2 + index * 1.6,
            0,
        );
        if (vehicle === null)
            throw new Error(`Expected a standing vehicle ${index}.`);
        simulation.setVehicleDesiredSpeed(vehicleId, 0);
    }
}

function advance(simulation: VehicleSimulation, seconds: number): void {
    for (let step: number = 0; step < seconds * 10; step += 1) {
        simulation.advance(0.1);
    }
}

function getVisitedSide(simulation: VehicleSimulation): BlockSide | null {
    return getBlockSide(simulation.getVehicleRoute(CAR_ID)?.steps ?? []);
}

function getSide({ steps }: CalculatedRoute): BlockSide {
    const side: BlockSide | null = getBlockSide(steps);
    if (side === null) throw new Error('Expected a way around the block.');

    return side;
}

function getOtherSide(side: BlockSide): BlockSide {
    return side === 'north' ? 'south' : 'north';
}
