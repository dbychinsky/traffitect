import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import type { LaneMovementOwner } from '#/traffic/lanes/laneMovementConfiguration';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { setLaneMovementEditorMovements } from '#/state/laneMovementEditing';

const OWNER: LaneMovementOwner = {
    direction: 'forward',
    laneIndex: 0,
    nodeId: 'center',
    segmentId: 'west-road',
};

describe('VehicleSimulation lane-use reconciliation', () => {
    it('keeps a vehicle in place and pauses it when its remaining route becomes illegal', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const routeResult = findShortestRoute(
            graph,
            { distance: 0, laneId: 'west-road:forward:0' },
            { distance: 5, laneId: 'east-road:forward:0' },
        );

        expect(routeResult.success).toBe(true);
        if (!routeResult.success) {
            return;
        }

        const simulation = new VehicleSimulation(graph);
        simulation.spawn(
            'vehicle-1',
            createVehicleRouteSnapshot(routeResult.route),
            4,
            0,
            1,
        );
        const positionBefore = simulation.getVehicle('vehicle-1')?.position;
        const restrictedNetwork: RoadNetwork | null =
            setLaneMovementEditorMovements(network, graph, OWNER, ['left']);

        expect(restrictedNetwork).not.toBeNull();
        const restrictedGraph: LaneGraph = buildLaneGraph(
            expectNetwork(restrictedNetwork),
        );
        const reconciledSimulation: VehicleSimulation =
            simulation.reconcileLaneGraph(restrictedGraph, {});
        const vehicle = reconciledSimulation.getVehicle('vehicle-1');

        expect(vehicle).not.toBeNull();
        expect(vehicle?.movementState).toBe('paused');
        expect(vehicle?.path).toEqual({
            id: 'west-road:forward:0',
            kind: 'lane',
        });
        expect(vehicle?.position).toEqual(positionBefore);
    });

    it('keeps an admitted vehicle on its connection after that movement is prohibited', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const routeResult = findShortestRoute(
            graph,
            { distance: 0, laneId: 'west-road:forward:0' },
            { distance: 5, laneId: 'east-road:forward:0' },
        );

        expect(routeResult.success).toBe(true);
        if (!routeResult.success) {
            return;
        }

        const route = createVehicleRouteSnapshot(routeResult.route);
        const routePaths = resolveVehicleRoutePaths(graph, route);
        const simulation = new VehicleSimulation(graph);
        simulation.spawn(
            'vehicle-1',
            route,
            routePaths[0].metrics.length + 0.1,
            0,
            1,
        );
        const vehicleBefore = simulation.getVehicle('vehicle-1');
        const restrictedNetwork: RoadNetwork | null =
            setLaneMovementEditorMovements(network, graph, OWNER, ['left']);

        expect(vehicleBefore?.path?.kind).toBe('connection');
        expect(restrictedNetwork).not.toBeNull();
        const reconciledSimulation = simulation.reconcileLaneGraph(
            buildLaneGraph(expectNetwork(restrictedNetwork)),
            {},
        );
        const vehicleAfter = reconciledSimulation.getVehicle('vehicle-1');

        expect(vehicleAfter?.movementState).toBe('running');
        expect(vehicleAfter?.path).toEqual(vehicleBefore?.path);
        expect(vehicleAfter?.position).toEqual(vehicleBefore?.position);
    });
});

function createCrossNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 0, z: -10 } },
        ] satisfies readonly RoadNode[],
        segments: [
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
            createSegment('north-road', 'center', 'north'),
            createSegment('south-road', 'center', 'south'),
        ],
    };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return {
        endNodeId,
        id,
        profile: 'four-lane',
        startNodeId,
    };
}

function expectNetwork(network: RoadNetwork | null): RoadNetwork {
    if (network === null) {
        throw new Error('Expected lane movement configuration to be valid.');
    }

    return network;
}
