import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    buildLaneGraph,
    type LaneConnection,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { buildIntersectionConflicts } from '#/traffic/intersections';
import type { VehicleRoute } from './vehicleModel';
import { resolveVehicleRoutePaths, type VehicleRoutePath } from './routePaths';
import {
    spawnVehicleRoutes,
    type VehicleRouteSpawnRequest,
} from './vehicleSpawning';
import { VehicleSimulation } from './vehicleSimulation';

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
        const simulation = createSimulation(graph);
        spawnRoutes(simulation, routes);
        const conflict = findCrossingConflictPair(graph);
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
        expect(metrics.minimumObservedGap).toBeGreaterThanOrEqual(0.399);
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
        const simulation = createSimulation(graph);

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
        for (const [vehicleId, route] of routes) {
            if (vehicleId === 'right') {
                continue;
            }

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
        expect(resolveVehicleRoutePaths(graph, rightRoute)).toHaveLength(0);
        const simulation = createSimulation(graph);
        expect(simulation.spawn('straight', straightRoute, 0)).not.toBeNull();
        expect(simulation.spawn('right', rightRoute, 0)).toBeNull();
        expect(simulation.spawn('left', leftRoute, 0)).not.toBeNull();
        const metrics: StressMetrics = measureSimulation(
            simulation,
            graph,
            routes,
            24,
            0.02,
        );

        expect(metrics.completedVehicleCount).toBe(2);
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
        const simulation = createSimulation(graph);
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
        expect(metrics.minimumObservedGap).toBeGreaterThanOrEqual(0.399);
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
        const spawnResult = spawnVehicleRoutes(simulation, requests, 1);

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
        expect(metrics.maximumUpdateDurationMilliseconds).toBeLessThan(20);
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
        const sourceLane: string = 'one-way-road:forward:0';
        const targetLane: string = 'curved-road:forward:0';
        const route: VehicleRoute = createCrossingRoute(
            graph,
            sourceLane,
            targetLane,
        );
        const routes: ReadonlyMap<string, VehicleRoute> = new Map([
            ['vehicle-1', route],
        ]);
        const simulation = createSimulation(graph);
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
        maximumUpdateDurationMilliseconds = Math.max(
            maximumUpdateDurationMilliseconds,
            performance.now() - startTime,
        );
        const vehicles = simulation.getVehicles();
        const waitingVehicles = vehicles.filter(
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
            const isWaitingForReservation =
                vehicle.speed <= 0.01 &&
                currentPath?.step.kind === 'lane' &&
                nextPath?.step.kind === 'connection' &&
                currentPath.metrics.length - vehicle.progress <= 0.8;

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
    const conflict = buildIntersectionConflicts(graph).conflicts.find(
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
    const conflicts = buildIntersectionConflicts(graph).conflicts;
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
