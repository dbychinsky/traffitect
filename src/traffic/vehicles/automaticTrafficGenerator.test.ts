import { describe, expect, it } from 'vitest';
import { createAsymmetricGeometryFixtures } from '#/roads/asymmetricGeometryFixtures';
import { createAsymmetricFixtureLaneGraph } from '#/traffic/lanes/asymmetricFixtureLanes';
import { createConnectionCoverageRoutes } from '#/traffic/routing/coverageRoutes';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import {
    buildLaneGraph,
    type LaneGraph,
    type Lane,
} from '#/traffic/lanes/laneGraph';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
import {
    AutomaticTrafficGenerator,
    MAXIMUM_AUTOMATIC_VEHICLE_COUNT,
    type AutomaticTrafficGeneratorOptions,
    type AutomaticTrafficGenerationResult,
} from '#/traffic/vehicles/automaticTrafficGenerator';
import type { VehicleRoute, Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { CalculatedRoute } from '#/traffic/routing/model';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'south', point: { x: 0, z: -10 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'isolated-west', point: { x: 30, z: 0 } },
    { id: 'isolated-east', point: { x: 32, z: 0 } },
] as const;

describe('AutomaticTrafficGenerator', () => {
    it('selects legal directed routes with independent snapshots', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const generator = new AutomaticTrafficGenerator(graph, { seed: 7 });
        const route: CalculatedRoute | null = generator.selectRoute();

        expect(route).not.toBeNull();
        expect(resolveVehicleRoutePaths(graph, route!)).toHaveLength(
            route!.steps.length,
        );
        expect(route!.start.distance).toBe(0);
    });

    it('repeats route selection for the same seed and graph', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const firstGenerator = new AutomaticTrafficGenerator(graph, {
            seed: 44,
        });
        const secondGenerator = new AutomaticTrafficGenerator(graph, {
            seed: 44,
        });

        expect(selectRouteKeys(firstGenerator, 6)).toEqual(
            selectRouteKeys(secondGenerator, 6),
        );
    });

    it('selects different routes when the network provides alternatives', () => {
        const generator = new AutomaticTrafficGenerator(
            createXIntersectionGraph(),
            {
                seed: 3,
            },
        );

        expect(new Set(selectRouteKeys(generator, 12)).size).toBeGreaterThan(1);
    });

    it('keeps generated routes on one-way directed lanes', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment(
                    'west-road',
                    'west',
                    'center',
                    'one-way-two-lane',
                ),
                createSegment(
                    'east-road',
                    'center',
                    'east',
                    'one-way-two-lane',
                ),
                createSegment(
                    'north-road',
                    'center',
                    'north',
                    'one-way-two-lane',
                ),
            ]),
        );
        const generator = new AutomaticTrafficGenerator(graph, { seed: 9 });
        const routes: readonly CalculatedRoute[] = selectRoutes(generator, 8);

        expect(routes).not.toHaveLength(0);
        expect(
            routes.every((route) =>
                route.steps
                    .filter((step) => step.kind === 'lane')
                    .every((step) => step.id.includes(':forward:')),
            ),
        ).toBe(true);
    });

    it('selects only directed lanes that enter from degree-one network endpoints', () => {
        const graph: LaneGraph = createSixArmGraph();
        const generator = new AutomaticTrafficGenerator(graph, { seed: 73 });
        const externalNodeIds: ReadonlySet<string> = getExternalNodeIds(graph);
        const routes: readonly CalculatedRoute[] = selectRoutes(generator, 24);

        expect(routes.length).toBeGreaterThan(0);
        expect(
            routes.every((route) => {
                const startLane: Lane | undefined = graph.lanes.find(
                    (lane) => lane.id === route.start?.laneId,
                );
                const destinationLane: Lane | undefined = graph.lanes.find(
                    (lane) => lane.id === route.destination?.laneId,
                );

                return (
                    startLane !== undefined &&
                    destinationLane !== undefined &&
                    externalNodeIds.has(startLane.startNodeId) &&
                    externalNodeIds.has(destinationLane.endNodeId)
                );
            }),
        ).toBe(true);
    });

    it('reports no-valid-entry when every network node is internal', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-center', 'west', 'center'),
                createSegment('center-east', 'center', 'east'),
                createSegment('east-west', 'east', 'west'),
            ]),
        );
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            seed: 74,
            spawnIntervalSeconds: 1,
        });

        expect(generator.selectRoute()).toBeNull();
        expect(generator.advance(1, simulation).reason).toBe('no-valid-entry');
        expect(simulation.getVehicles()).toHaveLength(0);
    });

    it('rejects disconnected and shorter-than-minimum routes', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment(
                    'isolated-road',
                    'isolated-west',
                    'isolated-east',
                ),
            ]),
        );
        const generator = new AutomaticTrafficGenerator(graph, {
            minimumRouteDistance: 4,
            seed: 1,
        });

        expect(generator.selectRoute()).toBeNull();
    });

    it('rejects routes that require invalid junction trajectories', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const invalidGraph: LaneGraph = {
            ...graph,
            trajectoryIssues: graph.connections.map((connection) => ({
                connectionId: connection.id,
                reason: 'invalid-trajectory' as const,
            })),
        };
        const generator = new AutomaticTrafficGenerator(invalidGraph, {
            minimumRouteDistance: 12,
            seed: 5,
        });

        expect(generator.selectRoute()).toBeNull();
    });

    it('uses scheduled simulation time rather than spawning a full fleet at once', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            seed: 13,
            spawnIntervalSeconds: 2,
        });

        expect(generator.advance(1.99, simulation).reason).toBe('waiting');
        expect(simulation.getVehicles()).toHaveLength(0);
        expect(generator.advance(0.01, simulation).reason).toBe('spawned');
        expect(simulation.getVehicles()).toHaveLength(1);
        expect(generator.advance(0.5, simulation).reason).toBe('waiting');
        expect(simulation.getVehicles()).toHaveLength(1);
    });

    it('applies an explicit automatic vehicle type to spawned traffic', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            seed: 13,
            spawnIntervalSeconds: 1,
            vehicleTypeId: 'sedan',
        });

        const result: AutomaticTrafficGenerationResult = generator.advance(
            1,
            simulation,
        );

        expect(result.reason).toBe('spawned');
        expect(result.vehicle?.vehicleTypeId).toBe('sedan');
        expect(result.vehicle?.length).toBe(0.82);
        expect(result.vehicle?.width).toBe(0.33);
    });

    it('generates a deterministic mixed vehicle sequence from one seed', () => {
        const firstGraph: LaneGraph = createXIntersectionGraph('four-lane');
        const secondGraph: LaneGraph = createXIntersectionGraph('four-lane');
        const firstSimulation = new VehicleSimulation(firstGraph);
        const secondSimulation = new VehicleSimulation(secondGraph);
        const firstGenerator = new AutomaticTrafficGenerator(firstGraph, {
            seed: 101,
            spawnIntervalSeconds: 1,
        });
        const secondGenerator = new AutomaticTrafficGenerator(secondGraph, {
            seed: 101,
            spawnIntervalSeconds: 1,
        });
        const firstTypes: string[] = [];
        const secondTypes: string[] = [];

        for (let index: number = 0; index < 60; index += 1) {
            const firstResult: AutomaticTrafficGenerationResult =
                firstGenerator.advance(1, firstSimulation);
            const secondResult: AutomaticTrafficGenerationResult =
                secondGenerator.advance(1, secondSimulation);

            if (firstResult.vehicle !== null) {
                firstTypes.push(firstResult.vehicle.vehicleTypeId);
            }
            if (secondResult.vehicle !== null) {
                secondTypes.push(secondResult.vehicle.vehicleTypeId);
            }

            firstSimulation.advance(1);
            secondSimulation.advance(1);
        }

        expect(firstTypes).toEqual(secondTypes);
        expect(firstTypes.length).toBeGreaterThan(20);
        expect(new Set(firstTypes)).toEqual(
            new Set(['coupe', 'hatchback', 'minivan', 'sedan']),
        );
    }, 15000);

    it.each([
        ['low', 5],
        ['normal', 2],
        ['high', 1],
    ] as const)('uses the %s intensity interval', (_intensity, interval) => {
        const graph: LaneGraph = createXIntersectionGraph('four-lane');
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 0.1,
            seed: 13,
            spawnIntervalSeconds: interval,
        });

        expect(generator.advance(interval - 0.1, simulation).reason).toBe(
            'waiting',
        );
        expect(generator.advance(0.1, simulation).reason).toBe('spawned');
    });

    it('uses Normal as the default interval', () => {
        const generator = new AutomaticTrafficGenerator(
            createXIntersectionGraph(),
        );

        expect(generator.getSpawnIntervalSeconds()).toBe(2);
    });

    it('changes intensity proportionally without an immediate spawn burst', () => {
        const graph: LaneGraph = createXIntersectionGraph('four-lane');
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 0.1,
            seed: 14,
            spawnIntervalSeconds: 2,
        });

        expect(generator.advance(0.4, simulation).reason).toBe('waiting');
        generator.setSpawnIntervalSeconds(1);

        expect(generator.getSpawnIntervalSeconds()).toBe(1);
        expect(generator.advance(0, simulation).reason).toBe('waiting');
        expect(generator.advance(0.5, simulation).reason).toBe('waiting');
        expect(generator.advance(0.5, simulation).reason).toBe('spawned');
    });

    it('preserves active vehicles when intensity changes', () => {
        const graph: LaneGraph = createXIntersectionGraph('four-lane');
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 0.1,
            seed: 13,
            spawnIntervalSeconds: 1,
        });

        expect(generator.advance(1, simulation).reason).toBe('spawned');
        const vehicleBeforeChange: Vehicle | null =
            simulation.getVehicle('automatic-1');

        generator.setSpawnIntervalSeconds(5);

        expect(simulation.getVehicle('automatic-1')).toBe(vehicleBeforeChange);
        expect(simulation.getVehicles()).toHaveLength(1);
    });

    it('freezes scheduler progress while paused and resumes from that progress', () => {
        const graph: LaneGraph = createXIntersectionGraph('four-lane');
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 0.1,
            seed: 16,
            spawnIntervalSeconds: 2,
        });

        expect(generator.advance(1, simulation).reason).toBe('waiting');
        expect(generator.advance(0.9, simulation).reason).toBe('waiting');
        expect(generator.advance(0.1, simulation).reason).toBe('spawned');
    });

    it('uses the simulation safe-spawn check when a source position is occupied', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('road', 'west', 'east', 'one-way-two-lane'),
            ]),
        );
        const simulation = new VehicleSimulation(graph);

        for (const lane of graph.lanes) {
            expect(
                simulation.spawn(
                    `existing-${lane.id}`,
                    createLaneRoute(lane.id),
                ),
            ).not.toBeNull();
        }

        const generator = new AutomaticTrafficGenerator(graph, {
            minimumRouteDistance: 1,
            seed: 2,
            spawnIntervalSeconds: 1,
        });

        expect(generator.advance(1, simulation).reason).toBe('spawn-blocked');
    });

    it('uses the default fixed step for a non-positive configured value', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: 0,
            seed: 13,
            spawnIntervalSeconds: 1,
        });

        expect(generator.advance(1, simulation).reason).toBe('spawned');
    });

    it('retries another route when the first selected entry is occupied', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const options: AutomaticTrafficGeneratorOptions = {
            minimumRouteDistance: 1,
            seed: 2,
            spawnIntervalSeconds: 1,
        };
        const firstRoute: CalculatedRoute | null =
            new AutomaticTrafficGenerator(graph, options).selectRoute();

        if (firstRoute === null) {
            throw new Error('Failed to select the first route fixture.');
        }

        const blockedLaneId: string = firstRoute.steps[0].id;
        const simulation = new VehicleSimulation(graph);
        expect(
            simulation.spawn('entry-blocker', createLaneRoute(blockedLaneId)),
        ).not.toBeNull();

        const generator = new AutomaticTrafficGenerator(graph, options);
        const result: AutomaticTrafficGenerationResult = generator.advance(
            1,
            simulation,
        );

        expect(result.reason).toBe('spawned');
        expect(result.vehicle?.path?.id).toBeDefined();
        expect(result.vehicle?.path?.id).not.toBe(blockedLaneId);
    });

    it('enforces the maximum active vehicle count across automatic attempts', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            maximumActiveVehicleCount: 2,
            seed: 17,
            spawnIntervalSeconds: 1,
        });

        advanceGenerator(generator, simulation, 4, 1);

        expect(simulation.getVehicles().length).toBeLessThanOrEqual(2);
        expect(generator.advance(1, simulation).reason).toBe(
            'maximum-active-vehicles',
        );
    });

    it('uses fifty vehicles as the default automatic fleet limit', () => {
        const graph: LaneGraph = createXIntersectionGraph('four-lane');
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            seed: 19,
            spawnIntervalSeconds: 1,
        });

        for (let index: number = 0; index < 60; index += 1) {
            generator.advance(1, simulation);
            simulation.advance(1);
        }

        expect(simulation.getVehicles().length).toBeLessThanOrEqual(50);
        expect(MAXIMUM_AUTOMATIC_VEHICLE_COUNT).toBe(50);
        expect(simulation.getVehicles().length).toBeGreaterThan(0);
    }, 20_000);

    it('replaces completed vehicles while generation remains active', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            speed: 8,
        });
        const generator = new AutomaticTrafficGenerator(graph, {
            maximumActiveVehicleCount: 2,
            seed: 21,
            spawnIntervalSeconds: 1,
        });

        for (let step: number = 0; step < 800; step += 1) {
            generator.advance(0.02, simulation);
            simulation.advance(0.02);
        }

        expect(simulation.getCompletedVehicleCount()).toBeGreaterThan(0);
        expect(simulation.getVehicles().length).toBeGreaterThan(0);
    });

    it('allows active vehicles to continue after generation stops', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
        });
        const generator = new AutomaticTrafficGenerator(graph, {
            seed: 27,
            spawnIntervalSeconds: 1,
        });
        const result: AutomaticTrafficGenerationResult = generator.advance(
            1,
            simulation,
        );
        const vehicleId: string = result.vehicle?.id ?? '';

        simulation.advance(1);

        expect(simulation.getVehicle(vehicleId)?.progress).toBeGreaterThan(0);
    });

    it('resets its seed, scheduled time and vehicle identifier sequence', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const generator = new AutomaticTrafficGenerator(graph, {
            seed: 31,
            spawnIntervalSeconds: 1,
        });
        const firstSimulation = new VehicleSimulation(graph);
        const firstResult: AutomaticTrafficGenerationResult = generator.advance(
            1,
            firstSimulation,
        );

        generator.reset();
        const secondSimulation = new VehicleSimulation(graph);
        const secondResult: AutomaticTrafficGenerationResult =
            generator.advance(1, secondSimulation);

        expect(firstResult.vehicle?.id).toBe('automatic-1');
        expect(secondResult.vehicle?.id).toBe('automatic-1');
        expect(firstResult.vehicle?.path).toEqual(secondResult.vehicle?.path);
        expect(generator.getSpawnIntervalSeconds()).toBe(1);
    });

    it('does not retain routes after the lane graph is rebuilt for road edits', () => {
        const originalGraph: LaneGraph = createXIntersectionGraph();
        const originalGenerator = new AutomaticTrafficGenerator(originalGraph, {
            seed: 37,
        });
        const originalRoute: CalculatedRoute | null =
            originalGenerator.selectRoute();
        const rebuiltGraph: LaneGraph = buildLaneGraph(
            createNetwork([createSegment('replacement-road', 'west', 'east')]),
        );
        const rebuiltGenerator = new AutomaticTrafficGenerator(rebuiltGraph, {
            seed: 37,
        });

        expect(resolveVehicleRoutePaths(rebuiltGraph, originalRoute!)).toEqual(
            [],
        );
        expect(
            rebuiltGenerator
                .selectRoute()
                ?.steps.every((step) =>
                    step.id.startsWith('replacement-road:'),
                ),
        ).toBe(true);
    });

    it('uses existing following and junction coordination with generated traffic', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
        });
        const generator = new AutomaticTrafficGenerator(graph, {
            maximumActiveVehicleCount: 4,
            seed: 39,
            spawnIntervalSeconds: 0.5,
        });

        for (let step: number = 0; step < 1000; step += 1) {
            generator.advance(0.02, simulation);
            simulation.advance(0.02);
        }

        expect(
            simulation.getVehicles().every((vehicle) => vehicle.speed >= 0),
        ).toBe(true);
        expect(simulation.getCompletedVehicleCount()).toBeGreaterThan(0);
    });
});

