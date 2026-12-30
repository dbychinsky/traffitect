import { describe, expect, it } from 'vitest';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import type { CalculatedRoute } from '#/traffic/routing/model';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import {
    hasValidVehicleRoutes,
    createVehicleRouteSnapshot,
    spawnVehicleRoutes,
    type VehicleRouteSpawnRequest,
    type VehicleBatchSpawnResult,
} from '#/traffic/vehicles/vehicleSpawning';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'south', point: { x: 0, z: -10 } },
    { id: 'north', point: { x: 0, z: 10 } },
] as const;

describe('vehicleSpawning', () => {
    it('spawns one vehicle per crossing route in one batch', () => {
        const graph: LaneGraph = createCrossingGraph();
        const simulation = new VehicleSimulation(graph);
        const requests: readonly VehicleRouteSpawnRequest[] = [
            createRequest('a', 'east-west-road:forward:0'),
            createRequest('b', 'south-north-road:forward:0'),
        ];

        const result: VehicleBatchSpawnResult = spawnVehicleRoutes(
            simulation,
            requests,
            1,
        );

        expect(result.blockedCount).toBe(0);
        expect(result.vehicles).toHaveLength(2);
        expect(simulation.getVehicles().map((vehicle) => vehicle.id)).toEqual([
            'a-1-1',
            'b-1-1',
        ]);

        simulation.advance(1 / 60);

        expect(simulation.getVehicle('a-1-1')?.progress).toBeGreaterThan(0);
        expect(simulation.getVehicle('b-1-1')?.progress).toBeGreaterThan(0);
    });

    it('passes the requested type to every vehicle in a route fleet', () => {
        const graph: LaneGraph = createCrossingGraph();
        const simulation = new VehicleSimulation(graph);
        const result: VehicleBatchSpawnResult = spawnVehicleRoutes(
            simulation,
            [
                {
                    count: 2,
                    route: {
                        steps: [
                            { id: 'east-west-road:forward:0', kind: 'lane' },
                        ],
                    },
                    slot: 'a',
                    vehicleTypeId: 'sedan',
                },
            ],
            4,
        );

        expect(result.blockedCount).toBe(0);
        expect(result.vehicles).toHaveLength(2);
        expect(
            result.vehicles.every(
                (vehicle) => vehicle.vehicleTypeId === 'sedan',
            ),
        ).toBe(true);
        expect(
            result.vehicles.every((vehicle) => vehicle.length === 0.82),
        ).toBe(true);
    });

    it('spawns independent fleets without a shared vehicle limit', () => {
        const graph: LaneGraph = createCrossingGraph();
        const simulation = new VehicleSimulation(graph);
        const requests: readonly VehicleRouteSpawnRequest[] = [
            createRequest('a', 'east-west-road:forward:0', 6),
            createRequest('b', 'south-north-road:forward:0', 6),
        ];

        const result: VehicleBatchSpawnResult = spawnVehicleRoutes(
            simulation,
            requests,
            2,
        );

        expect(result.blockedCount).toBe(0);
        expect(result.vehicles).toHaveLength(12);
        expect(simulation.getVehicles()).toHaveLength(12);
    });

    it('does not exceed an optional active fleet limit', () => {
        const graph: LaneGraph = createCrossingGraph();
        const simulation = new VehicleSimulation(graph);
        const requests: readonly VehicleRouteSpawnRequest[] = [
            createRequest('a', 'east-west-road:forward:0', 10),
            createRequest('b', 'south-north-road:forward:0', 10),
        ];

        const result: VehicleBatchSpawnResult = spawnVehicleRoutes(
            simulation,
            requests,
            3,
            2,
        );

        expect(result.vehicles).toHaveLength(2);
        expect(result.blockedCount).toBe(18);
        expect(simulation.getVehicles()).toHaveLength(2);
    });

    it('reports safe-spawn blocking without dropping already spawned vehicles', () => {
        const graph: LaneGraph = createCrossingGraph();
        const simulation = new VehicleSimulation(graph);
        simulation.spawn(
            'existing',
            { steps: [{ id: 'east-west-road:forward:0', kind: 'lane' }] },
            0,
        );
        const requests: readonly VehicleRouteSpawnRequest[] = [
            createRequest('a', 'east-west-road:forward:0', 10),
        ];

        const result: VehicleBatchSpawnResult = spawnVehicleRoutes(
            simulation,
            requests,
            3,
        );

        expect(result.vehicles.length).toBeGreaterThan(0);
        expect(result.blockedCount).toBeGreaterThan(0);
        expect(simulation.getVehicles().length).toBe(
            result.vehicles.length + 1,
        );
    });

    it('rejects an invalid route before a spawn batch starts', () => {
        const graph: LaneGraph = createCrossingGraph();
        const requests: readonly VehicleRouteSpawnRequest[] = [
            createRequest('a', 'missing-lane:forward:0'),
        ];

        expect(hasValidVehicleRoutes(graph, requests)).toBe(false);
    });

    it('creates independent immutable snapshots for active vehicles', () => {
        const route: VehicleRoute = {
            destination: { distance: 8, laneId: 'east-west-road:forward:0' },
            start: { distance: 2, laneId: 'east-west-road:forward:0' },
            steps: [{ id: 'east-west-road:forward:0', kind: 'lane' }],
        };
        const calculatedRoute: CalculatedRoute = {
            costSeconds: 3,
            destination: route.destination!,
            start: route.start!,
            steps: route.steps,
            distance: 6,
        };

        const snapshot: VehicleRoute =
            createVehicleRouteSnapshot(calculatedRoute);

        expect(snapshot).not.toBe(calculatedRoute);
        expect(snapshot).toEqual(route);
        expect(Object.isFrozen(snapshot)).toBe(true);
        expect(Object.isFrozen(snapshot.steps)).toBe(true);
        expect(Object.isFrozen(snapshot.steps[0])).toBe(true);
    });
});

function createRequest(
    slot: 'a' | 'b',
    laneId: string,
    count: number = 1,
): VehicleRouteSpawnRequest {
    return {
        count,
        route: { steps: [{ id: laneId, kind: 'lane' }] },
        slot,
    };
}

function createCrossingGraph(): LaneGraph {
    return buildLaneGraph(
        createNetwork([
            createSegment('east-west-road', 'west', 'east'),
            createSegment('south-north-road', 'south', 'north'),
        ]),
    );
}

function createNetwork(segments: readonly RoadSegment[]): RoadNetwork {
    return { nodes: NODES, segments };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile = 'two-lane',
): RoadSegment {
    return { endNodeId, id, profile, startNodeId };
}
