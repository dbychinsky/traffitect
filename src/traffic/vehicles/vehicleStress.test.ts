import { describe, expect, it } from 'vitest';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
    type RoadSegment,
    type InsertRoadSegmentResult,
} from '#/roads/network';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    buildLaneGraph,
    type LaneConnection,
    type LaneGraph,
    type Lane,
} from '#/traffic/lanes/laneGraph';
import { buildIntersectionConflicts } from '#/traffic/intersections';
import type { VehicleRoute, Vehicle } from '#/traffic/vehicles/vehicleModel';
import {
    resolveVehicleRoutePaths,
    type VehicleRoutePath,
} from '#/traffic/vehicles/routePaths';
import {
    spawnVehicleRoutes,
    type VehicleRouteSpawnRequest,
    type VehicleBatchSpawnResult,
} from '#/traffic/vehicles/vehicleSpawning';
import {
    isVehicleFootprintOverlapping,
    createVehicleFootprint,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import {
    auditVehicleCollisionStep,
    createVehicleCollisionAudit,
    type VehicleCollisionAuditReport,
} from '#/traffic/vehicles/vehicleCollisionAudit';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import {
    AutomaticTrafficGenerator,
    type AutomaticTrafficGenerationResult,
} from '#/traffic/vehicles/automaticTrafficGenerator';
import type { IntersectionConflict } from '#/traffic/intersections/intersectionConflicts';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'south', point: { x: 0, z: -10 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'far-north', point: { x: -10, z: 10 } },
    { id: 'acute-east', point: { x: 10, z: -3 } },
] as const;

