import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { isVehiclePathWithinPavement } from '#/roads/roadPavement';
import {
    createVehicleFootprint,
    isVehicleFootprintOverlapping,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import {
    buildLaneGraph,
    type LaneConnection,
    type LaneGraph,
    type Lane,
} from '#/traffic/lanes/laneGraph';
import {
    buildIntersectionConflicts,
    buildIntersectionPriorities,
} from '#/traffic/intersections';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { createDemoVehicleRoute } from '#/traffic/vehicles/demoRoute';
import type { VehicleRoute, Vehicle } from '#/traffic/vehicles/vehicleModel';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type {
    IntersectionPriorityGraph,
    IntersectionPriorityDecisionEntry,
} from '#/traffic/intersections/priorityModel';
import type { IntersectionConflict } from '#/traffic/intersections/intersectionConflicts';
import type { RoutingResult } from '#/traffic/routing/model';
import type { TrafficSign } from '#/roads/trafficSigns';
import { createTrafficSignApproachAnchor } from '#/traffic/signs/trafficSignPlacement';
import {
    generateAutomaticSignalProgram,
    type JunctionTrafficSignalController,
} from '#/traffic/signals/trafficSignalProgram';
import { JUNCTION_STOP_LINE_DISTANCE } from '#/traffic/vehicles/vehicleSimulationConstants';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'south', point: { x: 0, z: -10 } },
    { id: 'far-east', point: { x: 20, z: 0 } },
    { id: 'far-north', point: { x: -10, z: 10 } },
] as const;

