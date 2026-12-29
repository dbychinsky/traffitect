import { describe, expect, it } from 'vitest';
import {
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from '#/roads/network';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import type { LaneMovementOwner } from '#/traffic/lanes/laneMovementConfiguration';
import { findExitLaneEndpoints } from '#/traffic/routing/laneEndpoints';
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
    it('preserves an active vehicle when an approach sign is added', () => {
        const graph: LaneGraph = buildLaneGraph(createCrossNetwork());
        const result = findShortestRoute(
            graph,
            { distance: 0, laneId: 'west-road:forward:0' },
            { distance: 5, laneId: 'east-road:forward:0' },
        );
        if (!result.success) {
            throw new Error('Expected a route through the junction.');
        }
        const simulation = new VehicleSimulation(graph);
        simulation.spawn(
            'vehicle-1',
            createVehicleRouteSnapshot(result.route),
            4,
            0,
            1,
        );
        const before = simulation.getVehicle('vehicle-1');
        const reconciled = simulation.reconcileLaneGraph(graph, {
            approachControls: [
                { control: 'stop', nodeId: 'center', segmentId: 'west-road' },
            ],
            trafficSigns: [
                {
                    id: 'traffic-sign:center:west-road',
                    nodeId: 'center',
                    segmentId: 'west-road',
                    type: 'stop',
                    position: { x: -3, z: 2 },
                    headingRadians: 0,
                },
            ],
        });
        expect(reconciled.getVehicle('vehicle-1')?.position).toEqual(
            before?.position,
        );
        expect(reconciled.getVehicle('vehicle-1')?.movementState).toBe(
            'running',
        );
        expect(reconciled.isRouteValid(graph, 'vehicle-1')).toBe(true);
    });

    it('preserves fixed-step progress and vehicle dynamics across reconciliation', () => {
        const graph: LaneGraph = buildLaneGraph(createCrossNetwork());
        const result = findShortestRoute(
            graph,
            { distance: 0, laneId: 'west-road:forward:0' },
            { distance: 5, laneId: 'east-road:forward:0' },
        );
        if (!result.success) {
            throw new Error('Expected a route through the junction.');
        }
        const simulation = new VehicleSimulation(graph, null, {
            comfortableBrakingDeceleration: 0.7,
            fixedStepSeconds: 0.1,
            maximumAcceleration: 0.6,
        });
        simulation.spawn(
            'vehicle-1',
            createVehicleRouteSnapshot(result.route),
            4,
            0,
            2,
        );
        simulation.advance(0.15);
        const before = simulation.getVehicle('vehicle-1');
        const progress = simulation.getInterpolationProgress();
        const reconciled = simulation.reconcileLaneGraph(graph, {});

        expect(reconciled.getInterpolationProgress()).toBeCloseTo(progress);
        expect(reconciled.getVehicle('vehicle-1')?.position).toEqual(
            before?.position,
        );
        expect(reconciled.getVehicle('vehicle-1')?.speed).toBe(before?.speed);
        expect(reconciled.getVehicle('vehicle-1')?.maximumAcceleration).toBe(
            0.6,
        );
        expect(
            reconciled.getVehicle('vehicle-1')?.comfortableBrakingDeceleration,
        ).toBe(0.7);
    });

    it('retains a waiting vehicle and resumes its original destination when a route becomes available again', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const routeResult = findShortestRoute(
            graph,
            { distance: 0, laneId: 'west-road:forward:0' },
            { distance: 5, laneId: 'east-road:forward:0' },
        );
        expect(routeResult.success).toBe(true);
        if (!routeResult.success) {
            throw new Error('Expected a route through the junction.');
        }

        const simulation = new VehicleSimulation(graph);
        simulation.spawn(
            'vehicle-1',
            createVehicleRouteSnapshot(routeResult.route),
            4,
            0,
            1,
        );
        const before = simulation.getVehicle('vehicle-1');
        const restrictedNetwork = setLaneMovementEditorMovements(
            network,
            graph,
            OWNER,
            ['left'],
        );
        const waiting = simulation.reconcileLaneGraph(
            buildLaneGraph(expectNetwork(restrictedNetwork)),
            {},
        );
        expect(waiting.getVehicle('vehicle-1')?.movementState).toBe('paused');
        expect(waiting.getVehicle('vehicle-1')?.position).toEqual(
            before?.position,
        );
        waiting.resume();
        waiting.advance(2);
        expect(waiting.getVehicle('vehicle-1')?.movementState).toBe('paused');
        expect(waiting.getVehicle('vehicle-1')?.position).toEqual(
            before?.position,
        );

        const recovered = waiting.reconcileLaneGraph(graph, {});
        expect(recovered.getVehicle('vehicle-1')?.position).toEqual(
            before?.position,
        );
        expect(recovered.getVehicle('vehicle-1')?.movementState).toBe(
            'running',
        );
    });

    it('keeps a route-recovered vehicle paused while the simulation is user-paused', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const result = findShortestRoute(
            graph,
            { distance: 0, laneId: 'west-road:forward:0' },
            { distance: 5, laneId: 'east-road:forward:0' },
        );
        if (!result.success) {
            throw new Error('Expected a route through the junction.');
        }
        const simulation = new VehicleSimulation(graph);
        simulation.spawn(
            'vehicle-1',
            createVehicleRouteSnapshot(result.route),
            4,
            0,
            1,
        );
        const restrictedNetwork = setLaneMovementEditorMovements(
            network,
            graph,
            OWNER,
            ['left'],
        );
        const waiting = simulation.reconcileLaneGraph(
            buildLaneGraph(expectNetwork(restrictedNetwork)),
            {},
        );
        waiting.pause();
        const recovered = waiting.reconcileLaneGraph(graph, {});
        expect(recovered.getVehicle('vehicle-1')?.movementState).toBe('paused');
        recovered.resume();
        expect(recovered.getVehicle('vehicle-1')?.movementState).toBe(
            'running',
        );
    });

    it('resumes a user-paused vehicle at its paused speed after reconciliation', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const result = findShortestRoute(
            graph,
            { distance: 0, laneId: 'west-road:forward:0' },
            { distance: 5, laneId: 'east-road:forward:0' },
        );
        if (!result.success) {
            throw new Error('Expected a route through the junction.');
        }
        const route = createVehicleRouteSnapshot(result.route);
        const control = new VehicleSimulation(graph);
        const simulation = new VehicleSimulation(graph);
        for (const candidate of [control, simulation]) {
            candidate.spawn('vehicle-1', route, 4, 1, 1);
            candidate.advance(0.5);
        }
        const speedBeforePause = simulation.getVehicle('vehicle-1')!.speed;
        expect(speedBeforePause).toBeGreaterThan(0);

        simulation.pause();
        const reconciled = simulation.reconcileLaneGraph(graph, {});
        expect(reconciled.getVehicle('vehicle-1')?.movementState).toBe(
            'paused',
        );
        reconciled.resume();
        expect(reconciled.getVehicle('vehicle-1')?.speed).toBeCloseTo(
            speedBeforePause,
            8,
        );

        reconciled.advance(1);
        control.advance(1);
        // Reconciliation re-bases the route, so progress is not comparable.
        const resumed = reconciled.getVehicle('vehicle-1')!;
        const expected = control.getVehicle('vehicle-1')!;
        expect(resumed.position!.x).toBeCloseTo(expected.position!.x, 6);
        expect(resumed.position!.z).toBeCloseTo(expected.position!.z, 6);
        expect(resumed.speed).toBeCloseTo(expected.speed, 8);
    });

    it.each([
        ['on the removed road', 'west-road', 'east-road', 4, false],
        ['turning into the removed road', 'south-road', 'west-road', 0.3, true],
        ['leaving the removed road', 'west-road', 'north-road', 0.3, true],
    ])(
        'removes a vehicle %s and keeps the other vehicles',
        (_name, startSegmentId, targetSegmentId, distance, isInJunction) => {
            const network: RoadNetwork = createCrossNetwork();
            const graph: LaneGraph = buildLaneGraph(network);
            const simulation = new VehicleSimulation(graph);
            spawnBetween(
                simulation,
                graph,
                'removed-vehicle',
                startSegmentId,
                targetSegmentId,
                distance,
                isInJunction,
            );
            spawnBetween(
                simulation,
                graph,
                'other-vehicle',
                'north-road',
                'south-road',
                1,
                false,
            );
            expect(simulation.getVehicle('removed-vehicle')?.path?.kind).toBe(
                isInJunction ? 'connection' : 'lane',
            );

            const edited = simulation.reconcileLaneGraph(
                buildLaneGraph(withoutRoad(network, 'west-road')),
                {},
            );

            expect(edited.getVehicle('removed-vehicle')).toBeNull();
            expect(edited.getVehicles().map(({ id }) => id)).toEqual([
                'other-vehicle',
            ]);
            expect(edited.getVehicle('other-vehicle')?.movementState).toBe(
                'running',
            );
            const restored = edited.reconcileLaneGraph(graph, {});
            expect(restored.getVehicle('removed-vehicle')).toBeNull();
        },
    );

    it.each([
        ['on a lane', 2, 'lane'],
        ['inside a junction', 9.5, 'connection'],
    ])(
        'sends a vehicle %s to the nearest exit when its destination is removed',
        (_name, distance, pathKind) => {
            const network: RoadNetwork = createChainNetwork();
            const graph: LaneGraph = buildLaneGraph(network);
            const result = findShortestRoute(
                graph,
                { distance: 0, laneId: 'west-road:forward:0' },
                { distance: 5, laneId: 'far-road:forward:0' },
            );
            if (!result.success) throw new Error('Expected a route.');
            const simulation = new VehicleSimulation(graph);
            simulation.spawn(
                'vehicle-1',
                createVehicleRouteSnapshot(result.route),
                distance,
                1,
                1,
            );
            const before = simulation.getVehicle('vehicle-1');
            expect(before?.path?.kind).toBe(pathKind);

            const editedGraph: LaneGraph = buildLaneGraph(
                withoutRoad(network, 'far-road'),
            );
            const edited = simulation.reconcileLaneGraph(editedGraph, {});
            const vehicle = edited.getVehicle('vehicle-1');
            expect(vehicle?.movementState).toBe('running');
            expect(vehicle?.position?.x).toBeCloseTo(before?.position?.x ?? 0);
            expect(vehicle?.position?.z).toBeCloseTo(before?.position?.z ?? 0);
            const destinationLaneId =
                edited.getVehicleRoute('vehicle-1')?.destination?.laneId;
            expect(
                findExitLaneEndpoints(editedGraph).map(({ laneId }) => laneId),
            ).toContain(destinationLaneId);

            for (let step: number = 0; step < 2000; step += 1) {
                edited.advance(0.02);
            }
            expect(edited.getVehicle('vehicle-1')?.movementState).toBe(
                'completed',
            );
        },
    );

    it('sends a vehicle to the new end of a shortened road', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const [destination] = findExitLaneEndpoints(graph).filter(
            ({ laneId }) => laneId === 'east-road:forward:0',
        );
        const result = findShortestRoute(
            graph,
            { distance: 0, laneId: 'west-road:forward:0' },
            { distance: destination.length, laneId: destination.laneId },
        );
        if (!result.success) throw new Error('Expected a route.');
        const simulation = new VehicleSimulation(graph);
        simulation.spawn(
            'vehicle-1',
            createVehicleRouteSnapshot(result.route),
            2,
        );
        const shortened: RoadNetwork = {
            ...network,
            nodes: network.nodes.map((node) =>
                node.id === 'east' ? { ...node, point: { x: 6, z: 0 } } : node,
            ),
        };

        const edited = simulation.reconcileLaneGraph(
            buildLaneGraph(shortened),
            {},
        );
        const nextDestination =
            edited.getVehicleRoute('vehicle-1')?.destination;
        expect(edited.getVehicle('vehicle-1')?.movementState).toBe('running');
        expect(nextDestination?.laneId).toBe(destination.laneId);
        expect(nextDestination?.distance).toBeCloseTo(destination.length - 4);
    });

    it('removes a vehicle that can neither reach its destination nor an exit', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'a', point: { x: 0, z: 0 } },
                { id: 'b', point: { x: 20, z: 0 } },
                { id: 'c', point: { x: 10, z: 20 } },
                { id: 'exit', point: { x: 10, z: 40 } },
            ],
            segments: [
                createSegment('a-b', 'a', 'b'),
                createSegment('b-c', 'b', 'c'),
                createSegment('c-a', 'c', 'a'),
                createSegment('exit-road', 'c', 'exit'),
            ],
        };
        const graph: LaneGraph = buildLaneGraph(network);
        const [exit] = findExitLaneEndpoints(graph);
        const result = findShortestRoute(
            graph,
            { distance: 0, laneId: 'a-b:forward:0' },
            { distance: exit.length, laneId: exit.laneId },
        );
        if (!result.success) throw new Error('Expected a route.');
        const simulation = new VehicleSimulation(graph);
        simulation.spawn(
            'vehicle-1',
            createVehicleRouteSnapshot(result.route),
            2,
        );
        expect(simulation.getVehicle('vehicle-1')).not.toBeNull();

        const edited = simulation.reconcileLaneGraph(
            buildLaneGraph(withoutRoad(network, 'exit-road')),
            {},
        );
        expect(edited.getVehicle('vehicle-1')).toBeNull();
    });

    it.each([
        ['before the new junction', 'west-road:forward:0', 'east-road', 1],
        ['inside the new junction', 'west-road:forward:0', 'east-road', 5],
        ['behind the new junction', 'west-road:forward:0', 'east-road', 8],
        ['toward the split road', 'east-road:backward:0', 'west-road', 2],
    ])(
        'keeps a vehicle %s driving when a side road is built and removed',
        (_name, startLaneId, targetSegmentId, distance) => {
            const network: RoadNetwork = createCrossNetwork();
            const graph: LaneGraph = buildLaneGraph(network);
            const direction: string = startLaneId.split(':')[1];
            const routeResult = findShortestRoute(
                graph,
                { distance: 0, laneId: startLaneId },
                { distance: 7, laneId: `${targetSegmentId}:${direction}:0` },
            );
            if (!routeResult.success) {
                throw new Error('Expected a route through the junction.');
            }
            const simulation = new VehicleSimulation(graph);
            simulation.spawn(
                'vehicle-1',
                createVehicleRouteSnapshot(routeResult.route),
                distance,
                1,
                1,
            );
            const before = simulation.getVehicle('vehicle-1');
            const built = insertRoadSegment(
                network,
                null,
                { x: -5, z: 0 },
                null,
                { x: -5, z: 6 },
                'two-lane',
            );
            if (!built.success) throw new Error(built.error);
            const removed = removeRoadSection(
                built.network,
                built.segments[0].id,
                { x: -5, z: 3 },
            );
            if (!removed.success) throw new Error(removed.error);

            const split = simulation.reconcileLaneGraph(
                buildLaneGraph(built.network),
                {},
            );
            const joined = split.reconcileLaneGraph(
                buildLaneGraph(removed.network),
                {},
            );
            for (const edited of [split, joined]) {
                const vehicle = edited.getVehicle('vehicle-1');
                expect(vehicle?.movementState).toBe('running');
                expect(vehicle?.speed).toBe(before?.speed);
                expect(vehicle?.position?.x).toBeCloseTo(
                    before?.position?.x ?? NaN,
                );
                expect(vehicle?.position?.z).toBeCloseTo(
                    before?.position?.z ?? NaN,
                );
            }
            expect(removed.network.segments).toHaveLength(
                network.segments.length,
            );

            for (const edited of [split, joined]) {
                for (let step: number = 0; step < 1500; step += 1) {
                    edited.advance(0.02);
                }
                expect(edited.getVehicle('vehicle-1')?.movementState).toBe(
                    'completed',
                );
            }
        },
    );

    it('drives to the end of a road that became longer again', () => {
        const network: RoadNetwork = createCrossNetwork();
        const built = insertRoadSegment(
            network,
            null,
            { x: -5, z: 0 },
            null,
            { x: -5, z: 6 },
            'two-lane',
        );
        if (!built.success) throw new Error(built.error);
        const removed = removeRoadSection(built.network, built.segments[0].id, {
            x: -5,
            z: 3,
        });
        if (!removed.success) throw new Error(removed.error);
        const splitGraph: LaneGraph = buildLaneGraph(built.network);
        // The first piece keeps the ID of the road, but not its length.
        const exitLane = splitGraph.lanes.find(
            ({ id }) => id === 'west-road:backward:0',
        );
        if (exitLane === undefined) throw new Error('Expected an exit lane.');
        const routeResult = findShortestRoute(
            splitGraph,
            { distance: 0, laneId: 'east-road:backward:0' },
            {
                distance: calculateRoadPathLength(exitLane.centerline),
                laneId: exitLane.id,
            },
        );
        if (!routeResult.success) throw new Error('Expected a route.');
        const simulation = new VehicleSimulation(splitGraph);
        simulation.spawn(
            'vehicle-1',
            createVehicleRouteSnapshot(routeResult.route),
            2,
        );

        const joined = simulation.reconcileLaneGraph(
            buildLaneGraph(removed.network),
            {},
        );
        for (let step: number = 0; step < 1500; step += 1) joined.advance(0.02);

        const vehicle = joined.getVehicle('vehicle-1');
        expect(vehicle?.movementState).toBe('completed');
        expect(vehicle?.position?.x).toBeCloseTo(
            exitLane.centerline.at(-1)?.x ?? NaN,
        );
    });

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