describe('vehicle intersection stress scenarios', () => {
    it('keeps six-arm high-intensity automatic traffic physically separated', () => {
        const graph: LaneGraph = createSixArmGraph();
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            speed: 2,
        });
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 0.02,
            maximumActiveVehicleCount: 10,
            seed: 0x4d595df4,
            spawnIntervalSeconds: 1,
        });
        const externalNodeIds: ReadonlySet<string> = getExternalNodeIds(graph);
        let fixedStepAudit: VehicleCollisionAuditReport =
            createVehicleCollisionAudit();
        let interpolationAudit: VehicleCollisionAuditReport =
            createVehicleCollisionAudit();
        let pathTransitionCount: number = 0;
        let connectionSnapshotCount: number = 0;
        let spawnedCount: number = 0;
        const previousPaths: Map<string, string | null> = new Map();

        for (let step: number = 0; step < 3000; step += 1) {
            const result: AutomaticTrafficGenerationResult = generator.advance(
                0.02,
                simulation,
            );

            if (result.vehicle !== null) {
                spawnedCount += 1;
                const lane: Lane | undefined = graph.lanes.find(
                    (candidate) => candidate.id === result.vehicle?.path?.id,
                );

                expect(result.vehicle.path?.kind).toBe('lane');
                expect(lane).toBeDefined();
                expect(externalNodeIds.has(lane?.startNodeId ?? '')).toBe(true);
            }

            simulation.advance(0.02);
            const vehicles: readonly Vehicle[] = simulation.getVehicles();
            fixedStepAudit = auditVehicleCollisionStep(
                fixedStepAudit,
                vehicles,
                step,
            );

            for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
                interpolationAudit = auditVehicleCollisionStep(
                    interpolationAudit,
                    simulation.getInterpolatedVehiclesAt(progress),
                    step,
                );
            }

            for (const vehicle of vehicles) {
                if (vehicle.path?.kind === 'connection') {
                    connectionSnapshotCount += 1;
                }

                const pathKey: string | null = vehicle.path
                    ? `${vehicle.path.kind}:${vehicle.path.id}`
                    : null;
                const previousPath: string | null | undefined =
                    previousPaths.get(vehicle.id);

                if (previousPath !== undefined && previousPath !== pathKey) {
                    pathTransitionCount += 1;
                }

                previousPaths.set(vehicle.id, pathKey);
            }

            expect(vehicles.length).toBeLessThanOrEqual(10);
        }

        expect(spawnedCount).toBeGreaterThan(0);
        expect(simulation.getCompletedVehicleCount()).toBeGreaterThanOrEqual(
            10,
        );
        expect(pathTransitionCount).toBeGreaterThan(0);
        expect(connectionSnapshotCount).toBeGreaterThan(0);
        expect(
            simulation.getJunctionMetrics().totalJunctionAdmissions,
        ).toBeGreaterThan(0);
        expect(
            simulation.getJunctionMetrics().successfulJunctionExits,
        ).toBeGreaterThan(0);
        expect(
            simulation.getJunctionMetrics().blockedExitAdmissionDenials,
        ).toBeGreaterThan(0);
        expect(fixedStepAudit.physicalOverlapCount).toBe(0);
        expect(interpolationAudit.physicalOverlapCount).toBe(0);
        expect(fixedStepAudit.stepsInspected).toBe(3000);
        expect(interpolationAudit.stepsInspected).toBe(15000);
        expect(fixedStepAudit.pairChecks).toBeGreaterThan(0);
        expect(interpolationAudit.pairChecks).toBeGreaterThan(0);
    }, 30_000);

    it('maintains six-arm liveness while receiving capacity exists', () => {
        const graph: LaneGraph = createSixArmGraph();
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            speed: 2,
        });
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 0.02,
            maximumActiveVehicleCount: 10,
            seed: 0x4d595df4,
            spawnIntervalSeconds: 1,
        });

        const metrics: SixArmLivenessMetrics = measureSixArmLiveness(
            simulation,
            generator,
            graph,
            180,
            0.02,
        );

        expect(metrics.spawnedVehicleCount).toBeGreaterThan(80);
        expect(metrics.completedVehicleCount).toBeGreaterThanOrEqual(
            metrics.spawnedVehicleCount - 10,
        );
        expect(
            metrics.rolling10SecondCompletions
                .slice(1)
                .every((count) => count > 0),
        ).toBe(true);
        expect(metrics.maximumZeroProgressWindowSeconds).toBeLessThan(20);
        expect(metrics.stoppedVehicleCountAtEnd).toBeLessThan(10);
        expect(metrics.fixedStepAudit.physicalOverlapCount).toBe(0);
        expect(metrics.interpolationAudit.physicalOverlapCount).toBe(0);
    }, 30_000);

    it('keeps the editor-built three-road crossing live', () => {
        const network: RoadNetwork = createCanvasThreeRoadNetwork();
        const graph: LaneGraph = buildLaneGraph(network);

        expect(network.nodes).toHaveLength(7);
        expect(network.segments).toHaveLength(6);
        expect(graph.connections).toHaveLength(30);
        expect(graph.trajectoryIssues).toEqual([]);
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 1 / 60,
            speed: 2,
        });
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 1 / 60,
            maximumActiveVehicleCount: 10,
            seed: 0x4d595df4,
            spawnIntervalSeconds: 1,
        });
        let spawnedVehicleCount: number = 0;

        for (let step: number = 0; step < 2400; step += 1) {
            const result: AutomaticTrafficGenerationResult = generator.advance(
                1 / 60,
                simulation,
            );

            if (result.vehicle !== null) {
                spawnedVehicleCount += 1;
            }

            simulation.advance(1 / 60);
        }

        expect(spawnedVehicleCount).toBeGreaterThan(8);
        expect(simulation.getCompletedVehicleCount()).toBeGreaterThan(0);
        expect(
            simulation.getJunctionMetrics().successfulJunctionExits,
        ).toBeGreaterThan(0);
    }, 30_000);

    it('keeps a two-ramp network from entering a full receiving-lane deadlock', () => {
        const graph: LaneGraph = buildLaneGraph(createTwoRampNetwork());
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            speed: 2,
        });
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 0.02,
            maximumActiveVehicleCount: 10,
            seed: 0x4d595df4,
            spawnIntervalSeconds: 1,
        });

        for (let step: number = 0; step < 9000; step += 1) {
            generator.advance(0.02, simulation);
            simulation.advance(0.02);
        }

        expect(simulation.getCompletedVehicleCount()).toBeGreaterThan(50);
        expect(
            simulation.getJunctionMetrics().successfulJunctionExits,
        ).toBeGreaterThan(100);
        expect(
            simulation.getVehicles().some((vehicle) => vehicle.speed > 0.1),
        ).toBe(true);
    }, 30_000);

    it('keeps twenty vehicles moving through a one-way ramp network', () => {
        const graph: LaneGraph = buildLaneGraph(
            createTwoRampNetwork('one-way-one-lane'),
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            speed: 2,
        });
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 0.02,
            maximumActiveVehicleCount: 20,
            seed: 0x4d595df4,
            spawnIntervalSeconds: 1,
        });

        for (let step: number = 0; step < 9000; step += 1) {
            generator.advance(0.02, simulation);
            simulation.advance(0.02);
        }

        expect(simulation.getCompletedVehicleCount()).toBeGreaterThan(50);
        expect(
            simulation.getJunctionMetrics().successfulJunctionExits,
        ).toBeGreaterThan(100);
        expect(
            simulation.getVehicles().some((vehicle) => vehicle.speed > 0.1),
        ).toBe(true);
    }, 30_000);

    it('keeps a junction approach behind a blocked receiving lane', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const approachRoute: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const receivingLaneRoute: VehicleRoute = createLaneRoute(
            'east-road:forward:0',
        );
        const simulation: VehicleSimulation = createSimulation(graph);

        expect(
            simulation.spawn(
                'receiving-blocker',
                receivingLaneRoute,
                0.8,
                0,
                0,
            ),
        ).not.toBeNull();
        expect(simulation.spawn('approaching', approachRoute)).not.toBeNull();

        simulation.advance(4);

        const waitingVehicle: Vehicle | null =
            simulation.getVehicle('approaching');
        expect(waitingVehicle?.path?.kind).toBe('lane');
        expect(waitingVehicle?.progress).toBeLessThan(9);
        expect(
            simulation.getJunctionMetrics().blockedExitAdmissionDenials,
        ).toBeGreaterThan(0);

        simulation.setVehicleDesiredSpeed('receiving-blocker', 2);
        simulation.advance(20);

        expect(simulation.getCompletedVehicleCount()).toBe(2);
    });

    it('revokes a pending junction grant when its receiving lane becomes blocked', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const approachRoute: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const receivingLaneRoute: VehicleRoute = createLaneRoute(
            'east-road:forward:0',
        );
        const simulation: VehicleSimulation = createSimulation(graph);

        expect(
            simulation.spawn('approaching', approachRoute, 7),
        ).not.toBeNull();
        simulation.advance(0.02);
        expect(
            simulation.spawn(
                'receiving-blocker',
                receivingLaneRoute,
                0.8,
                0,
                0,
            ),
        ).not.toBeNull();

        simulation.advance(2);

        const approachingVehicle: Vehicle | null =
            simulation.getVehicle('approaching');
        expect(approachingVehicle?.path?.kind).toBe('lane');
        expect(approachingVehicle?.progress).toBeLessThanOrEqual(8.7);
        expect(
            simulation.getJunctionMetrics().blockedExitAdmissionDenials,
        ).toBeGreaterThan(0);
    });

    it('does not deadlock four simultaneous X-intersection movements', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('south-road', 'south', 'center'),
                createSegment('north-road', 'center', 'north'),
            ]),
        );
        const routes: readonly VehicleRoute[] = [
            createCrossingRoute(
                graph,
                'west-road:forward:0',
                'east-road:forward:0',
            ),
            createCrossingRoute(
                graph,
                'east-road:backward:0',
                'west-road:backward:0',
            ),
            createCrossingRoute(
                graph,
                'south-road:forward:0',
                'north-road:forward:0',
            ),
            createCrossingRoute(
                graph,
                'north-road:backward:0',
                'south-road:backward:0',
            ),
        ];
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            speed: 2,
        });

        routes.forEach((route, index) => {
            expect(simulation.spawn(`vehicle-${index}`, route)).not.toBeNull();
        });

        for (let step: number = 0; step < 1500; step += 1) {
            simulation.advance(0.02);
        }

        expect(simulation.getCompletedVehicleCount()).toBe(4);
        for (let index: number = 0; index < routes.length; index += 1) {
            expect(
                simulation.getVehicle(`vehicle-${index}`)?.movementState,
            ).toBe('completed');
        }
        expect(
            simulation.getJunctionMetrics().totalJunctionAdmissions,
        ).toBeGreaterThanOrEqual(4);
        expect(
            simulation.getJunctionMetrics().successfulJunctionExits,
        ).toBeGreaterThanOrEqual(4);
    });

    it('keeps two conflicting X-intersection routes safe and progressing', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const routes: ReadonlyMap<string, VehicleRoute> = new Map([
            [
                'west-east',
                createCrossingRoute(
                    graph,
                    'west-road:forward:0',
                    'east-road:forward:0',
                ),
            ],
            [
                'south-north',
                createCrossingRoute(
                    graph,
                    'south-road:forward:0',
                    'north-road:forward:0',
                ),
            ],
        ]);
        const simulation: VehicleSimulation = createSimulation(graph);
        spawnRoutes(simulation, routes);
        const conflict: readonly [string, string] =
            findCrossingConflictPair(graph);
        const metrics: StressMetrics = measureSimulation(
            simulation,
            graph,
            routes,
            20,
            0.02,
            conflict,
        );

        expect(metrics.completedVehicleCount).toBe(2);
        expect(metrics.maximumConflictingOccupancy).toBeLessThanOrEqual(1);
        expect(metrics.maximumReservationWaitDurationSeconds).toBeGreaterThan(
            0,
        );
        expect(metrics.minimumObservedGap).toBeGreaterThanOrEqual(0.199);
        expect(metrics.maximumSpeed).toBeGreaterThanOrEqual(0);
    });

    it('lets non-conflicting X-intersection movements progress simultaneously', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const [firstConnection, secondConnection] =
            findNonConflictingConnectionPair(graph);
        const firstRoute: VehicleRoute =
            createRouteFromConnection(firstConnection);
        const secondRoute: VehicleRoute =
            createRouteFromConnection(secondConnection);
        const simulation: VehicleSimulation = createSimulation(graph);

        expect(simulation.spawn('first', firstRoute)).not.toBeNull();
        expect(simulation.spawn('second', secondRoute)).not.toBeNull();
        simulation.advance(0.5);

        expect(simulation.getVehicle('first')?.speed).toBeGreaterThan(0);
        expect(simulation.getVehicle('second')?.speed).toBeGreaterThan(0);
        simulation.advance(20);
        expect(simulation.getCompletedVehicleCount()).toBe(2);
    });

    it('classifies T straight, left and right movements and runs valid routes', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('south-road', 'center', 'south'),
            ]),
        );
        const straightRoute: VehicleRoute = createCrossingRoute(
            graph,
            'west-road:forward:0',
            'east-road:forward:0',
        );
        const rightRoute: VehicleRoute = createCrossingRoute(
            graph,
            'east-road:backward:0',
            'south-road:forward:0',
        );
        const leftRoute: VehicleRoute = createCrossingRoute(
            graph,
            'south-road:backward:0',
            'east-road:forward:0',
        );
        const routes: ReadonlyMap<string, VehicleRoute> = new Map([
            ['straight', straightRoute],
            ['right', rightRoute],
            ['left', leftRoute],
        ]);
        for (const route of routes.values()) {
            expect(resolveVehicleRoutePaths(graph, route)).toHaveLength(
                route.steps.length,
            );
        }
        expect(
            findConnection(graph, 'west-road:forward:0', 'east-road:forward:0')
                .movement,
        ).toBe('straight');
        expect(
            findConnection(
                graph,
                'east-road:backward:0',
                'south-road:forward:0',
            ).movement,
        ).toBe('right');
        expect(
            findConnection(
                graph,
                'south-road:backward:0',
                'east-road:forward:0',
            ).movement,
        ).toBe('left');
        expect(resolveVehicleRoutePaths(graph, rightRoute)).toHaveLength(
            rightRoute.steps.length,
        );
        const simulation: VehicleSimulation = createSimulation(graph);
        expect(simulation.spawn('straight', straightRoute, 0)).not.toBeNull();
        expect(simulation.spawn('right', rightRoute, 0)).not.toBeNull();
        expect(simulation.spawn('left', leftRoute, 0)).not.toBeNull();
        const metrics: StressMetrics = measureSimulation(
            simulation,
            graph,
            routes,
            24,
            0.02,
        );

        expect(metrics.completedVehicleCount).toBe(3);
        expect(metrics.maximumWaitDurationSeconds).toBeGreaterThan(0);
        expect(metrics.maximumSpeed).toBeGreaterThan(0);
    });

    it('passes through two consecutive intersections without a permanent queue', () => {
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
        const route: VehicleRoute = {
            steps: [
                { id: 'north-road:backward:0', kind: 'lane' },
                { id: firstConnection.id, kind: 'connection' },
                { id: 'west-road:backward:0', kind: 'lane' },
                { id: secondConnection.id, kind: 'connection' },
                { id: 'north-west-road:forward:0', kind: 'lane' },
            ],
        };
        const routes: ReadonlyMap<string, VehicleRoute> = new Map([
            ['vehicle-1', route],
            ['vehicle-2', route],
        ]);
        const simulation: VehicleSimulation = createSimulation(graph);
        expect(simulation.spawn('vehicle-1', route, 0)).not.toBeNull();
        expect(simulation.spawn('vehicle-2', route, 3)).not.toBeNull();

        const metrics: StressMetrics = measureSimulation(
            simulation,
            graph,
            routes,
            30,
            0.02,
        );

        expect(metrics.completedVehicleCount).toBe(2);
        expect(metrics.maximumSpeed).toBeGreaterThan(0);
    });

    it('holds a five-vehicle queue at a stopped leader with safe gaps', () => {
        const graph: LaneGraph = createStraightGraph();
        const route: VehicleRoute = createLaneRoute('road:forward:0');
        const routes: ReadonlyMap<string, VehicleRoute> = new Map(
            ['leader', 'vehicle-2', 'vehicle-3', 'vehicle-4', 'vehicle-5'].map(
                (vehicleId) => [vehicleId, route],
            ),
        );
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            speed: 2,
        });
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
                    index === 0 ? 0 : 2,
                    index === 0 ? 0 : 2,
                ),
            ).not.toBeNull();
        }

        const metrics: StressMetrics = measureSimulation(
            simulation,
            graph,
            routes,
            6,
            0.02,
        );

        expect(metrics.completedVehicleCount).toBe(0);
        expect(metrics.maximumQueueLength).toBe(5);
        expect(metrics.minimumObservedGap).toBeGreaterThanOrEqual(0.199);
        expect(metrics.maximumWaitDurationSeconds).toBeGreaterThan(1);
    });

    it('runs ten vehicles across two crossing route fleets with equal arrivals', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const requests: readonly VehicleRouteSpawnRequest[] = [
            {
                count: 5,
                route: createCrossingRoute(
                    graph,
                    'west-road:forward:0',
                    'east-road:forward:0',
                ),
                slot: 'a',
            },
            {
                count: 5,
                route: createCrossingRoute(
                    graph,
                    'south-road:forward:0',
                    'north-road:forward:0',
                ),
                slot: 'b',
            },
        ];
        const routesById: Map<string, VehicleRoute> = new Map();
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            speed: 2,
        });
        const spawnResult: VehicleBatchSpawnResult = spawnVehicleRoutes(
            simulation,
            requests,
            1,
        );

        for (const vehicle of spawnResult.vehicles) {
            routesById.set(
                vehicle.id,
                vehicle.id.startsWith('a-')
                    ? requests[0].route
                    : requests[1].route,
            );
        }

        const metrics: StressMetrics = measureSimulation(
            simulation,
            graph,
            routesById,
            40,
            0.02,
            findCrossingConflictPair(graph),
        );

        expect(spawnResult.blockedCount).toBe(0);
        expect(spawnResult.vehicles).toHaveLength(10);
        expect(metrics.completedVehicleCount).toBe(10);
        expect(metrics.maximumConflictingOccupancy).toBeLessThanOrEqual(1);
        expect(metrics.maximumQueueLength).toBeGreaterThanOrEqual(2);
        // The M8.2 graph retains all physically valid junction movements, so
        // this stress fixture has a larger conflict set than the former
        // rejected-movement graph.
        // Keep a bounded regression guard for the measured fixed-step update
        // rather than assuming the old ceiling.
        expect(metrics.maximumUpdateDurationMilliseconds).toBeLessThan(40);
    });

    it('handles one-way, two-way, mixed-width and curved acute approaches', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment(
                    'one-way-road',
                    'west',
                    'center',
                    'one-way-two-lane',
                ),
                createSegment(
                    'curved-road',
                    'center',
                    'acute-east',
                    'two-lane',
                    { x: 5, z: -0.5 },
                ),
                createSegment(
                    'wide-road',
                    'center',
                    'north',
                    'one-way-four-lane',
                ),
            ]),
        );
        // The outer lane only turns, because one lane continues.
        const sourceLane: string = 'one-way-road:forward:1';
        const targetLane: string = 'curved-road:forward:0';
        const route: VehicleRoute = createCrossingRoute(
            graph,
            sourceLane,
            targetLane,
        );
        const routes: ReadonlyMap<string, VehicleRoute> = new Map([
            ['vehicle-1', route],
        ]);
        const simulation: VehicleSimulation = createSimulation(graph);
        expect(simulation.spawn('vehicle-1', route, 0)).not.toBeNull();

        const metrics: StressMetrics = measureSimulation(
            simulation,
            graph,
            routes,
            20,
            0.02,
        );

        expect(metrics.completedVehicleCount).toBe(1);
        expect(metrics.maximumSpeed).toBeGreaterThan(0);
        expect(metrics.minimumObservedGap).toBe(Number.POSITIVE_INFINITY);
        expect(
            graph.lanes.some((lane) => lane.id.startsWith('wide-road:')),
        ).toBe(true);
    });
});

