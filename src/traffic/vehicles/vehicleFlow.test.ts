import { describe, expect, it } from 'vitest';
import { getRoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { RoadNetwork } from '#/roads/network';
import type { RoadProfile } from '#/roads/model';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import { fromMilesPerHour, toMilesPerHour } from '#/shared/speed';
import { createLaneChangeMarkingSnapshot } from '#/traffic/lanes/laneChangeMarkingSnapshot';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    createVehicleDriver,
    type VehicleDriver,
} from '#/traffic/vehicles/vehicleDrivers';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleTypeId } from '#/traffic/vehicles/vehicleTypes';

const STEP_SECONDS: number = 0.02;

interface TestRoad {
    readonly profile: RoadProfile;
    readonly speedLimit: number;
}

describe('traffic flow', () => {
    it('lets a faster driver join the flow behind a truck without jerks', () => {
        const { run, simulation, spawn } = createRoad([
            { profile: 'two-lane', speedLimit: 25 },
        ]);
        spawn('truck', 'truck', 12);
        spawn('sedan', 'sedan', 0);
        const speeds: number[] = [];

        run(30, () => speeds.push(getVehicle(simulation, 'sedan').speed));

        const truck: Vehicle = getVehicle(simulation, 'truck');
        const sedan: Vehicle = getVehicle(simulation, 'sedan');
        const { headwaySeconds } = createVehicleDriver('sedan', 'sedan');
        const gap: number =
            truck.progress - sedan.progress - (truck.length + sedan.length) / 2;
        expect(sedan.speed).toBeCloseTo(truck.speed, 1);
        expect(gap).toBeGreaterThanOrEqual(truck.speed * headwaySeconds * 0.9);

        // The driver slows down softly once and does not speed up again.
        const changes: readonly number[] = speeds
            .slice(1)
            .map((speed, index) => (speed - speeds[index]) / STEP_SECONDS);
        const firstBraking: number = changes.findIndex((change) => change < 0);
        expect(Math.min(...changes)).toBeGreaterThan(-1.5);
        expect(
            Math.max(...changes.slice(Math.max(firstBraking, 0))),
        ).toBeLessThan(0.05);
    });

    it('keeps the difference of a class on every speed limit', () => {
        const getSpeed = (typeId: VehicleTypeId, speedLimit: number) => {
            const { run, simulation, spawn } = createRoad([
                { profile: 'two-lane', speedLimit },
            ]);
            spawn('car', typeId, 0, { desiredSpeed: getAverageSpeed(typeId) });
            run(8);
            return Math.round(
                toMilesPerHour(getVehicle(simulation, 'car').speed),
            );
        };

        expect(getSpeed('sedan', 25)).toBe(28);
        expect(getSpeed('sedan', 45)).toBe(48);
        expect(getSpeed('truck', 45)).toBe(40);
    });

    it('reaches a slower road at its speed', () => {
        const { run, simulation, spawn } = createRoad([
            { profile: 'two-lane', speedLimit: 45 },
            { profile: 'two-lane', speedLimit: 25 },
        ]);
        spawn('car', 'hatchback', 0, { desiredSpeed: fromMilesPerHour(25) });
        let fastest: number = 0;
        let speedOnSlowRoad: number = 0;

        run(40, () => {
            const { path, speed } = getVehicle(simulation, 'car');
            fastest = Math.max(fastest, toMilesPerHour(speed));
            if (path?.id === 'road-1:forward:0') {
                speedOnSlowRoad = Math.max(
                    speedOnSlowRoad,
                    toMilesPerHour(speed),
                );
            }
        });

        expect(fastest).toBeCloseTo(45, 0);
        expect(speedOnSlowRoad).toBeGreaterThan(20);
        expect(speedOnSlowRoad).toBeLessThan(26);
    });

    it('follows a limit that changes while the vehicle is driving', () => {
        const { run, simulation, spawn } = createRoad([
            { profile: 'two-lane', speedLimit: 25 },
        ]);
        const slower = createRoad([{ profile: 'two-lane', speedLimit: 15 }]);
        spawn('car', 'hatchback', 0, { desiredSpeed: fromMilesPerHour(25) });
        run(8);
        expect(toMilesPerHour(getVehicle(simulation, 'car').speed)).toBeCloseTo(
            25,
            0,
        );

        const edited: VehicleSimulation = simulation.reconcileLaneGraph(
            slower.graph,
            {},
        );
        for (let step = 0; step < 4 / STEP_SECONDS; step += 1) {
            edited.advance(STEP_SECONDS);
        }

        expect(toMilesPerHour(getVehicle(edited, 'car').speed)).toBeCloseTo(
            15,
            0,
        );
    });

    it('lets only drivers who want to overtake pass a truck', () => {
        const getLaneIds = (
            aggression: 1 | 3,
            truckDistance: number,
        ): ReadonlySet<string> => {
            const { run, simulation, spawn } = createRoad(
                [{ profile: 'highway', speedLimit: 45 }],
                200,
            );
            spawn('truck', 'truck', truckDistance);
            // This driver decides to pass the truck at the first attempt.
            spawn('coupe-1', 'coupe', 0, { aggression });
            const laneIds: Set<string> = new Set();
            run(45, () => {
                laneIds.add(simulation.getVehicle('coupe-1')?.path?.id ?? '');
                expect(simulation.getVehicle('truck')?.path?.id).toBe(
                    'road-0:forward:0',
                );
            });
            return laneIds;
        };

        // The second truck starts right in front of the driver.
        for (const truckDistance of [20, 3]) {
            expect(getLaneIds(3, truckDistance)).toContain('road-0:forward:1');
            expect(getLaneIds(1, truckDistance)).toEqual(
                new Set(['road-0:forward:0']),
            );
        }
    });
});