describe('VehicleSimulation', () => {
    it('spawns on the first directed lane of a valid route', () => {
        const graph: LaneGraph = createStraightGraph();
        const simulation: VehicleSimulation = createSimulation(
            graph,
            createLaneRoute('road:forward:0'),
        );

        const vehicle: Vehicle | null = simulation.spawn('vehicle-1');

        expect(vehicle?.path).toEqual({ id: 'road:forward:0', kind: 'lane' });
        expect(vehicle?.position).toEqual({ x: -10, z: 0.3125 });
        expect(vehicle?.movementState).toBe('running');
        expect(vehicle?.vehicleTypeId).toBe('hatchback');
        expect(vehicle?.length).toBe(0.7);
        expect(vehicle?.width).toBe(0.31);
    });

    it('preserves selected vehicle types and dimensions through movement', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('east-west-road', 'west', 'east'),
                createSegment('south-north-road', 'south', 'north'),
            ]),
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.1,
            speed: 2,
        });
        const hatchback: Vehicle | null = simulation.spawn(
            'hatchback',
            createLaneRoute('east-west-road:forward:0'),
        );
        const sedan: Vehicle | null = simulation.spawn(
            'sedan',
            createLaneRoute('south-north-road:forward:0'),
            0,
            2,
            2,
            'sedan',
        );

        expect(hatchback?.vehicleTypeId).toBe('hatchback');
        expect(hatchback?.length).toBe(0.7);
        expect(hatchback?.width).toBe(0.31);
        expect(sedan?.vehicleTypeId).toBe('sedan');
        expect(sedan?.length).toBe(0.82);
        expect(sedan?.width).toBe(0.33);

        simulation.advance(0.1);

        expect(simulation.getVehicle('hatchback')?.vehicleTypeId).toBe(
            'hatchback',
        );
        expect(simulation.getVehicle('sedan')?.vehicleTypeId).toBe('sedan');
        expect(
            simulation
                .getInterpolatedVehiclesAt(0.5)
                .every((vehicle) => vehicle.vehicleTypeId !== undefined),
        ).toBe(true);
    });

    it('gives an explicit simulation default type precedence over legacy sizes', () => {
        const simulation = new VehicleSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
            {
                defaultVehicleTypeId: 'sedan',
                vehicleLength: 0.48,
                vehicleWidth: 0.28,
            },
        );

        const vehicle: Vehicle | null = simulation.spawn('vehicle-1');

        expect(vehicle?.vehicleTypeId).toBe('sedan');
        expect(vehicle?.length).toBe(0.82);
        expect(vehicle?.width).toBe(0.33);
    });

    it('preserves vehicle type identity across pause, resume and reset', () => {
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
        );

        expect(
            simulation.spawn('sedan', undefined, 0, 2, 2, 'sedan'),
        ).not.toBeNull();
        simulation.advance(0.1);
        simulation.pause();
        expect(simulation.getVehicle('sedan')?.vehicleTypeId).toBe('sedan');
        simulation.resume();
        simulation.advance(0.1);
        expect(simulation.getVehicle('sedan')?.vehicleTypeId).toBe('sedan');

        simulation.reset();

        expect(simulation.getVehicle('sedan')).toBeNull();
        expect(simulation.getCompletedVehicleCount()).toBe(0);
    });

    it('measures the gap on one lane from absolute lane distances', () => {
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
        );
        // The leader route starts 3 units into the lane, so its progress of 1
        // is 4 units from the lane start, 2 units ahead of the follower.
        const midLaneRoute: VehicleRoute = {
            start: { distance: 3, laneId: 'road:forward:0' },
            steps: [{ id: 'road:forward:0', kind: 'lane' }],
        };

        expect(
            simulation.spawn('leader', midLaneRoute, 1, 0, 0),
        ).not.toBeNull();
        expect(simulation.spawn('follower', undefined, 2, 0, 0)).not.toBeNull();

        const leaderLength: number =
            simulation.getVehicle('leader')?.length ?? 0;
        const followerLength: number =
            simulation.getVehicle('follower')?.length ?? 0;

        expect(simulation.getFollowingGap('follower', 'leader')).toBeCloseTo(
            2 - (leaderLength + followerLength) / 2,
        );
        expect(simulation.getFollowingGap('leader', 'follower')).toBeNull();
    });

    it('advances only in fixed simulation steps', () => {
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
            2,
        );

        simulation.spawn('vehicle-1');
        simulation.advance(0.09);
        expect(simulation.getVehicle()?.position?.x).toBe(-10);
        expect(simulation.getSimulationTimeSeconds()).toBe(0);

        simulation.advance(0.01);
        expect(simulation.getVehicle()?.position?.x).toBeCloseTo(-9.8);
        expect(simulation.getSimulationTimeSeconds()).toBeCloseTo(0.1);

        simulation.pause();
        simulation.advance(0.5);
        expect(simulation.getSimulationTimeSeconds()).toBeCloseTo(0.1);

        simulation.resume();
        simulation.advance(0.1);
        expect(simulation.getSimulationTimeSeconds()).toBeCloseTo(0.2);
    });

    it('uses the default fixed step when a non-positive value is configured', () => {
        const simulation: VehicleSimulation = new VehicleSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
            { fixedStepSeconds: 0, speed: 2 },
        );

        expect(simulation.spawn('vehicle-1')).not.toBeNull();

        simulation.advance(0.1);

        expect(simulation.getVehicle()?.position?.x).toBeGreaterThan(-10);
    });

    it('updates independently moving vehicles on different routes', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('east-west-road', 'west', 'east'),
                createSegment('south-north-road', 'south', 'north'),
            ]),
        );
        const firstRoute: VehicleRoute = createLaneRoute(
            'east-west-road:forward:0',
        );
        const secondRoute: VehicleRoute = createLaneRoute(
            'south-north-road:forward:0',
        );
        const simulation = new VehicleSimulation(graph, firstRoute, {
            fixedStepSeconds: 0.1,
            speed: 2,
        });

        expect(simulation.spawn('vehicle-1')).not.toBeNull();
        expect(simulation.spawn('vehicle-2', secondRoute)).not.toBeNull();
        simulation.advance(0.1);

        expect(simulation.getVehicles().map((vehicle) => vehicle.id)).toEqual([
            'vehicle-1',
            'vehicle-2',
        ]);
        expect(simulation.getVehicle('vehicle-1')?.position?.x).toBeCloseTo(
            -9.8,
        );
        expect(simulation.getVehicle('vehicle-2')?.position?.z).toBeGreaterThan(
            -10,
        );
    });

    it('makes the lower-priority X-junction vehicle yield and resume', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const westToEast: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const southToNorth: VehicleRoute = createCrossingRoute(
            graph,
            'south-road:forward:0',
            'north-road:forward:0',
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.05,
            speed: 2,
        });
        const priorities: IntersectionPriorityGraph =
            buildIntersectionPriorities(
                graph,
                buildIntersectionConflicts(graph),
            );
        const yieldingVehicleId: string = getYieldingVehicleId(
            priorities,
            westToEast,
            southToNorth,
        );

        const prioritizedVehicleId: string =
            yieldingVehicleId === 'west-east' ? 'south-north' : 'west-east';
        const prioritizedRoute: VehicleRoute =
            prioritizedVehicleId === 'west-east' ? westToEast : southToNorth;
        const yieldingRoute: VehicleRoute =
            yieldingVehicleId === 'west-east' ? westToEast : southToNorth;

        simulation.spawn(prioritizedVehicleId, prioritizedRoute, 5, 0.5, 0.5);
        simulation.spawn(yieldingVehicleId, yieldingRoute);
        advanceSimulation(simulation, 5.5, 0.05);

        const yieldingVehicle: Vehicle | null =
            simulation.getVehicle(yieldingVehicleId);

        expect(yieldingVehicle?.path?.kind).toBe('lane');
        expect(yieldingVehicle?.speed).toBeLessThan(0.1);
        advanceSimulation(simulation, 8, 0.05);

        expect(simulation.getVehicle(yieldingVehicleId)?.speed).toBeGreaterThan(
            0,
        );
    });

    it('completes a STOP route after a safe mandatory stop', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const route: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            {
                fixedStepSeconds: 0.05,
                speed: 2,
                trafficSigns: [createStopSign('west-road')],
            },
        );

        expect(simulation.spawn('stop-vehicle', route)).not.toBeNull();
        advanceSimulation(simulation, 12, 0.05);

        const vehicle: Vehicle | null = simulation.getVehicle('stop-vehicle');

        expect(vehicle).not.toBeNull();
        expect(vehicle?.movementState).toBe('completed');
        expect(simulation.getCompletedVehicleCount()).toBe(1);
    });

    it('waits at STOP for conflicting traffic and resumes after it clears', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const stopRoute: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const conflictingRoute: VehicleRoute = createCrossingRoute(
            graph,
            'south-road:forward:0',
            'north-road:forward:0',
        );
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            {
                fixedStepSeconds: 0.05,
                speed: 2,
                trafficSigns: [createStopSign('west-road')],
            },
        );

        expect(simulation.spawn('stop-vehicle', stopRoute)).not.toBeNull();
        expect(
            simulation.spawn(
                'conflicting-vehicle',
                conflictingRoute,
                5,
                0.5,
                0.5,
            ),
        ).not.toBeNull();

        advanceSimulation(simulation, 5.5, 0.05);

        expect(simulation.getVehicle('stop-vehicle')?.speed).toBeLessThan(0.1);

        advanceSimulation(simulation, 8, 0.05);

        expect(simulation.getVehicle('stop-vehicle')).not.toBeNull();
        expect(simulation.getVehicle('stop-vehicle')?.speed).toBeGreaterThan(0);
    });

    it('resolves two opposing STOP approaches without a permanent deadlock', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const westToEast: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const eastToWest: VehicleRoute = createCrossingRoute(
            graph,
            'east-road:backward:0',
            'west-road:backward:0',
        );
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            {
                fixedStepSeconds: 0.05,
                speed: 2,
                trafficSigns: [
                    createStopSignAtLane(
                        graph,
                        'west-road:forward:0',
                        'west-road',
                    ),
                    createStopSignAtLane(
                        graph,
                        'east-road:backward:0',
                        'east-road',
                    ),
                ],
            },
        );

        expect(simulation.spawn('west-vehicle', westToEast)).not.toBeNull();
        expect(simulation.spawn('east-vehicle', eastToWest)).not.toBeNull();

        advanceSimulation(simulation, 25, 0.05);

        expect(simulation.getCompletedVehicleCount()).toBe(2);
    });

    it('releases multiple vehicles queued behind one STOP approach in order', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const route: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            {
                fixedStepSeconds: 0.05,
                speed: 2,
                trafficSigns: [createStopSign('west-road')],
            },
        );

        expect(simulation.spawn('first-stop-vehicle', route, 0)).not.toBeNull();
        expect(
            simulation.spawn('second-stop-vehicle', route, 2.5),
        ).not.toBeNull();
        expect(simulation.spawn('third-stop-vehicle', route, 5)).not.toBeNull();

        advanceSimulation(simulation, 30, 0.05);

        expect(simulation.getCompletedVehicleCount()).toBe(3);
    });

    it('preserves a STOP vehicle state across pause and resume', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const route: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            {
                fixedStepSeconds: 0.05,
                speed: 2,
                trafficSigns: [createStopSign('west-road')],
            },
        );

        expect(simulation.spawn('paused-stop-vehicle', route)).not.toBeNull();
        let stoppedVehicle: Vehicle | null = null;

        for (let step: number = 0; step < 200; step += 1) {
            simulation.advance(0.05);
            const candidate: Vehicle | null = simulation.getVehicle(
                'paused-stop-vehicle',
            );

            if (
                candidate?.movementState === 'running' &&
                candidate.path?.id === 'west-road:forward:0' &&
                candidate.speed < 0.1
            ) {
                stoppedVehicle = candidate;
                break;
            }
        }

        expect(stoppedVehicle?.speed).toBeLessThan(0.1);
        const stoppedLane: Lane | undefined = graph.lanes.find(
            (lane) => lane.id === 'west-road:forward:0',
        );
        const stopAnchor = createTrafficSignApproachAnchor(
            graph,
            createStopSign('west-road'),
        );
        const laneAnchor = stopAnchor?.lanes.find(
            (anchor) => anchor.lane.id === 'west-road:forward:0',
        );

        expect(stoppedLane).not.toBeUndefined();
        expect(laneAnchor).not.toBeUndefined();
        if (stoppedLane !== undefined && laneAnchor !== undefined) {
            expect(
                calculateRoadPathLength(stoppedLane.centerline) -
                    (stoppedVehicle?.progress ?? 0) -
                    (stoppedVehicle?.length ?? 0) / 2,
            ).toBeGreaterThanOrEqual(laneAnchor.distanceFromLaneEnd - 0.001);
        }

        simulation.pause();
        const pausedPosition = simulation.getVehicle(
            'paused-stop-vehicle',
        )?.position;
        advanceSimulation(simulation, 2, 0.05);
        expect(simulation.getVehicle('paused-stop-vehicle')?.position).toEqual(
            pausedPosition,
        );

        simulation.resume();
        advanceSimulation(simulation, 15, 0.05);

        expect(simulation.getCompletedVehicleCount()).toBe(1);
    });

    it('preserves YIELD behavior when another approach has a STOP sign', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const stopRoute: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const yieldRoute: VehicleRoute = createCrossingRoute(
            graph,
            'south-road:forward:0',
            'north-road:forward:0',
        );
        const yieldSign: TrafficSign = {
            ...createStopSignAtLane(
                graph,
                'south-road:forward:0',
                'south-road',
            ),
            type: 'yield',
        };
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            {
                fixedStepSeconds: 0.05,
                speed: 2,
                trafficSigns: [createStopSign('west-road'), yieldSign],
            },
        );

        expect(simulation.spawn('stop-vehicle', stopRoute)).not.toBeNull();
        expect(simulation.spawn('yield-vehicle', yieldRoute)).not.toBeNull();

        advanceSimulation(simulation, 25, 0.05);

        expect(simulation.getCompletedVehicleCount()).toBe(2);
    });

    it('never occupies conflicting X-junction connections simultaneously', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const conflict: IntersectionConflict | undefined =
            buildIntersectionConflicts(graph).conflicts.find(
                (entry) => entry.type === 'crossing',
            );

        if (conflict === undefined) {
            throw new Error('Expected a crossing conflict in the X junction.');
        }

        const firstRoute: VehicleRoute = createRouteFromConnection(
            graph,
            conflict.firstConnectionId,
        );
        const secondRoute: VehicleRoute = createRouteFromConnection(
            graph,
            conflict.secondConnectionId,
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            speed: 2,
        });

        simulation.spawn('first', firstRoute);
        simulation.spawn('second', secondRoute);

        for (let step: number = 0; step < 700; step += 1) {
            simulation.advance(0.02);
            const connectionVehicleCount: number = simulation
                .getVehicles()
                .filter(
                    (vehicle) =>
                        vehicle.path?.id === conflict.firstConnectionId ||
                        vehicle.path?.id === conflict.secondConnectionId,
                ).length;

            expect(connectionVehicleCount).toBeLessThanOrEqual(1);
        }
    });

    it('lets opposing straight vehicles enter together under automatic signals', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) throw new Error('Expected signal program.');
        const phase = generated.controller.phases.find(
            (candidate) =>
                graph.connections.filter(
                    (connection) =>
                        candidate.movementConnectionIds.includes(
                            connection.id,
                        ) && connection.movement === 'straight',
                ).length >= 2,
        );
        if (phase === undefined)
            throw new Error('Expected opposing green movements.');
        const connections = graph.connections
            .filter(
                (connection) =>
                    phase.movementConnectionIds.includes(connection.id) &&
                    connection.movement === 'straight',
            )
            .slice(0, 2);
        const controller = {
            ...generated.controller,
            phases: [
                phase,
                ...generated.controller.phases.filter(
                    (item) => item.id !== phase.id,
                ),
            ],
        };
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [controller],
        });
        for (const [index, connection] of connections.entries()) {
            expect(
                simulation.spawn(
                    `opposing-${index}`,
                    createRouteFromConnection(graph, connection.id),
                ),
            ).not.toBeNull();
        }
        let bothInside = false;
        for (let step = 0; step < 500; step += 1) {
            simulation.advance(0.02);
            if (
                connections.every(
                    (connection, index) =>
                        simulation.getVehicle(`opposing-${index}`)?.path?.id ===
                        connection.id,
                )
            )
                bothInside = true;
        }
        expect(bothInside).toBe(true);
    });

    it('holds a vehicle at a red signal until its movement receives green', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) {
            throw new Error('Expected a safe automatic signal program.');
        }
        const redConnection: LaneConnection | undefined =
            graph.connections.find(
                (connection) =>
                    connection.nodeId === 'center' &&
                    !generated.controller.phases[0].movementConnectionIds.includes(
                        connection.id,
                    ),
            );
        if (redConnection === undefined) {
            throw new Error(
                'Expected a movement outside the initial green phase.',
            );
        }
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [generated.controller],
        });
        const signalNodeIds = simulation.getTrafficSignalNodeIds();
        expect(signalNodeIds).toEqual(['center']);
        expect(simulation.getTrafficSignalNodeIds()).toBe(signalNodeIds);
        const route = createRouteFromConnection(graph, redConnection.id);
        expect(simulation.spawn('red-approach', route)).not.toBeNull();

        advanceSimulation(simulation, 8, 0.02);

        expect(simulation.getVehicle('red-approach')?.path?.id).not.toBe(
            redConnection.id,
        );
        expect(simulation.getTrafficSignalSnapshot('center')?.interval).toBe(
            'green',
        );
    });

    it('requires a full stop before admitting a right turn on circular red', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const fixture = createRightOnRedSignalFixture(graph);
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            rightOnRedPolicy: 'allowed',
            trafficSignalControllers: [fixture.controller],
        });

        expect(
            simulation.spawn(
                'right-on-red',
                createRouteFromConnection(graph, fixture.rightConnection.id),
                0,
                2,
                2,
            ),
        ).not.toBeNull();

        let observedFullStop: boolean = false;
        let enteredOnRed: boolean = false;
        for (let step: number = 0; step < 700; step += 1) {
            simulation.advance(0.02);
            const vehicle: Vehicle | null =
                simulation.getVehicle('right-on-red');
            if (vehicle?.path?.id === fixture.rightConnection.id) {
                enteredOnRed = true;
                break;
            }
            if (vehicle?.path?.kind === 'lane' && vehicle.speed <= 0.001) {
                observedFullStop = true;
            }
        }

        expect(observedFullStop).toBe(true);
        expect(enteredOnRed).toBe(true);
        expect(simulation.getTrafficSignalSnapshot('center')?.interval).toBe(
            'green',
        );
    });

    it('keeps right turns stopped on red without an allowed regional policy', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const fixture = createRightOnRedSignalFixture(graph);
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [fixture.controller],
        });

        expect(
            simulation.spawn(
                'right-on-red-disabled',
                createRouteFromConnection(graph, fixture.rightConnection.id),
                0,
                2,
                2,
            ),
        ).not.toBeNull();
        advanceSimulation(simulation, 10, 0.02);

        expect(
            simulation.getVehicle('right-on-red-disabled')?.path?.id,
        ).not.toBe(fixture.rightConnection.id);
        expect(
            simulation.getVehicle('right-on-red-disabled')?.speed,
        ).toBeLessThan(0.001);
    });

    it('does not admit right turns during an all-red interval', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const fixture = createRightOnRedSignalFixture(graph);
        const controller: JunctionTrafficSignalController = {
            ...fixture.controller,
            allRedSeconds: 1,
            phases: fixture.controller.phases.map((phase) => ({
                ...phase,
                greenSeconds: 1,
            })),
            yellowSeconds: 1,
        };
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            rightOnRedPolicy: 'allowed',
            trafficSignalControllers: [controller],
        });

        advanceSimulation(simulation, 2.02, 0.02);
        expect(simulation.getTrafficSignalSnapshot('center')?.interval).toBe(
            'all-red',
        );

        const sourceLane = graph.lanes.find(
            (lane) => lane.id === fixture.rightConnection.sourceLaneId,
        );
        if (sourceLane === undefined) {
            throw new Error('Expected the right-turn source lane.');
        }
        const sourceLaneLength: number = calculateRoadPathLength(
            sourceLane.centerline,
        );
        expect(
            simulation.spawn(
                'right-on-red-all-red',
                createRouteFromConnection(graph, fixture.rightConnection.id),
                Math.max(sourceLaneLength - JUNCTION_STOP_LINE_DISTANCE, 0),
                0,
                2,
            ),
        ).not.toBeNull();
        advanceSimulation(simulation, 0.4, 0.02);

        expect(simulation.getTrafficSignalSnapshot('center')?.interval).toBe(
            'all-red',
        );
        expect(
            simulation.getVehicle('right-on-red-all-red')?.path?.id,
        ).not.toBe(fixture.rightConnection.id);
    });

    it('does not reuse a completed right-on-red stop after the approach geometry changes', () => {
        const network = createXIntersectionNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const fixture = createRightOnRedSignalFixture(graph);
        const sourceLane = graph.lanes.find(
            (lane) => lane.id === fixture.rightConnection.sourceLaneId,
        );
        if (sourceLane === undefined || sourceLane.startNodeId === 'center') {
            throw new Error('Expected an outer right-turn approach lane.');
        }
        const sourceLaneLength: number = calculateRoadPathLength(
            sourceLane.centerline,
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            rightOnRedPolicy: 'allowed',
            trafficSignalControllers: [fixture.controller],
        });
        expect(
            simulation.spawn(
                'reconciled-right-on-red',
                createRouteFromConnection(graph, fixture.rightConnection.id),
                Math.max(sourceLaneLength - JUNCTION_STOP_LINE_DISTANCE, 0),
                0,
                2,
            ),
        ).not.toBeNull();
        simulation.advance(0.02);

        const nextNetwork: RoadNetwork = {
            ...network,
            nodes: network.nodes.map((node) =>
                node.id === sourceLane.startNodeId
                    ? {
                          ...node,
                          point: {
                              x: node.point.x * 1.2,
                              z: node.point.z * 1.2,
                          },
                      }
                    : node,
            ),
        };
        const reconciled = simulation.reconcileLaneGraph(
            buildLaneGraph(nextNetwork),
            {
                fixedStepSeconds: 0.02,
                rightOnRedPolicy: 'allowed',
                trafficSignalControllers: [fixture.controller],
            },
        );
        advanceSimulation(reconciled, 2, 0.02);

        expect(
            reconciled.getVehicle('reconciled-right-on-red')?.path?.id,
        ).not.toBe(fixture.rightConnection.id);
        expect(reconciled.getCompletedVehicleCount()).toBe(0);
    });

    it('invalidates a completed right-on-red stop when its stop line moves', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const fixture = createRightOnRedSignalFixture(graph);
        const sourceLane = graph.lanes.find(
            (lane) => lane.id === fixture.rightConnection.sourceLaneId,
        );
        if (sourceLane === undefined) {
            throw new Error('Expected the right-turn source lane.');
        }
        const sourceLaneLength: number = calculateRoadPathLength(
            sourceLane.centerline,
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            rightOnRedPolicy: 'allowed',
            trafficSignalControllers: [fixture.controller],
        });
        expect(
            simulation.spawn(
                'moved-stop-line-right-on-red',
                createRouteFromConnection(graph, fixture.rightConnection.id),
                Math.max(sourceLaneLength - JUNCTION_STOP_LINE_DISTANCE, 0),
                0,
                2,
            ),
        ).not.toBeNull();
        simulation.advance(0.02);
        simulation.updateCrossingStops([
            {
                distance: 5,
                nodeId: 'center',
                segmentId: sourceLane.segmentId,
            },
        ]);
        advanceSimulation(simulation, 1, 0.02);

        expect(
            simulation.getVehicle('moved-stop-line-right-on-red')?.path?.id,
        ).not.toBe(fixture.rightConnection.id);
        expect(
            simulation.getVehicle('moved-stop-line-right-on-red')?.speed,
        ).toBe(0);
    });

    it('yields a right turn on red to a conflicting protected vehicle and proceeds after it clears', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const fixture = createRightOnRedSignalFixture(graph);
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            rightOnRedPolicy: 'allowed',
            trafficSignalControllers: [fixture.controller],
        });
        const rightLane = graph.lanes.find(
            (lane) => lane.id === fixture.rightConnection.sourceLaneId,
        );
        const straightLane = graph.lanes.find(
            (lane) =>
                lane.id === fixture.protectedStraightConnection.sourceLaneId,
        );
        if (rightLane === undefined || straightLane === undefined) {
            throw new Error('Expected both source lanes.');
        }
        const rightLaneLength: number = calculateRoadPathLength(
            rightLane.centerline,
        );
        const straightLaneLength: number = calculateRoadPathLength(
            straightLane.centerline,
        );

        expect(
            simulation.spawn(
                'right-on-red',
                createRouteFromConnection(graph, fixture.rightConnection.id),
                Math.max(rightLaneLength - JUNCTION_STOP_LINE_DISTANCE, 0),
                0,
                2,
            ),
        ).not.toBeNull();
        expect(
            simulation.spawn(
                'protected-straight',
                createRouteFromConnection(
                    graph,
                    fixture.protectedStraightConnection.id,
                ),
                Math.max(straightLaneLength - 4, 0),
                2,
                2,
            ),
        ).not.toBeNull();

        let waitedForProtectedVehicle: boolean = false;
        let rightTurnEntered: boolean = false;
        for (let step: number = 0; step < 1200; step += 1) {
            simulation.advance(0.02);
            const rightVehicle: Vehicle | null =
                simulation.getVehicle('right-on-red');
            const protectedVehicle: Vehicle | null =
                simulation.getVehicle('protected-straight');
            if (
                protectedVehicle?.path?.id ===
                    fixture.protectedStraightConnection.id &&
                rightVehicle?.path?.id !== fixture.rightConnection.id
            ) {
                waitedForProtectedVehicle = true;
            }
            if (rightVehicle?.path?.id === fixture.rightConnection.id) {
                rightTurnEntered = true;
            }
            if (
                rightVehicle?.movementState === 'completed' &&
                protectedVehicle?.movementState === 'completed'
            ) {
                break;
            }
        }

        expect(waitedForProtectedVehicle).toBe(true);
        expect(rightTurnEntered).toBe(true);
        expect(simulation.getCompletedVehicleCount()).toBe(2);
    });

    it('replays right-on-red admission deterministically and completes finite demand', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const fixture = createRightOnRedSignalFixture(graph);
        const simulateFiniteDemand = (): {
            readonly completedVehicleCount: number;
            readonly vehicle: Vehicle | null;
        } => {
            const simulation = new VehicleSimulation(graph, null, {
                fixedStepSeconds: 0.02,
                rightOnRedPolicy: 'allowed',
                trafficSignalControllers: [fixture.controller],
            });
            simulation.spawn(
                'finite-right-on-red',
                createRouteFromConnection(graph, fixture.rightConnection.id),
                0,
                2,
                2,
            );
            advanceSimulation(simulation, 15, 0.02);
            return {
                completedVehicleCount: simulation.getCompletedVehicleCount(),
                vehicle: simulation.getVehicle('finite-right-on-red'),
            };
        };

        const firstRun = simulateFiniteDemand();
        const replayRun = simulateFiniteDemand();

        expect(firstRun).toEqual(replayRun);
        expect(firstRun.completedVehicleCount).toBe(1);
        expect(firstRun.vehicle?.movementState).toBe('completed');
    });

    it('safely completes deterministic opposing and permissive traffic with the generated program', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) throw new Error('Expected signal program.');
        const phaseIndex = 0;
        const phase = generated.controller.phases[phaseIndex];
        const conflicts = buildIntersectionConflicts(graph).conflicts;
        const pair = graph.connections.flatMap((leftConnection) =>
            graph.connections
                .filter(
                    (straight) =>
                        leftConnection.movement === 'left' &&
                        straight.movement === 'straight' &&
                        phase.movementConnectionIds.includes(
                            leftConnection.id,
                        ) &&
                        phase.movementConnectionIds.includes(straight.id) &&
                        conflicts.some(
                            (conflict) =>
                                (conflict.firstConnectionId ===
                                    leftConnection.id &&
                                    conflict.secondConnectionId ===
                                        straight.id) ||
                                (conflict.secondConnectionId ===
                                    leftConnection.id &&
                                    conflict.firstConnectionId === straight.id),
                        ),
                )
                .map((oncomingStraightConnection) => ({
                    leftConnection,
                    oncomingStraightConnection,
                })),
        )[0];
        if (pair === undefined)
            throw new Error('Expected generated conflicting pair.');
        expect(phaseIndex).toBeGreaterThanOrEqual(0);

        const run = () => {
            const simulation = new VehicleSimulation(graph, null, {
                fixedStepSeconds: 0.02,
                rightOnRedPolicy: 'allowed',
                trafficSignalControllers: [generated.controller],
            });
            advanceSimulation(simulation, phaseIndex * 22, 0.02);
            expect(
                simulation.spawn(
                    'left',
                    createRouteFromConnection(graph, pair.leftConnection.id),
                ),
            ).not.toBeNull();
            expect(
                simulation.spawn(
                    'straight',
                    createRouteFromConnection(
                        graph,
                        pair.oncomingStraightConnection.id,
                    ),
                ),
            ).not.toBeNull();
            let waited = false;
            let overlaps = 0;
            for (let step = 0; step < 3000; step += 1) {
                simulation.advance(0.02);
                const left = simulation.getVehicle('left');
                const straight = simulation.getVehicle('straight');
                if (
                    straight?.path?.id === pair.oncomingStraightConnection.id &&
                    left?.path?.id !== pair.leftConnection.id
                )
                    waited = true;
                const leftFootprint =
                    left?.movementState === 'running'
                        ? createVehicleFootprint(left)
                        : null;
                const straightFootprint =
                    straight?.movementState === 'running'
                        ? createVehicleFootprint(straight)
                        : null;
                if (
                    leftFootprint &&
                    straightFootprint &&
                    isVehicleFootprintOverlapping(
                        leftFootprint,
                        straightFootprint,
                    )
                )
                    overlaps += 1;
            }
            return {
                completed: simulation.getCompletedVehicleCount(),
                left: simulation.getVehicle('left'),
                overlaps,
                straight: simulation.getVehicle('straight'),
                waited,
            };
        };
        const first = run();
        expect(first.waited).toBe(true);
        expect(first.overlaps).toBe(0);
        expect(first.completed).toBe(2);
        expect(run()).toEqual(first);
    });

    it('admits an isolated permissive left turn on green', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const fixture = createPermissiveLeftSignalFixture(graph);
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [fixture.controller],
        });

        expect(
            simulation.spawn(
                'permissive-left',
                createRouteFromConnection(graph, fixture.leftConnection.id),
            ),
        ).not.toBeNull();
        let enteredJunction: boolean = false;
        for (let step: number = 0; step < 700; step += 1) {
            simulation.advance(0.02);
            const vehicle: Vehicle | null =
                simulation.getVehicle('permissive-left');
            if (
                vehicle?.path?.id === fixture.leftConnection.id ||
                vehicle?.movementState === 'completed'
            ) {
                enteredJunction = true;
                break;
            }
        }

        expect(simulation.getTrafficSignalSnapshot('center')?.interval).toBe(
            'green',
        );
        expect(enteredJunction).toBe(true);
    });

    it('holds a non-committed permissive turn through yellow and all-red', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const fixture = createPermissiveLeftSignalFixture(graph);
        const controller: JunctionTrafficSignalController = {
            ...fixture.controller,
            allRedSeconds: 1,
            phases: fixture.controller.phases.map((phase) => ({
                ...phase,
                greenSeconds: 3,
            })),
            yellowSeconds: 1,
        };
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [controller],
        });

        advanceSimulation(simulation, 2.8, 0.02);
        expect(
            simulation.spawn(
                'permissive-left',
                createRouteFromConnection(graph, fixture.leftConnection.id),
                4.5,
                2,
                2,
            ),
        ).not.toBeNull();
        advanceSimulation(simulation, 0.4, 0.02);
        expect(simulation.getTrafficSignalSnapshot('center')?.interval).toBe(
            'yellow',
        );
        expect(simulation.getVehicle('permissive-left')?.path?.id).not.toBe(
            fixture.leftConnection.id,
        );

        advanceSimulation(simulation, 0.8, 0.02);
        expect(simulation.getTrafficSignalSnapshot('center')?.interval).toBe(
            'all-red',
        );
        expect(simulation.getVehicle('permissive-left')?.path?.id).not.toBe(
            fixture.leftConnection.id,
        );

        let enteredJunction: boolean = false;
        for (let step: number = 0; step < 300; step += 1) {
            simulation.advance(0.02);
            if (
                simulation.getVehicle('permissive-left')?.path?.id ===
                fixture.leftConnection.id
            ) {
                enteredJunction = true;
                break;
            }
        }
        expect(enteredJunction).toBe(true);
    });

    it('yields a permissive left turn to protected oncoming traffic and proceeds after it clears', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const pavementLayout = createRoadRenderLayout(
            createXIntersectionNetwork(),
        );
        const fixture = createPermissiveLeftSignalFixture(graph);
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [fixture.controller],
        });
        expect(
            simulation.spawn(
                'permissive-left',
                createRouteFromConnection(graph, fixture.leftConnection.id),
            ),
        ).not.toBeNull();
        expect(
            simulation.spawn(
                'priority-straight',
                createRouteFromConnection(
                    graph,
                    fixture.oncomingStraightConnection.id,
                ),
            ),
        ).not.toBeNull();

        let waitedForOncomingVehicle: boolean = false;
        let leftTurnEntered: boolean = false;
        let overlappingStepCount: number = 0;
        let unsafePavementStepCount: number = 0;
        for (let step: number = 0; step < 1500; step += 1) {
            simulation.advance(0.02);
            const leftTurnVehicle: Vehicle | null =
                simulation.getVehicle('permissive-left');
            const oncomingVehicle: Vehicle | null =
                simulation.getVehicle('priority-straight');
            const isOncomingInConnection: boolean =
                oncomingVehicle?.path?.id ===
                fixture.oncomingStraightConnection.id;

            if (
                isOncomingInConnection &&
                leftTurnVehicle?.path?.id !== fixture.leftConnection.id
            ) {
                waitedForOncomingVehicle = true;
            }
            if (leftTurnVehicle?.path?.id === fixture.leftConnection.id) {
                leftTurnEntered = true;
            }
            const leftFootprint: VehicleFootprint | null =
                leftTurnVehicle?.movementState === 'running'
                    ? createVehicleFootprint(leftTurnVehicle)
                    : null;
            const oncomingFootprint: VehicleFootprint | null =
                oncomingVehicle?.movementState === 'running'
                    ? createVehicleFootprint(oncomingVehicle)
                    : null;
            if (
                leftFootprint !== null &&
                oncomingFootprint !== null &&
                isVehicleFootprintOverlapping(leftFootprint, oncomingFootprint)
            ) {
                overlappingStepCount += 1;
            }
            for (const vehicle of [leftTurnVehicle, oncomingVehicle]) {
                if (
                    vehicle?.movementState !== 'running' ||
                    vehicle.path === null
                ) {
                    continue;
                }
                const pathPoints = getVehiclePathPoints(graph, vehicle);
                if (
                    pathPoints === undefined ||
                    !isVehiclePathWithinPavement(
                        pavementLayout,
                        pathPoints,
                        vehicle.length,
                        vehicle.width,
                    )
                ) {
                    unsafePavementStepCount += 1;
                }
            }
            if (
                leftTurnVehicle?.movementState === 'completed' &&
                oncomingVehicle?.movementState === 'completed'
            ) {
                break;
            }
        }

        expect(waitedForOncomingVehicle).toBe(true);
        expect(leftTurnEntered).toBe(true);
        expect(overlappingStepCount).toBe(0);
        expect(unsafePavementStepCount).toBe(0);
        expect(simulation.getVehicle('permissive-left')?.movementState).toBe(
            'completed',
        );
        expect(simulation.getVehicle('priority-straight')?.movementState).toBe(
            'completed',
        );
    });

    it('preserves signal timing across pause and deterministically resumes permissive demand', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const fixture = createPermissiveLeftSignalFixture(graph);
        const firstSimulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [fixture.controller],
        });
        const replaySimulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [fixture.controller],
        });
        for (const simulation of [firstSimulation, replaySimulation]) {
            expect(
                simulation.spawn(
                    'permissive-left',
                    createRouteFromConnection(graph, fixture.leftConnection.id),
                ),
            ).not.toBeNull();
        }

        for (const simulation of [firstSimulation, replaySimulation]) {
            advanceSimulation(simulation, 2, 0.02);
            simulation.pause();
        }
        const pausedVehicle: Vehicle | null =
            firstSimulation.getVehicle('permissive-left');
        const pausedSignal = firstSimulation.getTrafficSignalSnapshot('center');
        for (const simulation of [firstSimulation, replaySimulation]) {
            advanceSimulation(simulation, 3, 0.02);
            expect(simulation.getVehicle('permissive-left')?.position).toEqual(
                pausedVehicle?.position,
            );
            expect(simulation.getTrafficSignalSnapshot('center')).toEqual(
                pausedSignal,
            );
            simulation.resume();
            advanceSimulation(simulation, 5, 0.02);
        }

        expect(firstSimulation.getVehicle('permissive-left')?.position).toEqual(
            replaySimulation.getVehicle('permissive-left')?.position,
        );
        expect(firstSimulation.getTrafficSignalSnapshot('center')).toEqual(
            replaySimulation.getTrafficSignalSnapshot('center'),
        );
    });

    it('lets every individual movement pass during an automatic signal cycle', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) throw new Error('Expected signal program.');
        const cycleSeconds = generated.controller.phases.reduce(
            (total, phase) =>
                total +
                phase.greenSeconds +
                generated.controller.yellowSeconds +
                generated.controller.allRedSeconds,
            0,
        );
        for (const connection of graph.connections.filter(
            (item) => item.nodeId === 'center',
        )) {
            const simulation = new VehicleSimulation(graph, null, {
                fixedStepSeconds: 0.02,
                trafficSignalControllers: [generated.controller],
            });
            simulation.spawn(
                'vehicle',
                createRouteFromConnection(graph, connection.id),
            );
            advanceSimulation(simulation, cycleSeconds + 15, 0.02);
            expect(
                simulation.getVehicle('vehicle')?.movementState,
                connection.id,
            ).toBe('completed');
            expect(simulation.getRerouteCount(), connection.id).toBe(0);
        }
    });

    it('clears vehicles waiting on all approaches across signal cycles', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) throw new Error('Expected signal program.');
        const cycleSeconds = generated.controller.phases.reduce(
            (total, phase) =>
                total +
                phase.greenSeconds +
                generated.controller.yellowSeconds +
                generated.controller.allRedSeconds,
            0,
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [generated.controller],
        });
        const sourceLaneIds = new Set<string>();
        for (const connection of graph.connections.filter(
            (item) => item.nodeId === 'center',
        )) {
            if (sourceLaneIds.has(connection.sourceLaneId)) continue;
            sourceLaneIds.add(connection.sourceLaneId);
            expect(
                simulation.spawn(
                    connection.id,
                    createRouteFromConnection(graph, connection.id),
                ),
            ).not.toBeNull();
        }
        advanceSimulation(simulation, cycleSeconds * 2 + 15, 0.02);
        for (const connection of graph.connections.filter((item) =>
            sourceLaneIds.has(item.sourceLaneId),
        )) {
            const vehicle = simulation.getVehicle(connection.id);
            if (vehicle !== null)
                expect(vehicle.movementState, connection.id).toBe('completed');
        }
    });

    it('preserves active vehicles and enters all-red when a live program is added', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) {
            throw new Error('Expected a safe automatic signal program.');
        }
        const route = createRouteFromConnection(
            graph,
            generated.controller.phases[0].movementConnectionIds[0],
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
        });
        expect(simulation.spawn('live-edit-vehicle', route)).not.toBeNull();
        advanceSimulation(simulation, 0.5, 0.02);
        const beforeEdit = simulation.getVehicle('live-edit-vehicle');
        expect(beforeEdit).not.toBeNull();

        const editedSimulation = simulation.reconcileLaneGraph(graph, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [generated.controller],
        });

        expect(editedSimulation.getVehicle('live-edit-vehicle')).not.toBeNull();
        expect(
            editedSimulation.getVehicle('live-edit-vehicle')?.position?.x,
        ).toBeCloseTo(beforeEdit?.position?.x ?? 0);
        expect(
            editedSimulation.getVehicle('live-edit-vehicle')?.position?.z,
        ).toBeCloseTo(beforeEdit?.position?.z ?? 0);
        expect(
            editedSimulation.getTrafficSignalSnapshot('center')?.interval,
        ).toBe('all-red');
    });

    it('validates a new signal program against the current graph while an old connection is occupied', () => {
        const graph = createXIntersectionGraph();
        const oldConnection = graph.connections.find(
            (connection) => connection.nodeId === 'center',
        );
        if (oldConnection === undefined)
            throw new Error('Expected connection.');
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
        });
        const route = createRouteFromConnection(graph, oldConnection.id);
        expect(simulation.spawn('occupant', route)).not.toBeNull();
        for (
            let step = 0;
            step < 1000 &&
            simulation.getVehicle('occupant')?.path?.kind !== 'connection';
            step += 1
        ) {
            simulation.advance(0.02);
        }
        expect(simulation.getVehicle('occupant')?.path?.id).toBe(
            oldConnection.id,
        );
        const nextGraph = {
            ...graph,
            connections: graph.connections.filter(
                (connection) => connection.id !== oldConnection.id,
            ),
            trajectories: graph.trajectories.filter(
                (trajectory) => trajectory.connectionId !== oldConnection.id,
            ),
        };
        const generated = generateAutomaticSignalProgram(nextGraph, 'center');
        if (!generated.success)
            throw new Error(`Expected signal program: ${generated.error}`);
        const reconciled = simulation.reconcileLaneGraph(nextGraph, {
            trafficSignalControllers: [generated.controller],
        });
        expect(reconciled.getVehicle('occupant')?.path?.id).toBe(
            oldConnection.id,
        );
        expect(reconciled.getTrafficSignalNodeIds()).toContain('center');
        expect(reconciled.getTrafficSignalSnapshot('center')?.interval).toBe(
            'all-red',
        );
        advanceSimulation(reconciled, 5, 0.02);
        expect(reconciled.getTrafficSignalNodeIds()).toContain('center');
    });

    it('keeps vehicles with different destinations independent', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('east-west-road', 'west', 'east'),
                createSegment('south-north-road', 'south', 'north'),
            ]),
        );
        const firstRoute: VehicleRoute = createPartialLaneRoute(
            'east-west-road:forward:0',
            6,
        );
        const secondRoute: VehicleRoute = createPartialLaneRoute(
            'south-north-road:forward:0',
            12,
        );
        const simulation: VehicleSimulation = createSimulation(
            graph,
            firstRoute,
            2,
        );

        simulation.spawn('vehicle-1', firstRoute);
        simulation.spawn('vehicle-2', secondRoute);
        advanceSimulation(simulation, 0.1);

        expect(simulation.getVehicles()).toHaveLength(2);
        expect(simulation.getVehicle('vehicle-1')?.progress).toBeLessThan(6);
        expect(simulation.getVehicle('vehicle-2')?.progress).toBeLessThan(12);
    });

    it('brakes smoothly and stops behind a stationary leader', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            2,
        );

        simulation.spawn('leader', route, 10, 0, 0);
        simulation.spawn('follower', route, 0, 2, 2);
        advanceSimulation(simulation, 6);

        const follower: Vehicle | null = simulation.getVehicle('follower');

        expect(follower?.speed).toBeLessThan(0.1);
        expect(
            getNetFollowingGap(simulation, 'follower', 'leader'),
        ).toBeGreaterThanOrEqual(0.199);
    });

    it('forms a stable queue of three vehicles without overlap', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            2,
        );

        simulation.spawn('leader', route, 12, 0, 0);
        simulation.spawn('middle', route, 6, 2, 2);
        simulation.spawn('rear', route, 0, 2, 2);
        let minimumFollowingGap: number = Number.POSITIVE_INFINITY;

        for (let step: number = 0; step < 150; step += 1) {
            simulation.advance(0.1);
            minimumFollowingGap = Math.min(
                minimumFollowingGap,
                getNetFollowingGap(simulation, 'middle', 'leader'),
                getNetFollowingGap(simulation, 'rear', 'middle'),
            );
        }

        expect(simulation.getVehicles()).toHaveLength(3);
        expect(
            getNetFollowingGap(simulation, 'middle', 'leader'),
        ).toBeGreaterThanOrEqual(0.199);
        expect(
            getNetFollowingGap(simulation, 'rear', 'middle'),
        ).toBeGreaterThanOrEqual(0.199);
        expect(minimumFollowingGap).toBeGreaterThanOrEqual(0.199);
        expect(simulation.getVehicle('middle')?.speed).toBeLessThan(0.1);
        expect(simulation.getVehicle('rear')?.speed).toBeLessThan(0.1);
    });

    it('stops and resumes the leader of a deterministic five-vehicle queue', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            2,
            0.02,
        );
        const vehicleIds: readonly string[] = [
            'leader',
            'vehicle-2',
            'vehicle-3',
            'vehicle-4',
            'vehicle-5',
        ];
        const initialDistances: readonly number[] = [15, 12, 9, 6, 3];

        for (let index: number = 0; index < vehicleIds.length; index += 1) {
            expect(
                simulation.spawn(
                    vehicleIds[index],
                    route,
                    initialDistances[index],
                    2,
                    2,
                ),
            ).not.toBeNull();
        }

        advanceSimulation(simulation, 0.5, 0.02);
        expect(simulation.stopLeadingVehicle()).toBe('leader');
        simulation.advance(0.02);
        const firstBrakingSpeed: number =
            simulation.getVehicle('leader')?.speed ?? 0;

        expect(firstBrakingSpeed).toBeGreaterThan(0);
        expect(firstBrakingSpeed).toBeLessThan(2);

        let minimumFollowingGap: number = Number.POSITIVE_INFINITY;
        for (let step: number = 0; step < 299; step += 1) {
            simulation.advance(0.02);
            for (let index: number = 1; index < vehicleIds.length; index += 1) {
                minimumFollowingGap = Math.min(
                    minimumFollowingGap,
                    getNetFollowingGap(
                        simulation,
                        vehicleIds[index],
                        vehicleIds[index - 1],
                    ),
                );
            }
        }

        expect(simulation.getVehicle('leader')?.desiredSpeed).toBe(0);
        expect(simulation.getVehicle('leader')?.speed).toBeLessThan(0.1);
        expect(minimumFollowingGap).toBeGreaterThanOrEqual(0.199);
        for (const vehicleId of vehicleIds.slice(1)) {
            expect(simulation.getVehicle(vehicleId)?.speed).toBeLessThan(0.1);
        }
        const finalFollowingGaps: number[] = vehicleIds
            .slice(1)
            .map((vehicleId, index) =>
                getNetFollowingGap(simulation, vehicleId, vehicleIds[index]),
            );

        expect(
            Math.max(...finalFollowingGaps) - Math.min(...finalFollowingGaps),
        ).toBeGreaterThan(0.01);

        const queuedFollowerSpeed: number =
            simulation.getVehicle('vehicle-2')?.speed ?? 0;
        expect(simulation.resumeLeadingVehicle()).toBe('leader');
        expect(simulation.getVehicle('leader')?.desiredSpeed).toBe(2);
        simulation.advance(2.5);

        expect(simulation.getVehicle('leader')?.speed).toBeGreaterThan(0);
        expect(simulation.getVehicle('vehicle-2')?.speed).toBeGreaterThan(
            queuedFollowerSpeed,
        );
        for (const vehicleId of vehicleIds.slice(1)) {
            expect(
                simulation.getVehicle(vehicleId)?.speed,
            ).toBeGreaterThanOrEqual(0);
        }
    });

    it('starts queued followers in order after their reaction delays', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation = new VehicleSimulation(createStraightGraph(), route, {
            fixedStepSeconds: 0.02,
            maximumReactionDelaySeconds: 0.1,
            minimumReactionDelaySeconds: 0.1,
            speed: 2,
        });
        const vehicleIds: readonly string[] = [
            'leader',
            'vehicle-2',
            'vehicle-3',
        ];

        simulation.spawn('leader', route, 10, 2, 2);
        simulation.spawn('vehicle-2', route, 7, 2, 2);
        simulation.spawn('vehicle-3', route, 4, 2, 2);
        advanceSimulation(simulation, 3, 0.02);
        expect(simulation.stopLeadingVehicle()).toBe('leader');
        advanceSimulation(simulation, 3, 0.02);
        expect(simulation.resumeLeadingVehicle()).toBe('leader');

        const firstMovingStep: Array<number | null> = vehicleIds.map(
            () => null,
        );
        for (let step: number = 0; step < 100; step += 1) {
            simulation.advance(0.02);
            for (let index: number = 0; index < vehicleIds.length; index += 1) {
                if (
                    firstMovingStep[index] === null &&
                    (simulation.getVehicle(vehicleIds[index])?.speed ?? 0) >
                        0.01
                ) {
                    firstMovingStep[index] = step;
                }
            }
        }

        expect(firstMovingStep[0]).not.toBeNull();
        expect(firstMovingStep[1]).not.toBeNull();
        expect(firstMovingStep[2]).not.toBeNull();
        expect(firstMovingStep[0]).toBeLessThan(firstMovingStep[1] ?? 0);
        expect(firstMovingStep[1]).toBeLessThan(firstMovingStep[2] ?? 0);
    });

    it('supports a ten-vehicle fleet with stable IDs and safe spacing', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            2,
        );

        for (let index: number = 0; index < 10; index += 1) {
            expect(
                simulation.spawn(
                    `vehicle-${index + 1}`,
                    route,
                    (20 * index) / 10,
                ),
            ).not.toBeNull();
        }

        expect(simulation.getVehicles()).toHaveLength(10);
        expect(simulation.getVehicles().map((vehicle) => vehicle.id)).toEqual(
            Array.from({ length: 10 }, (_, index) => `vehicle-${index + 1}`),
        );
    });

    it('slows a vehicle when it approaches a slower vehicle', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            2,
        );

        simulation.spawn('leader', route, 10, 0.5, 0.5);
        simulation.spawn('follower', route, 0, 2, 2);
        advanceSimulation(simulation, 8);

        expect(simulation.getVehicle('follower')?.speed).toBeLessThan(2);
        expect(simulation.getVehicle('follower')?.speed).toBeGreaterThan(0);
    });

    it('accelerates after a stationary leader starts moving', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            2,
        );

        simulation.spawn('leader', route, 8, 0, 0);
        simulation.spawn('follower', route, 0, 2, 2);
        advanceSimulation(simulation, 5);
        const stoppedSpeed: number =
            simulation.getVehicle('follower')?.speed ?? 0;

        simulation.setVehicleDesiredSpeed('leader', 2);
        advanceSimulation(simulation, 2);

        expect(stoppedSpeed).toBeLessThan(0.1);
        expect(simulation.getVehicle('follower')?.speed).toBeGreaterThan(
            stoppedSpeed,
        );
    });

    it('does not overlap vehicles during a large closing-speed approach', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            0.02,
        );

        simulation.spawn('leader', route, 3, 0, 0);
        simulation.spawn('follower', route, 0, 2, 2);
        advanceSimulation(simulation, 3);

        expect(
            getNetFollowingGap(simulation, 'follower', 'leader'),
        ).toBeGreaterThanOrEqual(0.199);
        expect(simulation.getVehicle('follower')?.speed).toBeGreaterThanOrEqual(
            0,
        );
    });

    it('rejects a spawn inside an occupied starting position', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
        );

        expect(simulation.spawn('vehicle-1', route, 0)).not.toBeNull();
        expect(simulation.spawn('vehicle-2', route, 0.5)).toBeNull();
        expect(simulation.getVehicles()).toHaveLength(1);
        expect(simulation.getVehicle('vehicle-1')).not.toBeNull();
    });

    it('removes arrived vehicles from the active fleet', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            20,
        );

        simulation.spawn('vehicle-1', route, 0, 20, 20);
        simulation.advance(1.1);

        expect(simulation.getVehicles()).toHaveLength(0);
        expect(simulation.getCompletedVehicleCount()).toBe(1);
        expect(simulation.getVehicle('vehicle-1')?.movementState).toBe(
            'completed',
        );
    });

    it('produces deterministic queue states for equal fixed-step inputs', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const firstSimulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            2,
        );
        const secondSimulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            2,
        );

        for (const simulation of [firstSimulation, secondSimulation]) {
            simulation.spawn('leader', route, 12, 0, 0);
            simulation.spawn('middle', route, 6, 2, 2);
            simulation.spawn('rear', route, 0, 2, 2);
            advanceSimulation(simulation, 5);
        }

        expect(firstSimulation.getVehicles()).toEqual(
            secondSimulation.getVehicles(),
        );
    });

    it('keeps every vehicle speed finite and non-negative in a queue', () => {
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            route,
            4,
        );

        simulation.spawn('leader', route, 14, 0, 0);
        simulation.spawn('middle', route, 7, 4, 4);
        simulation.spawn('rear', route, 0, 4, 4);
        advanceSimulation(simulation, 8);

        for (const vehicle of simulation.getVehicles()) {
            expect(Number.isFinite(vehicle.speed)).toBe(true);
            expect(vehicle.speed).toBeGreaterThanOrEqual(0);
        }
    });

    it('maintains arc-length speed on a curved lane', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('curve', 'west', 'east', 'two-lane', {
                    x: 0,
                    z: 6,
                }),
            ]),
        );
        const simulation: VehicleSimulation = createSimulation(
            graph,
            createLaneRoute('curve:forward:0'),
            2,
        );

        simulation.spawn('vehicle-1');
        simulation.advance(0.1);
        const firstProgress: number | undefined =
            simulation.getVehicle()?.progress;
        simulation.advance(0.1);
        const secondProgress: number | undefined =
            simulation.getVehicle()?.progress;

        expect(firstProgress).toBeCloseTo(0.2);
        expect(secondProgress).toBeCloseTo(0.4);
    });

    it('maintains following distance on a curved lane', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('curve', 'west', 'east', 'two-lane', {
                    x: 0,
                    z: 6,
                }),
            ]),
        );
        const route: VehicleRoute = createLaneRoute('curve:forward:0');
        const simulation: VehicleSimulation = createSimulation(graph, route, 2);

        simulation.spawn('leader', route, 10, 0, 0);
        simulation.spawn('follower', route, 0, 2, 2);
        advanceSimulation(simulation, 6);

        expect(simulation.getVehicle('follower')?.path).toEqual({
            id: 'curve:forward:0',
            kind: 'lane',
        });
        expect(
            simulation.getFollowingGap('follower', 'leader'),
        ).toBeGreaterThanOrEqual(0.199);
    });

    it('calculates position and heading from the lane tangent', () => {
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
        );

        simulation.spawn('vehicle-1');

        expect(simulation.getVehicle()?.headingRadians).toBeCloseTo(0);
        expect(simulation.getVehicle()?.position?.z).toBeCloseTo(0.3125);
    });

    it('transitions from a lane to its actual junction trajectory', () => {
        const graph: LaneGraph = createTurnGraph();
        const connection: LaneConnection = findConnection(
            graph,
            'north-road:backward:0',
            'west-road:backward:0',
        );
        const simulation: VehicleSimulation = createSimulation(
            graph,
            createRoute(
                'north-road:backward:0',
                connection.id,
                'west-road:backward:0',
            ),
        );

        simulation.spawn('vehicle-1');
        simulation.advance(5.1);

        expect(simulation.getVehicle()?.path).toEqual({
            id: connection.id,
            kind: 'connection',
        });
        expect(
            Math.abs(simulation.getVehicle()?.headingRadians ?? 0),
        ).toBeGreaterThan(0.1);
    });

    it('continues from a junction trajectory onto its destination lane', () => {
        const graph: LaneGraph = createTurnGraph();
        const connection: LaneConnection = findConnection(
            graph,
            'north-road:backward:0',
            'west-road:backward:0',
        );
        const simulation: VehicleSimulation = createSimulation(
            graph,
            createRoute(
                'north-road:backward:0',
                connection.id,
                'west-road:backward:0',
            ),
        );

        simulation.spawn('vehicle-1');
        simulation.advance(6);

        expect(simulation.getVehicle()?.path).toEqual({
            id: 'west-road:backward:0',
            kind: 'lane',
        });
        expect(simulation.getVehicle()?.position?.x).toBeLessThan(0);
    });

    it('keeps following distance across a lane-to-junction transition', () => {
        const graph: LaneGraph = createTurnGraph();
        const connection: LaneConnection = findConnection(
            graph,
            'west-road:forward:0',
            'north-road:forward:0',
        );
        const route: VehicleRoute = createRoute(
            'west-road:forward:0',
            connection.id,
            'north-road:forward:0',
        );
        const simulation: VehicleSimulation = createSimulation(graph, route, 2);

        simulation.spawn('leader', route, 12, 0, 0);
        simulation.spawn('follower', route, 0, 2, 2);
        advanceSimulation(simulation, 3);

        expect(
            simulation.getFollowingGap('follower', 'leader'),
        ).toBeGreaterThanOrEqual(0.199);
        expect(simulation.getVehicle('leader')?.path?.kind).toBe('lane');
    });

    it('does not reserve a junction for a vehicle far from its stop line', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const waitingRoute: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const approachingRoute: VehicleRoute = createCrossingRoute(
            graph,
            'south-road:forward:0',
            'north-road:forward:0',
        );
        const simulation: VehicleSimulation = createSimulation(
            graph,
            waitingRoute,
        );

        expect(
            simulation.spawn('far-waiting', waitingRoute, 0, 0, 0),
        ).not.toBeNull();
        simulation.advance(0.02);
        expect(
            simulation.spawn('near-approaching', approachingRoute, 8),
        ).not.toBeNull();

        simulation.advance(8);

        expect(simulation.getVehicle('near-approaching')?.movementState).toBe(
            'completed',
        );
        expect(simulation.getVehicle('far-waiting')?.progress).toBe(0);
    });

    it('does not stop a committed vehicle instantly when its receiving lane becomes blocked', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const route: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 1 / 60,
            speed: 2,
        });

        const approachLane: Lane | undefined = graph.lanes.find(
            (lane) => lane.id === 'west-road:forward:0',
        );

        if (approachLane === undefined) {
            throw new Error('Failed to find the approach lane fixture.');
        }

        const committedProgress: number =
            calculateRoadPathLength(approachLane.centerline) - 0.25;

        expect(simulation.spawn('committed', route, 7, 2, 2)).not.toBeNull();

        for (
            let step: number = 0;
            step < 120 &&
            (simulation.getVehicle('committed')?.progress ??
                Number.POSITIVE_INFINITY) < committedProgress;
            step += 1
        ) {
            simulation.advance(1 / 60);
        }

        const committed: Vehicle | null = simulation.getVehicle('committed');

        expect(committed?.path?.id).toBe('west-road:forward:0');
        expect(committed?.speed).toBeGreaterThan(1.5);
        expect(
            simulation.spawn(
                'blocker',
                { steps: [{ id: 'east-road:forward:0', kind: 'lane' }] },
                0.3,
                0,
                0,
            ),
        ).not.toBeNull();

        simulation.advance(1 / 60);

        expect(simulation.getVehicle('committed')?.speed).toBeGreaterThan(
            (committed?.speed ?? 0) - 0.2,
        );
    });

    it('lets a fast yielding vehicle brake comfortably before the stop line', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const crossingRoute: VehicleRoute = createCrossingRoute(
            graph,
            'south-road:forward:0',
            'north-road:forward:0',
        );
        const [crossingApproach, crossingConnection] = resolveVehicleRoutePaths(
            graph,
            crossingRoute,
        );

        if (
            crossingApproach === undefined ||
            crossingConnection === undefined
        ) {
            throw new Error('Failed to resolve the crossing route fixture.');
        }

        const fixedStepSeconds: number = 1 / 60;
        const fastSpeed: number = 6;
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds,
            speed: fastSpeed,
        });

        expect(
            simulation.spawn(
                'stopped-crossing',
                crossingRoute,
                crossingApproach.metrics.length +
                    crossingConnection.metrics.length / 2,
                0,
                0,
            ),
        ).not.toBeNull();
        expect(
            simulation.spawn(
                'fast',
                createCrossingRoute(
                    graph,
                    'west-road:forward:0',
                    'east-road:forward:0',
                ),
                0,
                fastSpeed,
                fastSpeed,
            ),
        ).not.toBeNull();

        const comfortableSpeedDrop: number =
            (simulation.getVehicle('fast')?.comfortableBrakingDeceleration ??
                0) * fixedStepSeconds;
        let largestSpeedDrop: number = 0;

        for (let step: number = 0; step < 180; step += 1) {
            const speedBefore: number =
                simulation.getVehicle('fast')?.speed ?? 0;
            simulation.advance(fixedStepSeconds);
            largestSpeedDrop = Math.max(
                largestSpeedDrop,
                speedBefore - (simulation.getVehicle('fast')?.speed ?? 0),
            );
        }

        expect(simulation.getVehicle('fast')?.path?.id).toBe(
            'west-road:forward:0',
        );
        expect(simulation.getVehicle('fast')?.speed).toBe(0);
        expect(largestSpeedDrop).toBeLessThanOrEqual(
            comfortableSpeedDrop + 0.000001,
        );
    });

    it('does not enter a junction behind one stopped same-movement vehicle at the lane entry', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const route: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const [approachPath, connectionPath] = resolveVehicleRoutePaths(
            graph,
            route,
        );

        if (approachPath === undefined || connectionPath === undefined) {
            throw new Error('Failed to resolve the crossing route fixture.');
        }

        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 1 / 60,
            speed: 2,
        });

        expect(
            simulation.spawn(
                'stopped-leader',
                route,
                approachPath.metrics.length +
                    connectionPath.metrics.length +
                    0.3,
                0,
                0,
            ),
        ).not.toBeNull();
        expect(simulation.spawn('follower', route, 5, 2, 2)).not.toBeNull();

        advanceSimulation(simulation, 6, 1 / 60);

        expect(simulation.getVehicle('stopped-leader')?.path?.id).toBe(
            'east-road:forward:0',
        );
        expect(simulation.getVehicle('follower')?.path?.id).toBe(
            'west-road:forward:0',
        );
    });

    it('lets a free-flowing same-movement platoon pass a junction without braking', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('long-east-road', 'center', 'far-east'),
            ]),
        );
        const route: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'long-east-road:forward:0',
        );
        const [approachPath, connectionPath] = resolveVehicleRoutePaths(
            graph,
            route,
        );

        if (approachPath === undefined || connectionPath === undefined) {
            throw new Error('Failed to resolve the crossing route fixture.');
        }

        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 1 / 60,
            speed: 2,
        });
        const secondDistance: number =
            approachPath.metrics.length + connectionPath.metrics.length + 0.5;

        expect(
            simulation.spawn('first', route, secondDistance + 2, 2, 2),
        ).not.toBeNull();
        expect(
            simulation.spawn('second', route, secondDistance, 2, 2),
        ).not.toBeNull();
        expect(
            simulation.spawn('third', route, secondDistance - 2, 2, 2),
        ).not.toBeNull();

        let minimumThirdSpeed: number = Number.POSITIVE_INFINITY;

        for (let step: number = 0; step < 240; step += 1) {
            simulation.advance(1 / 60);
            minimumThirdSpeed = Math.min(
                minimumThirdSpeed,
                simulation.getVehicle('third')?.speed ?? 0,
            );
        }

        expect(simulation.getVehicle('first')?.path?.id).toBe(
            'long-east-road:forward:0',
        );
        expect(simulation.getVehicle('third')?.path?.id).toBe(
            'long-east-road:forward:0',
        );
        expect(minimumThirdSpeed).toBeGreaterThan(1.9);
    });

    it('keeps following distance across consecutive junctions', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('north-road', 'center', 'north'),
                createSegment('west-road', 'west', 'center'),
                createSegment('north-west-road', 'west', 'far-north'),
            ]),
        );
        const firstConnection: LaneConnection = findConnection(
            graph,
            'north-road:backward:0',
            'west-road:backward:0',
        );
        const secondConnection: LaneConnection = findConnection(
            graph,
            'west-road:backward:0',
            'north-west-road:forward:0',
        );
        const route: VehicleRoute = createRoute(
            'north-road:backward:0',
            firstConnection.id,
            'west-road:backward:0',
            secondConnection.id,
            'north-west-road:forward:0',
        );
        const simulation: VehicleSimulation = createSimulation(graph, route, 2);

        simulation.spawn('leader', route, 20, 0, 0);
        simulation.spawn('follower', route, 0, 2, 2);
        advanceSimulation(simulation, 5);

        expect(
            simulation.getFollowingGap('follower', 'leader'),
        ).toBeGreaterThanOrEqual(0.199);
    });

    it('traverses two consecutive valid junction connections', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('north-road', 'center', 'north'),
                createSegment('west-road', 'west', 'center'),
                createSegment('north-west-road', 'west', 'far-north'),
            ]),
        );
        const firstConnection: LaneConnection = findConnection(
            graph,
            'north-road:backward:0',
            'west-road:backward:0',
        );
        const secondConnection: LaneConnection = findConnection(
            graph,
            'west-road:backward:0',
            'north-west-road:forward:0',
        );
        const simulation: VehicleSimulation = createSimulation(
            graph,
            createRoute(
                'north-road:backward:0',
                firstConnection.id,
                'west-road:backward:0',
                secondConnection.id,
                'north-west-road:forward:0',
            ),
            20,
        );

        simulation.spawn('vehicle-1');
        simulation.advance(1.6);

        expect(simulation.getVehicle()?.path).toEqual({
            id: 'north-west-road:forward:0',
            kind: 'lane',
        });
    });

    it('traverses a coincident straight connection without stopping the simulation', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
            ]),
        );
        const connection: LaneConnection = findConnection(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const route: VehicleRoute = createRoute(
            'west-road:forward:0',
            connection.id,
            'east-road:forward:0',
        );
        const simulation: VehicleSimulation = createSimulation(graph, route, 2);

        simulation.spawn('vehicle-1');
        simulation.advance(6);

        expect(simulation.getVehicle()?.path).toEqual({
            id: 'east-road:forward:0',
            kind: 'lane',
        });
        expect(simulation.getVehicle()?.speed).toBeGreaterThan(0);
    });

    it('does not yield to a vehicle already on the same continuation movement', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
            ]),
        );
        const connection: LaneConnection = findConnection(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const route: VehicleRoute = createRoute(
            'west-road:forward:0',
            connection.id,
            'east-road:forward:0',
        );
        const simulation = new VehicleSimulation(graph, route, {
            fixedStepSeconds: 0.02,
            speed: 2,
        });

        simulation.spawn('leader', route, 10.1, 2, 2, 'hatchback');
        simulation.spawn('follower', route, 8, 2, 2, 'sedan');
        simulation.advance(0.3);

        const follower: Vehicle | null = simulation.getVehicle('follower');
        expect(follower?.path).toEqual({
            id: 'west-road:forward:0',
            kind: 'lane',
        });
        expect(follower?.speed).toBeGreaterThan(1.9);
        expect(follower?.progress).toBeGreaterThan(8.5);
        expect(
            simulation.getJunctionMetrics().blockedExitAdmissionDenials,
        ).toBe(0);
    });

    it('keeps position and heading continuous across a valid path transition', () => {
        const graph: LaneGraph = createTurnGraph();
        const connection: LaneConnection = findConnection(
            graph,
            'north-road:backward:0',
            'west-road:backward:0',
        );
        const simulation = new VehicleSimulation(
            graph,
            createRoute(
                'north-road:backward:0',
                connection.id,
                'west-road:backward:0',
            ),
            { fixedStepSeconds: 0.02, speed: 2 },
        );

        simulation.spawn('vehicle-1');
        let previousPosition: RoadPoint | null | undefined =
            simulation.getVehicle()?.position;
        let previousHeading: number =
            simulation.getVehicle()?.headingRadians ?? 0;
        let hasSeenConnection: boolean = false;
        let hasSeenTargetLane: boolean = false;

        for (let step: number = 0; step < 360; step += 1) {
            simulation.advance(0.02);
            const vehicle: Vehicle | null = simulation.getVehicle();

            if (vehicle?.position !== null && vehicle?.position !== undefined) {
                const positionDelta: number = Math.hypot(
                    vehicle.position.x -
                        (previousPosition?.x ?? vehicle.position.x),
                    vehicle.position.z -
                        (previousPosition?.z ?? vehicle.position.z),
                );
                const headingDelta: number = Math.abs(
                    Math.atan2(
                        Math.sin(vehicle.headingRadians - previousHeading),
                        Math.cos(vehicle.headingRadians - previousHeading),
                    ),
                );

                expect(positionDelta).toBeLessThanOrEqual(0.041);
                expect(headingDelta).toBeLessThan(0.5);
                previousPosition = vehicle.position;
                previousHeading = vehicle.headingRadians;
            }

            hasSeenConnection ||= vehicle?.path?.id === connection.id;
            hasSeenTargetLane ||= vehicle?.path?.id === 'west-road:backward:0';
        }

        expect(hasSeenConnection).toBe(true);
        expect(hasSeenTargetLane).toBe(true);
    });

    it('keeps a calculated partial route smooth through a junction', () => {
        const graph: LaneGraph = createTurnGraph();
        const result: RoutingResult = findShortestRoute(
            graph,
            { distance: 1, laneId: 'west-road:forward:0' },
            { distance: 5, laneId: 'north-road:forward:0' },
        );

        expect(result.success).toBe(true);

        if (!result.success) {
            return;
        }

        const simulation = new VehicleSimulation(
            graph,
            {
                destination: result.route.destination,
                start: result.route.start,
                steps: result.route.steps,
            },
            { fixedStepSeconds: 0.02, speed: 2 },
        );

        simulation.spawn('vehicle-1');
        let previousPosition: RoadPoint | null | undefined =
            simulation.getVehicle()?.position;
        let previousHeading: number =
            simulation.getVehicle()?.headingRadians ?? 0;

        for (let step: number = 0; step < 360; step += 1) {
            simulation.advance(0.02);
            const vehicle: Vehicle | null = simulation.getVehicle();

            if (vehicle?.position === null || vehicle?.position === undefined) {
                continue;
            }

            expect(
                Math.hypot(
                    vehicle.position.x -
                        (previousPosition?.x ?? vehicle.position.x),
                    vehicle.position.z -
                        (previousPosition?.z ?? vehicle.position.z),
                ),
            ).toBeLessThanOrEqual(0.041);
            expect(
                Math.abs(
                    Math.atan2(
                        Math.sin(vehicle.headingRadians - previousHeading),
                        Math.cos(vehicle.headingRadians - previousHeading),
                    ),
                ),
            ).toBeLessThan(0.1);

            previousPosition = vehicle.position;
            previousHeading = vehicle.headingRadians;
        }
    });

    it('turns continuously from a straight lane onto a curved lane', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('north-curve', 'center', 'north', 'two-lane', {
                    x: 2,
                    z: 2,
                }),
            ]),
        );
        const connection: LaneConnection = findConnection(
            graph,
            'west-road:forward:0',
            'north-curve:forward:0',
        );
        const simulation = new VehicleSimulation(
            graph,
            createRoute(
                'west-road:forward:0',
                connection.id,
                'north-curve:forward:0',
            ),
            { fixedStepSeconds: 0.02, speed: 2 },
        );

        simulation.spawn('vehicle-1');
        let previousHeading: number =
            simulation.getVehicle()?.headingRadians ?? 0;
        let hasSeenCurvedLane: boolean = false;

        for (let step: number = 0; step < 600; step += 1) {
            simulation.advance(0.02);
            const vehicle: Vehicle | null = simulation.getVehicle();
            const heading: number = vehicle?.headingRadians ?? previousHeading;
            const headingDelta: number = Math.abs(
                Math.atan2(
                    Math.sin(heading - previousHeading),
                    Math.cos(heading - previousHeading),
                ),
            );

            expect(headingDelta).toBeLessThan(0.1);
            previousHeading = heading;
            hasSeenCurvedLane ||= vehicle?.path?.id === 'north-curve:forward:0';
        }

        expect(hasSeenCurvedLane).toBe(true);
    });

    it('keeps one-way routes on their directed lanes', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('one-way', 'west', 'east', 'one-way-two-lane'),
            ]),
        );
        const simulation: VehicleSimulation = createSimulation(
            graph,
            createLaneRoute('one-way:forward:0'),
        );

        simulation.spawn('vehicle-1');
        simulation.advance(0.1);

        expect(simulation.getVehicle()?.position?.x).toBeGreaterThan(-10);
        expect(
            graph.lanes.some((lane) => lane.id === 'one-way:backward:0'),
        ).toBe(false);
    });

    it('uses the right side of two-way roads and rejects wrong-way route steps', () => {
        const graph: LaneGraph = createStraightGraph();
        const forwardLane: Lane | undefined = graph.lanes.find(
            (lane) => lane.id === 'road:forward:0',
        );
        const backwardLane: Lane | undefined = graph.lanes.find(
            (lane) => lane.id === 'road:backward:0',
        );
        const invalidSimulation: VehicleSimulation = createSimulation(
            graph,
            createLaneRoute('road:missing:0'),
        );

        expect(forwardLane?.centerline[0].z).toBeGreaterThan(0);
        expect(backwardLane?.centerline[0].z).toBeLessThan(0);
        expect(invalidSimulation.spawn('vehicle-1')).toBeNull();
        expect(invalidSimulation.getVehicle()?.movementState).toBe(
            'unavailable',
        );
    });

    it('completes safely at a dead end without changing direction', () => {
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
            20,
        );

        simulation.spawn('vehicle-1');
        simulation.advance(2);

        expect(simulation.getVehicle()?.movementState).toBe('completed');
        expect(simulation.getVehicle()?.position?.x).toBeCloseTo(10);
        expect(simulation.getVehicle()?.headingRadians).toBeCloseTo(0);
    });

    it('spawns and stops precisely at selected positions inside a lane', () => {
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            {
                destination: { distance: 8, laneId: 'road:forward:0' },
                start: { distance: 2, laneId: 'road:forward:0' },
                steps: [{ id: 'road:forward:0', kind: 'lane' }],
            },
            20,
        );

        expect(simulation.spawn('vehicle-1')?.position).toEqual({
            x: -8,
            z: 0.3125,
        });

        simulation.advance(1);

        expect(simulation.getVehicle()?.movementState).toBe('completed');
        expect(simulation.getVehicle()?.position).toEqual({
            x: -2,
            z: 0.3125,
        });
    });

    it('does not create a route through a connection with trajectory issues', () => {
        const graph: LaneGraph = createTurnGraph();
        const connection: LaneConnection = findConnection(
            graph,
            'west-road:forward:0',
            'north-road:forward:0',
        );
        const invalidGraph: LaneGraph = {
            ...graph,
            trajectories: graph.trajectories.filter(
                (trajectory) => trajectory.connectionId !== connection.id,
            ),
            trajectoryIssues: [
                ...graph.trajectoryIssues,
                { connectionId: connection.id, reason: 'invalid-lane-tangent' },
            ],
        };

        expect(createDemoVehicleRoute(invalidGraph)?.steps).not.toContainEqual({
            id: connection.id,
            kind: 'connection',
        });
        expect(
            createSimulation(
                invalidGraph,
                createRoute(
                    'west-road:forward:0',
                    connection.id,
                    'north-road:forward:0',
                ),
            ).spawn('vehicle-1'),
        ).toBeNull();
    });

    it('pauses, resumes, and resets deterministically', () => {
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
        );

        simulation.spawn('vehicle-1');
        simulation.pause();
        simulation.advance(1);
        expect(simulation.getVehicle()?.position?.x).toBe(-10);

        simulation.resume();
        simulation.advance(0.1);
        expect(simulation.getVehicle()?.position?.x).toBeGreaterThan(-10);

        simulation.reset();
        expect(simulation.getVehicle()).toBeNull();
    });

    it('interpolates vehicle transforms without changing fixed-step state', () => {
        const simulation: VehicleSimulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
            2,
            0.1,
        );

        simulation.spawn('vehicle-1');
        simulation.advance(0.1);
        simulation.advance(0.05);

        const previous: Vehicle = simulation.getInterpolatedVehiclesAt(0)[0];
        const midpoint: Vehicle = simulation.getInterpolatedVehiclesAt(0.5)[0];
        const current: Vehicle = simulation.getInterpolatedVehiclesAt(1)[0];

        expect(simulation.getInterpolationProgress()).toBeCloseTo(0.5);
        expect(previous.position?.x).toBeLessThan(midpoint.position?.x ?? 0);
        expect(midpoint.position?.x).toBeLessThan(current.position?.x ?? 0);
        expect(previous.headingRadians).toBe(current.headingRadians);
        expect(simulation.getVehicle('vehicle-1')?.position?.x).toBe(
            current.position?.x,
        );
    });

    it('reports an active route as invalid after a road network change', () => {
        const graph: LaneGraph = createStraightGraph();
        const simulation: VehicleSimulation = createSimulation(
            graph,
            createLaneRoute('road:forward:0'),
        );

        simulation.spawn('vehicle-1');

        expect(simulation.isRouteValid(buildLaneGraph(createNetwork([])))).toBe(
            false,
        );

        simulation.reset();
        expect(simulation.getVehicle()).toBeNull();
    });
});