interface StressMetrics {
    readonly completedVehicleCount: number;
    readonly maximumConflictingOccupancy: number;
    readonly maximumJunctionOccupancy: number;
    readonly maximumQueueLength: number;
    readonly maximumReservationWaitDurationSeconds: number;
    readonly maximumSpeed: number;
    readonly maximumUpdateDurationMilliseconds: number;
    readonly maximumWaitDurationSeconds: number;
    readonly minimumObservedGap: number;
}

interface SixArmLivenessMetrics {
    readonly completedVehicleCount: number;
    readonly fixedStepAudit: ReturnType<typeof createVehicleCollisionAudit>;
    readonly interpolationAudit: ReturnType<typeof createVehicleCollisionAudit>;
    readonly maximumZeroProgressWindowSeconds: number;
    readonly rolling10SecondCompletions: readonly number[];
    readonly spawnedVehicleCount: number;
    readonly stoppedVehicleCountAtEnd: number;
}

function measureSixArmLiveness(
    simulation: VehicleSimulation,
    generator: AutomaticTrafficGenerator,
    graph: LaneGraph,
    seconds: number,
    fixedStepSeconds: number,
): SixArmLivenessMetrics {
    let fixedStepAudit: VehicleCollisionAuditReport =
        createVehicleCollisionAudit();
    let interpolationAudit: VehicleCollisionAuditReport =
        createVehicleCollisionAudit();
    let spawnedVehicleCount: number = 0;
    let completedVehicleCount: number = 0;
    let maximumZeroProgressWindowSeconds: number = 0;
    let zeroProgressWindowSeconds: number = 0;
    let previousWindowCompletedCount: number = 0;
    const rolling10SecondCompletions: number[] = [];
    const stepCount: number = Math.ceil(seconds / fixedStepSeconds);
    const stepsPerWindow: number = Math.ceil(10 / fixedStepSeconds);

    for (let step: number = 0; step < stepCount; step += 1) {
        const result: AutomaticTrafficGenerationResult = generator.advance(
            fixedStepSeconds,
            simulation,
        );

        if (result.vehicle !== null) {
            spawnedVehicleCount += 1;
        }

        simulation.advance(fixedStepSeconds);
        fixedStepAudit = auditVehicleCollisionStep(
            fixedStepAudit,
            simulation.getVehicles(),
            step,
        );

        for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
            interpolationAudit = auditVehicleCollisionStep(
                interpolationAudit,
                simulation.getInterpolatedVehiclesAt(progress),
                step,
            );
        }

        const nextCompletedVehicleCount: number =
            simulation.getCompletedVehicleCount();

        if (nextCompletedVehicleCount === completedVehicleCount) {
            zeroProgressWindowSeconds += fixedStepSeconds;
        } else {
            zeroProgressWindowSeconds = 0;
            completedVehicleCount = nextCompletedVehicleCount;
        }

        maximumZeroProgressWindowSeconds = Math.max(
            maximumZeroProgressWindowSeconds,
            zeroProgressWindowSeconds,
        );

        if ((step + 1) % stepsPerWindow === 0) {
            rolling10SecondCompletions.push(
                nextCompletedVehicleCount - previousWindowCompletedCount,
            );
            previousWindowCompletedCount = nextCompletedVehicleCount;
        }
    }

    return {
        completedVehicleCount: simulation.getCompletedVehicleCount(),
        fixedStepAudit,
        interpolationAudit,
        maximumZeroProgressWindowSeconds,
        rolling10SecondCompletions,
        spawnedVehicleCount,
        stoppedVehicleCountAtEnd: simulation
            .getVehicles()
            .filter((vehicle) => vehicle.speed <= 0.01).length,
    };
}