function getAverageSpeed(typeId: VehicleTypeId): number {
    return fromMilesPerHour(typeId === 'sedan' ? 28 : 20);
}

function getVehicle(simulation: VehicleSimulation, id: string): Vehicle {
    const vehicle: Vehicle | null = simulation.getVehicle(id);
    if (vehicle === null) throw new Error(`Vehicle ${id} is missing.`);

    return vehicle;
}

/** Creates a straight road of equally long segments. */
function createRoad(roads: readonly TestRoad[], length: number = 90) {
    const network: RoadNetwork = {
        nodes: [...roads, null].map((_, index) => ({
            id: `node-${index}`,
            point: { x: index * length, z: 0 },
        })),
        segments: roads.map((road, index) => ({
            ...road,
            endNodeId: `node-${index + 1}`,
            id: `road-${index}`,
            startNodeId: `node-${index}`,
        })),
    };
    const graph = buildLaneGraph(network);
    const layout = createRoadRenderLayout(network);
    const last: number = roads.length - 1;
    const result = findShortestRoute(
        graph,
        { distance: 0, laneId: 'road-0:forward:0' },
        { distance: length - 5, laneId: `road-${last}:forward:0` },
    );
    if (!result.success) throw new Error('Expected a route.');
    const simulation = new VehicleSimulation(graph, null, {
        autonomousLaneChangesEnabled: true,
        experimentalLaneChangeLayout: layout,
        experimentalLaneChangeMarkings: createLaneChangeMarkingSnapshot(
            network,
            graph,
            layout,
            buildMapCrosswalks(
                network,
                layout,
                graph,
                getRoadMarkingStandard('US'),
            ),
            'US',
        ),
        experimentalMultiVehicleLaneChanges: true,
        experimentalOvertaking: true,
        experimentalTrafficDistribution: true,
    });

    return {
        graph,
        run(seconds: number, observe: () => void = () => undefined): void {
            for (let step = 0; step < seconds / STEP_SECONDS; step += 1) {
                simulation.advance(STEP_SECONDS);
                observe();
            }
        },
        simulation,
        spawn(
            id: string,
            typeId: VehicleTypeId,
            distance: number,
            driver: Partial<VehicleDriver> = {},
        ): void {
            simulation.spawn(
                id,
                result.route,
                distance,
                undefined,
                undefined,
                typeId,
                { driver: { ...createVehicleDriver(typeId, id), ...driver } },
            );
        },
    };
}