function createSimulation(
    graph: LaneGraph,
    route: VehicleRoute,
    speed: number = 2,
    fixedStepSeconds: number = 0.1,
): VehicleSimulation {
    return new VehicleSimulation(graph, route, {
        fixedStepSeconds,
        speed,
    });
}

function advanceSimulation(
    simulation: VehicleSimulation,
    seconds: number,
    stepSeconds: number = 0.1,
): void {
    const stepCount: number = Math.ceil(seconds / stepSeconds);

    for (let step: number = 0; step < stepCount; step += 1) {
        simulation.advance(stepSeconds);
    }
}

function getNetFollowingGap(
    simulation: VehicleSimulation,
    followerId: string,
    leaderId: string,
): number {
    const gap: number | null = simulation.getFollowingGap(followerId, leaderId);

    if (gap === null) {
        throw new Error(`Expected ${leaderId} to lead ${followerId}`);
    }

    return gap;
}

function createStraightGraph(): LaneGraph {
    return buildLaneGraph(
        createNetwork([createSegment('road', 'west', 'east')]),
    );
}

function createTurnGraph(): LaneGraph {
    return buildLaneGraph(
        createNetwork([
            createSegment('west-road', 'west', 'center'),
            createSegment('north-road', 'center', 'north'),
        ]),
    );
}