function measureSimulation(
    simulation: VehicleSimulation,
    graph: LaneGraph,
    routes: ReadonlyMap<string, VehicleRoute>,
    seconds: number,
    fixedStepSeconds: number,
    conflict?: readonly [string, string],
): StressMetrics {
    let maximumConflictingOccupancy: number = 0;
    let maximumJunctionOccupancy: number = 0;
    let maximumQueueLength: number = 0;
    let maximumReservationWaitDurationSeconds: number = 0;
    let maximumSpeed: number = 0;
    let maximumUpdateDurationMilliseconds: number = 0;
    let maximumWaitDurationSeconds: number = 0;
    let minimumObservedGap: number = Number.POSITIVE_INFINITY;
    const waitDurationsByVehicle: Map<string, number> = new Map();
    const reservationWaitDurationsByVehicle: Map<string, number> = new Map();
    const routePathsByVehicleId: ReadonlyMap<
        string,
        readonly VehicleRoutePath[]
    > = new Map(
        [...routes.entries()].map(([vehicleId, route]) => [
            vehicleId,
            resolveVehicleRoutePaths(graph, route),
        ]),
    );
    const stepCount: number = Math.ceil(seconds / fixedStepSeconds);

    for (let step: number = 0; step < stepCount; step += 1) {
        const startTime: number = performance.now();
        simulation.advance(fixedStepSeconds);
        assertNoPhysicalVehicleOverlap(simulation.getVehicles(), step);
        maximumUpdateDurationMilliseconds = Math.max(
            maximumUpdateDurationMilliseconds,
            performance.now() - startTime,
        );
        const vehicles: readonly Vehicle[] = simulation.getVehicles();
        const waitingVehicles: Vehicle[] = vehicles.filter(
            (vehicle) =>
                vehicle.movementState === 'running' && vehicle.speed <= 0.01,
        );
        const queueLengthsByPath: Map<string, number> = new Map();

        for (const vehicle of vehicles) {
            expect(Number.isFinite(vehicle.speed)).toBe(true);
            expect(vehicle.speed).toBeGreaterThanOrEqual(0);
            maximumSpeed = Math.max(maximumSpeed, vehicle.speed);

            if (vehicle.speed <= 0.01) {
                const duration: number =
                    (waitDurationsByVehicle.get(vehicle.id) ?? 0) +
                    fixedStepSeconds;
                waitDurationsByVehicle.set(vehicle.id, duration);
                maximumWaitDurationSeconds = Math.max(
                    maximumWaitDurationSeconds,
                    duration,
                );
            }

            const routePaths: readonly VehicleRoutePath[] =
                routePathsByVehicleId.get(vehicle.id) ?? [];
            const currentPathIndex: number = routePaths.findIndex(
                (path) =>
                    path.step.id === vehicle.path?.id &&
                    path.step.kind === vehicle.path?.kind,
            );
            const currentPath: VehicleRoutePath | undefined =
                routePaths[currentPathIndex];
            const nextPath: VehicleRoutePath | undefined =
                routePaths[currentPathIndex + 1];
            const isWaitingForReservation: boolean =
                vehicle.speed <= 0.01 &&
                currentPath?.step.kind === 'lane' &&
                nextPath?.step.kind === 'connection' &&
                currentPath.metrics.length - vehicle.progress <= 3;

            if (isWaitingForReservation) {
                const duration: number =
                    (reservationWaitDurationsByVehicle.get(vehicle.id) ?? 0) +
                    fixedStepSeconds;
                reservationWaitDurationsByVehicle.set(vehicle.id, duration);
                maximumReservationWaitDurationSeconds = Math.max(
                    maximumReservationWaitDurationSeconds,
                    duration,
                );
            }

            const pathKey: string | undefined = vehicle.path
                ? `${vehicle.path.kind}:${vehicle.path.id}`
                : undefined;
            if (pathKey !== undefined && vehicle.speed <= 0.01) {
                queueLengthsByPath.set(
                    pathKey,
                    (queueLengthsByPath.get(pathKey) ?? 0) + 1,
                );
            }

            for (const other of vehicles) {
                if (other.id === vehicle.id) {
                    continue;
                }

                const gap: number | null = simulation.getFollowingGap(
                    vehicle.id,
                    other.id,
                );
                if (gap !== null) {
                    minimumObservedGap = Math.min(minimumObservedGap, gap);
                }
            }
        }

        const junctionOccupancy: number = vehicles.filter(
            (vehicle) => vehicle.path?.kind === 'connection',
        ).length;
        maximumJunctionOccupancy = Math.max(
            maximumJunctionOccupancy,
            junctionOccupancy,
        );
        maximumQueueLength = Math.max(
            maximumQueueLength,
            ...queueLengthsByPath.values(),
            0,
        );

        if (conflict !== undefined) {
            const conflictingOccupancy: number = vehicles.filter(
                (vehicle) =>
                    vehicle.path?.kind === 'connection' &&
                    (vehicle.path.id === conflict[0] ||
                        vehicle.path.id === conflict[1]),
            ).length;
            maximumConflictingOccupancy = Math.max(
                maximumConflictingOccupancy,
                conflictingOccupancy,
            );
        }

        maximumWaitDurationSeconds = Math.max(
            maximumWaitDurationSeconds,
            waitingVehicles.length > 0 ? fixedStepSeconds : 0,
        );
    }

    return {
        completedVehicleCount: simulation.getCompletedVehicleCount(),
        maximumConflictingOccupancy,
        maximumJunctionOccupancy,
        maximumQueueLength,
        maximumReservationWaitDurationSeconds,
        maximumSpeed,
        maximumUpdateDurationMilliseconds,
        maximumWaitDurationSeconds,
        minimumObservedGap,
    };
}