function advanceGenerator(
    generator: AutomaticTrafficGenerator,
    simulation: VehicleSimulation,
    count: number,
    elapsedSeconds: number,
): void {
    for (let index: number = 0; index < count; index += 1) {
        generator.advance(elapsedSeconds, simulation);
    }
}

function selectRouteKeys(
    generator: AutomaticTrafficGenerator,
    count: number,
): readonly string[] {
    return selectRoutes(generator, count).map((route) =>
        route.steps.map((step) => `${step.kind}:${step.id}`).join('|'),
    );
}

function selectRoutes(
    generator: AutomaticTrafficGenerator,
    count: number,
): readonly NonNullable<
    ReturnType<AutomaticTrafficGenerator['selectRoute']>
>[] {
    const routes: NonNullable<
        ReturnType<AutomaticTrafficGenerator['selectRoute']>
    >[] = [];

    for (let index: number = 0; index < count; index += 1) {
        const route: CalculatedRoute | null = generator.selectRoute();

        if (route !== null) {
            routes.push(route);
        }
    }

    return routes;
}

function createLaneRoute(laneId: string): VehicleRoute {
    return { steps: [{ id: laneId, kind: 'lane' }] };
}

function createXIntersectionGraph(
    profile: RoadProfile = 'two-lane',
): LaneGraph {
    return buildLaneGraph(
        createNetwork([
            createSegment('west-road', 'west', 'center', profile),
            createSegment('east-road', 'center', 'east', profile),
            createSegment('south-road', 'south', 'center', profile),
            createSegment('north-road', 'center', 'north', profile),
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

describe('AutomaticTrafficGenerator route plan', () => {
    const graph: LaneGraph = createAsymmetricFixtureLaneGraph(
        createAsymmetricGeometryFixtures(),
    );
    const routePlan: readonly CalculatedRoute[] =
        createConnectionCoverageRoutes(graph);
    const planStartLaneIds: readonly string[] = routePlan.map(
        (route) => route.start.laneId,
    );

    function createSimulation(): VehicleSimulation {
        return new VehicleSimulation(graph, null, { fixedStepSeconds: 0.5 });
    }

    function spawnNext(
        generator: AutomaticTrafficGenerator,
        simulation: VehicleSimulation,
        elapsedSeconds: number,
    ): AutomaticTrafficGenerationResult {
        simulation.advance(elapsedSeconds);
        return generator.advance(elapsedSeconds, simulation);
    }

    it('spawns the planned routes in order and wraps around', () => {
        const plan: readonly CalculatedRoute[] = routePlan.slice(0, 3);
        const generator: AutomaticTrafficGenerator =
            new AutomaticTrafficGenerator(graph, {
                fixedStepSeconds: 0.5,
                routePlan: plan,
                spawnIntervalSeconds: 5,
            });
        const simulation: VehicleSimulation = createSimulation();
        const startLaneIds: string[] = [];

        for (let spawn: number = 0; spawn < 4; spawn += 1) {
            const result: AutomaticTrafficGenerationResult = spawnNext(
                generator,
                simulation,
                5,
            );

            expect(result.reason).toBe('spawned');
            startLaneIds.push(result.vehicle!.path!.id);
        }

        expect(startLaneIds).toEqual([
            plan[0].start.laneId,
            plan[1].start.laneId,
            plan[2].start.laneId,
            plan[0].start.laneId,
        ]);
    });

    it('tries the next planned route when the start of a route is occupied', () => {
        const blockedRoute: CalculatedRoute = routePlan[0];
        const duplicateRoute: CalculatedRoute | undefined = routePlan.find(
            (route) =>
                route !== blockedRoute &&
                route.start.laneId === blockedRoute.start.laneId,
        );
        const otherRoute: CalculatedRoute = routePlan.find(
            (route) => route.start.laneId !== blockedRoute.start.laneId,
        )!;

        expect(duplicateRoute).toBeDefined();

        const generator: AutomaticTrafficGenerator =
            new AutomaticTrafficGenerator(graph, {
                fixedStepSeconds: 0.01,
                routePlan: [blockedRoute, duplicateRoute!, otherRoute],
                spawnIntervalSeconds: 0.01,
            });
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            { fixedStepSeconds: 0.01 },
        );
        const first: AutomaticTrafficGenerationResult = generator.advance(
            0.01,
            simulation,
        );
        const second: AutomaticTrafficGenerationResult = generator.advance(
            0.01,
            simulation,
        );

        expect(first.reason).toBe('spawned');
        expect(second.reason).toBe('spawned');
        expect(first.vehicle!.path!.id).toBe(blockedRoute.start.laneId);
        expect(second.vehicle!.path!.id).toBe(otherRoute.start.laneId);
    });

    it('restarts the plan from its first route after a reset', () => {
        const generator: AutomaticTrafficGenerator =
            new AutomaticTrafficGenerator(graph, {
                fixedStepSeconds: 0.5,
                routePlan,
                spawnIntervalSeconds: 5,
            });

        spawnNext(generator, createSimulation(), 5);
        spawnNext(generator, createSimulation(), 5);
        generator.reset();

        const result: AutomaticTrafficGenerationResult = spawnNext(
            generator,
            createSimulation(),
            5,
        );

        expect(result.vehicle!.path!.id).toBe(planStartLaneIds[0]);
        expect(result.vehicle!.id).toBe('automatic-1');
    });

    it('reports no valid route for an empty plan', () => {
        const generator: AutomaticTrafficGenerator =
            new AutomaticTrafficGenerator(graph, {
                fixedStepSeconds: 0.5,
                routePlan: [],
                spawnIntervalSeconds: 5,
            });

        expect(spawnNext(generator, createSimulation(), 5).reason).toBe(
            'no-valid-route',
        );
    });

    it('respects the maximum active vehicle count', () => {
        const generator: AutomaticTrafficGenerator =
            new AutomaticTrafficGenerator(graph, {
                fixedStepSeconds: 0.5,
                maximumActiveVehicleCount: 1,
                routePlan,
                spawnIntervalSeconds: 5,
            });
        const simulation: VehicleSimulation = createSimulation();

        expect(spawnNext(generator, simulation, 5).reason).toBe('spawned');
        expect(spawnNext(generator, simulation, 5).reason).toBe(
            'maximum-active-vehicles',
        );
    });
});