function createXIntersectionGraph(): LaneGraph {
    return buildLaneGraph(createXIntersectionNetwork());
}

function createXIntersectionNetwork(): RoadNetwork {
    return createNetwork([
        createSegment('west-road', 'west', 'center'),
        createSegment('east-road', 'center', 'east'),
        createSegment('south-road', 'south', 'center'),
        createSegment('north-road', 'center', 'north'),
    ]);
}

function createCrossingRoute(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): VehicleRoute {
    const connection: LaneConnection = findConnection(
        graph,
        sourceLaneId,
        targetLaneId,
    );

    return createRoute(sourceLaneId, connection.id, targetLaneId);
}

function createRouteFromConnection(
    graph: LaneGraph,
    connectionId: string,
): VehicleRoute {
    const connection: LaneConnection | undefined = graph.connections.find(
        (candidate) => candidate.id === connectionId,
    );

    if (connection === undefined) {
        throw new Error(`Expected connection ${connectionId}.`);
    }

    return createRoute(
        connection.sourceLaneId,
        connection.id,
        connection.targetLaneId,
    );
}

function getVehiclePathPoints(
    graph: LaneGraph,
    vehicle: Vehicle,
): readonly RoadPoint[] | undefined {
    if (vehicle.path === null) {
        return undefined;
    }

    return vehicle.path.kind === 'lane'
        ? graph.lanes.find((lane) => lane.id === vehicle.path?.id)?.centerline
        : graph.trajectories.find(
              (trajectory) => trajectory.connectionId === vehicle.path?.id,
          )?.points;
}