/**
 * Adds a second junction behind the east road, with two more roads.
 */
function createChainNetwork(): RoadNetwork {
    const network: RoadNetwork = createCrossNetwork();

    return {
        nodes: [
            ...network.nodes,
            { id: 'far', point: { x: 20, z: 0 } },
            { id: 'side', point: { x: 10, z: 10 } },
        ],
        segments: [
            ...network.segments,
            createSegment('far-road', 'east', 'far'),
            createSegment('side-road', 'east', 'side'),
        ],
    };
}

function withoutRoad(network: RoadNetwork, segmentId: string): RoadNetwork {
    return {
        ...network,
        segments: network.segments.filter(({ id }) => id !== segmentId),
    };
}

/**
 * Places a vehicle on its first lane, or inside the junction behind it.
 */
function spawnBetween(
    simulation: VehicleSimulation,
    graph: LaneGraph,
    vehicleId: string,
    startSegmentId: string,
    targetSegmentId: string,
    distance: number,
    isInJunction: boolean,
): void {
    const findLaneId = (segmentId: string, isApproach: boolean): string => {
        const lane = graph.lanes.find(
            (candidate) =>
                candidate.segmentId === segmentId &&
                (isApproach ? candidate.endNodeId : candidate.startNodeId) ===
                    'center',
        );
        if (lane === undefined) throw new Error(`No lane on ${segmentId}.`);
        return lane.id;
    };
    const result = findShortestRoute(
        graph,
        { distance: 0, laneId: findLaneId(startSegmentId, true) },
        { distance: 5, laneId: findLaneId(targetSegmentId, false) },
    );
    if (!result.success) throw new Error('Expected a route.');

    const route = createVehicleRouteSnapshot(result.route);
    const laneLength: number = resolveVehicleRoutePaths(graph, route)[0].metrics
        .length;
    simulation.spawn(
        vehicleId,
        route,
        isInJunction ? laneLength + distance : distance,
        1,
        1,
    );
}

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