function spawnRoutes(
    simulation: VehicleSimulation,
    routes: ReadonlyMap<string, VehicleRoute>,
): void {
    for (const [vehicleId, route] of routes) {
        expect(simulation.spawn(vehicleId, route)).not.toBeNull();
    }
}

function createCrossingRoute(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): VehicleRoute {
    const connection: LaneConnection | undefined = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === sourceLaneId &&
            candidate.targetLaneId === targetLaneId,
    );

    if (connection === undefined) {
        throw new Error(
            `Missing connection ${sourceLaneId} -> ${targetLaneId}`,
        );
    }

    return {
        steps: [
            { id: sourceLaneId, kind: 'lane' },
            { id: connection.id, kind: 'connection' },
            { id: targetLaneId, kind: 'lane' },
        ],
    };
}

function createSimulation(graph: LaneGraph): VehicleSimulation {
    return new VehicleSimulation(graph, null, {
        fixedStepSeconds: 0.02,
        speed: 2,
    });
}

function createStraightGraph(): LaneGraph {
    return buildLaneGraph(
        createNetwork([createSegment('road', 'west', 'east')]),
    );
}

function createXIntersectionGraph(): LaneGraph {
    return buildLaneGraph(
        createNetwork([
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
            createSegment('south-road', 'south', 'center'),
            createSegment('north-road', 'center', 'north'),
        ]),
    );
}