/**
 * Creates a green permissive-left program and its conflicting oncoming straight
 * movement for deterministic signal admission tests.
 */
function createPermissiveLeftSignalFixture(graph: LaneGraph): {
    readonly controller: JunctionTrafficSignalController;
    readonly leftConnection: LaneConnection;
    readonly oncomingStraightConnection: LaneConnection;
} {
    const generated = generateAutomaticSignalProgram(graph, 'center');
    if (!generated.success) {
        throw new Error('Expected a safe automatic signal program.');
    }

    const leftConnection: LaneConnection | undefined = graph.connections.find(
        (connection) =>
            connection.nodeId === 'center' && connection.movement === 'left',
    );
    const leftTargetLane = graph.lanes.find(
        (lane) => lane.id === leftConnection?.targetLaneId,
    );
    const oncomingStraightConnection: LaneConnection | undefined =
        graph.connections.find((connection) => {
            const sourceLane = graph.lanes.find(
                (lane) => lane.id === connection.sourceLaneId,
            );
            return (
                connection.nodeId === 'center' &&
                connection.movement === 'straight' &&
                sourceLane?.startNodeId === leftTargetLane?.endNodeId &&
                buildIntersectionConflicts(graph).conflicts.some(
                    (conflict) =>
                        (conflict.firstConnectionId === connection.id &&
                            conflict.secondConnectionId ===
                                leftConnection?.id) ||
                        (conflict.secondConnectionId === connection.id &&
                            conflict.firstConnectionId === leftConnection?.id),
                )
            );
        });

    if (
        leftConnection === undefined ||
        oncomingStraightConnection === undefined
    ) {
        throw new Error(
            'Expected a conflicting left and oncoming straight pair.',
        );
    }

    const movementConnectionIds: readonly string[] = [
        leftConnection.id,
        oncomingStraightConnection.id,
    ];
    const controller: JunctionTrafficSignalController = {
        ...generated.controller,
        phases: [
            {
                id: 'permissive-left-phase',
                movementConnectionIds,
                greenSeconds: 30,
            },
        ],
        movementPermissions: graph.connections
            .filter((connection) => connection.nodeId === 'center')
            .map((connection) => ({
                connectionId: connection.id,
                kind:
                    connection.id === leftConnection.id
                        ? ('permissive' as const)
                        : connection.id === oncomingStraightConnection.id
                          ? ('protected' as const)
                          : ('prohibited' as const),
            })),
    };

    return {
        controller,
        leftConnection,
        oncomingStraightConnection,
    };
}

function createRightOnRedSignalFixture(graph: LaneGraph): {
    readonly controller: JunctionTrafficSignalController;
    readonly protectedStraightConnection: LaneConnection;
    readonly rightConnection: LaneConnection;
} {
    const generated = generateAutomaticSignalProgram(graph, 'center');
    if (!generated.success) {
        throw new Error('Expected a safe automatic signal program.');
    }

    const connectionsById: ReadonlyMap<string, LaneConnection> = new Map(
        graph.connections.map((connection) => [connection.id, connection]),
    );
    const conflicts = buildIntersectionConflicts(graph).conflicts;
    for (const rightConnection of graph.connections) {
        if (
            rightConnection.nodeId !== 'center' ||
            rightConnection.movement !== 'right'
        ) {
            continue;
        }

        const conflict = conflicts.find((candidate) => {
            const otherConnectionId =
                candidate.firstConnectionId === rightConnection.id
                    ? candidate.secondConnectionId
                    : candidate.secondConnectionId === rightConnection.id
                      ? candidate.firstConnectionId
                      : null;
            return (
                otherConnectionId !== null &&
                connectionsById.get(otherConnectionId)?.movement === 'straight'
            );
        });
        const protectedStraightConnection =
            conflict === undefined
                ? undefined
                : connectionsById.get(
                      conflict.firstConnectionId === rightConnection.id
                          ? conflict.secondConnectionId
                          : conflict.firstConnectionId,
                  );
        const protectedPhaseIndex =
            protectedStraightConnection === undefined
                ? -1
                : generated.controller.phases.findIndex((phase) =>
                      phase.movementConnectionIds.includes(
                          protectedStraightConnection.id,
                      ),
                  );
        if (
            protectedStraightConnection === undefined ||
            protectedPhaseIndex < 0
        ) {
            continue;
        }

        const phases = [...generated.controller.phases];
        const [protectedPhase] = phases.splice(protectedPhaseIndex, 1);
        if (protectedPhase === undefined) {
            continue;
        }

        return {
            controller: {
                ...generated.controller,
                phases: [protectedPhase, ...phases].map((phase) => ({
                    ...phase,
                    greenSeconds: 30,
                })),
                yellowSeconds: 1,
                allRedSeconds: 1,
            },
            protectedStraightConnection,
            rightConnection,
        };
    }

    throw new Error(
        'Expected a right turn that conflicts with a protected straight movement.',
    );
}