function createSixArmGraph(): LaneGraph {
    const nodes: { id: string; point: { x: number; z: number } }[] = [
        { id: 'center', point: { x: 0, z: 0 } },
        { id: 'north', point: { x: 0, z: 10 } },
        { id: 'north-east', point: { x: 8, z: 6 } },
        { id: 'south-east', point: { x: 8, z: -6 } },
        { id: 'south', point: { x: 0, z: -10 } },
        { id: 'south-west', point: { x: -8, z: -6 } },
        { id: 'north-west', point: { x: -8, z: 6 } },
    ];
    const segments: readonly RoadSegment[] = [
        ['north', 'north'],
        ['north-east', 'north-east'],
        ['south-east', 'south-east'],
        ['south', 'south'],
        ['south-west', 'south-west'],
        ['north-west', 'north-west'],
    ].map(([id, endpoint]) => createSegment(`${id}-road`, endpoint, 'center'));

    return buildLaneGraph({ nodes, segments });
}

function createCanvasThreeRoadNetwork(): RoadNetwork {
    const roads: readonly [RoadPoint, RoadPoint][] = [
        [
            { x: -13.82320852772396, z: -8.60237225081707 },
            { x: 21.409316170968708, z: -1.078209608952939 },
        ],
        [
            { x: -5.329135567580742, z: -26.291176540248607 },
            { x: 13.832791546091073, z: 9.182570548312595 },
        ],
        [
            { x: 1.9479160584316748, z: 11.896057132738541 },
            { x: 12.487184130761843, z: -26.142634023140587 },
        ],
    ];
    let network: RoadNetwork = createRoadNetwork();

    for (const [startPoint, endPoint] of roads) {
        const result: InsertRoadSegmentResult = insertRoadSegment(
            network,
            null,
            startPoint,
            null,
            endPoint,
            'two-lane',
        );

        if (!result.success) {
            throw new Error(
                `Failed to build Canvas road fixture: ${result.error}`,
            );
        }

        network = result.network;
    }

    return network;
}