function getYieldingVehicleId(
    priorities: ReturnType<typeof buildIntersectionPriorities>,
    westToEast: VehicleRoute,
    southToNorth: VehicleRoute,
): string {
    const westConnectionId: string = westToEast.steps[1].id;
    const southConnectionId: string = southToNorth.steps[1].id;
    const decision: IntersectionPriorityDecisionEntry | undefined =
        priorities.decisions.find(
            (entry) =>
                (entry.firstConnectionId === westConnectionId &&
                    entry.secondConnectionId === southConnectionId) ||
                (entry.firstConnectionId === southConnectionId &&
                    entry.secondConnectionId === westConnectionId),
        );

    if (decision === undefined || decision.decision === 'unresolved') {
        throw new Error('Expected a resolved crossing priority decision.');
    }

    const yieldingConnectionId: string =
        decision.decision === 'first-yields'
            ? decision.firstConnectionId
            : decision.secondConnectionId;

    return yieldingConnectionId === westConnectionId
        ? 'west-east'
        : 'south-north';
}

function createNetwork(segments: readonly RoadSegment[]): RoadNetwork {
    return { nodes: NODES, segments };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile = 'two-lane',
    controlPoint?: RoadPoint,
): RoadSegment {
    return {
        id,
        startNodeId,
        endNodeId,
        profile,
        ...(controlPoint === undefined ? {} : { controlPoint }),
    };
}

function createStopSign(segmentId: string): TrafficSign {
    return {
        headingRadians: 0,
        id: `traffic-sign:center:${segmentId}`,
        nodeId: 'center',
        position: { x: -1.475, z: 0.3125 },
        segmentId,
        type: 'stop',
    };
}

function createStopSignAtLane(
    graph: LaneGraph,
    laneId: string,
    segmentId: string,
): TrafficSign {
    const lane: Lane | undefined = graph.lanes.find(
        (candidate) => candidate.id === laneId,
    );

    if (lane === undefined) {
        throw new Error(`Expected lane ${laneId}.`);
    }

    const endpoint: RoadPoint = lane.centerline.at(-1)!;
    const previousPoint: RoadPoint = lane.centerline.at(-2)!;
    const tangentX: number = endpoint.x - previousPoint.x;
    const tangentZ: number = endpoint.z - previousPoint.z;
    const tangentLength: number = Math.hypot(tangentX, tangentZ);
    const unitTangentX: number = tangentX / tangentLength;
    const unitTangentZ: number = tangentZ / tangentLength;
    const lateralOffset: number = lane.width / 2 + 0.18;

    return {
        headingRadians: Math.atan2(unitTangentZ, unitTangentX),
        id: `traffic-sign:center:${segmentId}`,
        nodeId: 'center',
        position: {
            x: endpoint.x - unitTangentX * 0.35 - unitTangentZ * lateralOffset,
            z: endpoint.z - unitTangentZ * 0.35 + unitTangentX * lateralOffset,
        },
        segmentId,
        type: 'stop',
    };
}

function createLaneRoute(laneId: string): VehicleRoute {
    return { steps: [{ id: laneId, kind: 'lane' }] };
}

function createPartialLaneRoute(
    laneId: string,
    destinationDistance: number,
): VehicleRoute {
    return {
        destination: { distance: destinationDistance, laneId },
        start: { distance: 0, laneId },
        steps: [{ id: laneId, kind: 'lane' }],
    };
}

function createRoute(
    sourceLaneId: string,
    connectionId: string,
    targetLaneId: string,
    nextConnectionId?: string,
    nextTargetLaneId?: string,
): VehicleRoute {
    return {
        steps: [
            { id: sourceLaneId, kind: 'lane' },
            { id: connectionId, kind: 'connection' },
            { id: targetLaneId, kind: 'lane' },
            ...(nextConnectionId === undefined || nextTargetLaneId === undefined
                ? []
                : [
                      { id: nextConnectionId, kind: 'connection' as const },
                      { id: nextTargetLaneId, kind: 'lane' as const },
                  ]),
        ],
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
        throw new Error(
            `Expected connection from ${sourceLaneId} to ${targetLaneId}`,
        );
    }

    return connection;
}