function createTwoRampNetwork(profile: RoadProfile = 'two-lane'): RoadNetwork {
    const roads: readonly [RoadPoint, RoadPoint][] = [
        [
            { x: 0, z: 12 },
            { x: 0, z: -12 },
        ],
        [
            { x: -12, z: -12 },
            { x: 12, z: -12 },
        ],
        [
            { x: 0, z: 5 },
            { x: 10, z: -12 },
        ],
        [
            { x: 0, z: 1 },
            { x: 7, z: -12 },
        ],
    ];
    let network: RoadNetwork = createRoadNetwork();

    for (const [startPoint, endPoint] of roads) {
        const result: InsertRoadSegmentResult = insertRoadSegment(
            network,
            null,
            startPoint,
            null,
            endPoint,
            profile,
        );

        if (!result.success) {
            throw new Error(`Failed to create ramp fixture: ${result.error}`);
        }

        network = result.network;
    }

    return network;
}

function getExternalNodeIds(graph: LaneGraph): ReadonlySet<string> {
    const segmentIdsByNodeId: Map<string, Set<string>> = new Map();

    for (const lane of graph.lanes) {
        for (const nodeId of [lane.startNodeId, lane.endNodeId]) {
            const segmentIds: Set<string> =
                segmentIdsByNodeId.get(nodeId) ?? new Set();

            segmentIds.add(lane.segmentId);
            segmentIdsByNodeId.set(nodeId, segmentIds);
        }
    }

    return new Set(
        [...segmentIdsByNodeId.entries()]
            .filter(([, segmentIds]) => segmentIds.size === 1)
            .map(([nodeId]) => nodeId),
    );
}

function assertNoPhysicalVehicleOverlap(
    vehicles: readonly VehicleLike[],
    step: number,
): void {
    for (
        let firstIndex: number = 0;
        firstIndex < vehicles.length;
        firstIndex += 1
    ) {
        const firstFootprint: VehicleFootprint | null = createVehicleFootprint(
            vehicles[firstIndex],
        );

        if (firstFootprint === null) {
            continue;
        }

        for (
            let secondIndex: number = firstIndex + 1;
            secondIndex < vehicles.length;
            secondIndex += 1
        ) {
            const secondFootprint: VehicleFootprint | null =
                createVehicleFootprint(vehicles[secondIndex]);

            if (
                secondFootprint !== null &&
                isVehicleFootprintOverlapping(firstFootprint, secondFootprint)
            ) {
                throw new Error(
                    `Physical vehicle overlap at step ${step}: ${vehicles[firstIndex].id} and ${vehicles[secondIndex].id}.`,
                );
            }
        }
    }
}

type VehicleLike = Parameters<typeof createVehicleFootprint>[0];

function createLaneRoute(laneId: string): VehicleRoute {
    return { steps: [{ id: laneId, kind: 'lane' }] };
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
            `Missing connection ${sourceLaneId} -> ${targetLaneId}`,
        );
    }

    return connection;
}

function findCrossingConflictPair(graph: LaneGraph): readonly [string, string] {
    const conflict: IntersectionConflict | undefined =
        buildIntersectionConflicts(graph).conflicts.find(
            (candidate) => candidate.type === 'crossing',
        );

    if (conflict === undefined) {
        throw new Error('Expected a crossing conflict.');
    }

    return [conflict.firstConnectionId, conflict.secondConnectionId];
}

function findNonConflictingConnectionPair(
    graph: LaneGraph,
): readonly [LaneConnection, LaneConnection] {
    const conflicts: readonly IntersectionConflict[] =
        buildIntersectionConflicts(graph).conflicts;
    const issueIds: ReadonlySet<string> = new Set(
        graph.trajectoryIssues.map((issue) => issue.connectionId),
    );
    const connections: readonly LaneConnection[] = graph.connections.filter(
        (connection) => !issueIds.has(connection.id),
    );

    for (
        let firstIndex: number = 0;
        firstIndex < connections.length;
        firstIndex += 1
    ) {
        for (
            let secondIndex: number = firstIndex + 1;
            secondIndex < connections.length;
            secondIndex += 1
        ) {
            const first: LaneConnection = connections[firstIndex];
            const second: LaneConnection = connections[secondIndex];

            if (first.sourceLaneId === second.sourceLaneId) {
                continue;
            }

            const isConflicting: boolean = conflicts.some(
                (conflict) =>
                    (conflict.firstConnectionId === first.id &&
                        conflict.secondConnectionId === second.id) ||
                    (conflict.firstConnectionId === second.id &&
                        conflict.secondConnectionId === first.id),
            );

            if (!isConflicting) {
                return [first, second];
            }
        }
    }

    throw new Error('Expected two non-conflicting connections.');
}

function createRouteFromConnection(connection: LaneConnection): VehicleRoute {
    return {
        steps: [
            { id: connection.sourceLaneId, kind: 'lane' },
            { id: connection.id, kind: 'connection' },
            { id: connection.targetLaneId, kind: 'lane' },
        ],
    };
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
        endNodeId,
        id,
        profile,
        startNodeId,
        ...(controlPoint === undefined ? {} : { controlPoint }),
    };
}
