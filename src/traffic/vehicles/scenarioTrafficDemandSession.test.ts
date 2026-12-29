import { describe, expect, it } from 'vitest';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import { resolveScenarioTrafficRoute } from '#/gameplay/scenarioTraffic';
import type {
    ScenarioTrafficLocation,
    ScenarioTrafficRelationship,
} from '#/gameplay/scenarioTraffic';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { ScenarioTrafficDemandSession } from '#/traffic/vehicles/scenarioTrafficDemandSession';

const DEMAND_INTERVAL_SECONDS: number = 1;
const DEMAND_FIXED_STEP_SECONDS: number = 1;

describe('ScenarioTrafficDemandSession', () => {
    it('selects weighted relationships deterministically at the configured proportions', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);
        const firstSession: ScenarioTrafficDemandSession =
            createNorthVillageSession(network, graph);
        const secondSession: ScenarioTrafficDemandSession =
            createNorthVillageSession(network, graph);
        const firstGenerator: AutomaticTrafficGenerator =
            createGenerator(graph);
        const secondGenerator: AutomaticTrafficGenerator =
            createGenerator(graph);
        const firstSimulation: VehicleSimulation = new VehicleSimulation(graph);
        const secondSimulation: VehicleSimulation = new VehicleSimulation(
            graph,
        );

        for (let interval: number = 0; interval < 1000; interval += 1) {
            firstSession.advance(1, firstSimulation, firstGenerator);
            secondSession.advance(1, secondSimulation, secondGenerator);
        }

        const firstSnapshot = firstSession.getSnapshot();
        const secondSnapshot = secondSession.getSnapshot();
        expect(secondSnapshot).toEqual(firstSnapshot);
        expect(firstSnapshot.requestedTrips).toBe(1000);
        const expectedCounts: readonly number[] = [
            500, 200, 150, 60, 20, 20, 30, 20,
        ];
        const allowedDeviations: readonly number[] = [
            35, 30, 25, 16, 10, 10, 12, 10,
        ];
        for (const [
            index,
            relationship,
        ] of firstSnapshot.relationships.entries()) {
            const expectedCount: number | undefined = expectedCounts[index];
            const allowedDeviation: number | undefined =
                allowedDeviations[index];
            expect(expectedCount).toBeDefined();
            expect(allowedDeviation).toBeDefined();
            expect(
                Math.abs(relationship.requestedTrips - (expectedCount ?? 0)),
            ).toBeLessThan(allowedDeviation ?? 0);
        }
    });

    it('reports the requested distribution before and after live weight updates', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);
        const firstSession: ScenarioTrafficDemandSession =
            createNorthVillageSession(network, graph);
        const secondSession: ScenarioTrafficDemandSession =
            createNorthVillageSession(network, graph);
        const simulation = new VehicleSimulation(graph);
        const generator = createGenerator(graph);
        const secondSimulation = new VehicleSimulation(graph);
        const secondGenerator = createGenerator(graph);

        for (let interval: number = 0; interval < 1000; interval += 1) {
            firstSession.advance(1, simulation, generator);
            secondSession.advance(1, secondSimulation, secondGenerator);
        }

        const before = firstSession.getSnapshot();
        expect(before.requestedTrips).toBe(1000);
        expect(
            before.relationships.map(
                (relationship) => relationship.requestedTrips,
            ),
        ).toEqual([487, 211, 145, 70, 23, 24, 27, 13]);
        const measuredBeforePercentages: number[] = before.relationships.map(
            (relationship) =>
                (relationship.requestedTrips / before.requestedTrips) * 100,
        );
        const expectedDefaultPercentages: readonly number[] = [
            50, 20, 15, 6, 2, 2, 3, 2,
        ];
        measuredBeforePercentages.forEach((percentage, index) => {
            expect(
                Math.abs(
                    percentage -
                        (expectedDefaultPercentages[index] ?? percentage),
                ),
            ).toBeLessThan(5);
        });

        const updatedWeights = Object.fromEntries(
            NORTH_VILLAGE.trafficRelationships.map((relationship) => [
                relationship.id,
                relationship.id === 'residential-to-employment' ? 100 : 0,
            ]),
        );
        firstSession.updateWeights(updatedWeights);
        secondSession.updateWeights(updatedWeights);

        for (let interval: number = 0; interval < 1000; interval += 1) {
            firstSession.advance(1, simulation, generator);
            secondSession.advance(1, secondSimulation, secondGenerator);
        }

        const after = firstSession.getSnapshot();
        expect(secondSession.getSnapshot()).toEqual(after);
        expect(after.requestedTrips).toBe(2000);
        expect(
            after.relationships.map(
                (relationship) =>
                    relationship.requestedTrips -
                    (before.relationships.find(
                        (previous) =>
                            previous.relationshipId ===
                            relationship.relationshipId,
                    )?.requestedTrips ?? 0),
            ),
        ).toEqual([1000, 0, 0, 0, 0, 0, 0, 0]);
        expect(
            after.relationships.map((relationship) => {
                const requestedIncrease: number =
                    relationship.requestedTrips -
                    (before.relationships.find(
                        (previous) =>
                            previous.relationshipId ===
                            relationship.relationshipId,
                    )?.requestedTrips ?? 0);
                return Number(((requestedIncrease / 1000) * 100).toFixed(1));
            }),
        ).toEqual([100, 0, 0, 0, 0, 0, 0, 0]);
    });

    it('keeps active and pending trips and accounting intact when weights change', () => {
        const network: RoadNetwork = createStraightNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const relationships: readonly ScenarioTrafficRelationship[] = [
            {
                destinationLocationId: 'destination',
                id: 'origin-to-destination',
                kind: 'primary-commute',
                originLocationId: 'origin',
                weight: 100,
            },
        ];
        const session = createSession(
            network,
            graph,
            [
                createLocation('origin', 'origin-road', 'origin'),
                createLocation(
                    'destination',
                    'destination-road',
                    'destination',
                ),
            ],
            relationships,
            4,
        );
        const generator = createGenerator(graph);
        const simulation = new VehicleSimulation(graph);

        const first = session.advance(1, simulation, generator);
        session.advance(1, simulation, generator);
        const beforeUpdate = session.getSnapshot();
        session.updateWeights({ 'origin-to-destination': 0 });
        session.advance(1, simulation, generator);

        expect(first.vehicle?.id).toBe('scenario-trip-1');
        expect(simulation.getVehicle('scenario-trip-1')?.movementState).toBe(
            'running',
        );
        expect(beforeUpdate.requestedTrips).toBe(2);
        expect(beforeUpdate.pendingTrips).toBe(1);
        expect(session.getSnapshot()).toMatchObject({
            pendingTrips: 1,
            requestedTrips: 2,
            spawnedTrips: 1,
        });

        session.updateWeights({ 'origin-to-destination': 100 });
        advanceSimulation(simulation, 30);
        session.updateCompletedTrips(simulation);
        const next = session.advance(1, simulation, generator);
        expect(next.vehicle?.id).toBe('scenario-trip-2');
        expect(session.getSnapshot()).toMatchObject({
            completedTrips: 1,
            requestedTrips: 3,
            spawnedTrips: 2,
        });
    });

    it('does not request new trips when every relationship weight is zero', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);
        const session = createNorthVillageSession(network, graph);
        session.updateWeights(
            Object.fromEntries(
                NORTH_VILLAGE.trafficRelationships.map((relationship) => [
                    relationship.id,
                    0,
                ]),
            ),
        );

        for (let interval: number = 0; interval < 20; interval += 1) {
            session.advance(
                1,
                new VehicleSimulation(graph),
                createGenerator(graph),
            );
        }

        expect(session.getSnapshot().requestedTrips).toBe(0);
        expect(session.getSnapshot().pendingTrips).toBe(0);
    });

    it('assigns each requested trip to its configured semantic relationship', () => {
        const network: RoadNetwork = createStraightNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const origin: ScenarioTrafficLocation = createLocation(
            'origin',
            'origin-road',
            'origin',
        );
        const destination: ScenarioTrafficLocation = createLocation(
            'destination',
            'destination-road',
            'destination',
        );
        const relationship: ScenarioTrafficRelationship = {
            destinationLocationId: 'destination',
            id: 'origin-to-destination',
            kind: 'primary-commute',
            originLocationId: 'origin',
            weight: 100,
        };
        const session: ScenarioTrafficDemandSession = createSession(
            network,
            graph,
            [origin, destination],
            [relationship],
        );
        const generator: AutomaticTrafficGenerator = createGenerator(graph);
        const simulation: VehicleSimulation = new VehicleSimulation(graph);

        const result = session.advance(1, simulation, generator);
        const snapshot = session.getSnapshot();

        expect(result.reason).toBe('spawned');
        expect(result.vehicle?.id).toBe('scenario-trip-1');
        expect(snapshot.relationships).toEqual([
            expect.objectContaining({
                relationshipId: 'origin-to-destination',
                requestedTrips: 1,
                spawnedTrips: 1,
            }),
        ]);
        expect(result.vehicle?.path?.id).toContain('origin-road');
    });

    it('cycles deterministically through multiple residential access routes', () => {
        const network: RoadNetwork = createMultiAccessNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const residential: ScenarioTrafficLocation = {
            accessPoints: [
                { nodeId: 'north-origin', segmentId: 'north-access' },
                { nodeId: 'south-origin', segmentId: 'south-access' },
            ],
            capabilities: { canArrive: true, canDepart: true },
            displayName: 'Residential area',
            id: 'residential',
            type: 'residential',
        };
        const employment: ScenarioTrafficLocation = {
            accessPoints: [
                {
                    nodeId: 'employment-north',
                    segmentId: 'employment-north-access',
                },
                {
                    nodeId: 'employment-south',
                    segmentId: 'employment-south-access',
                },
            ],
            capabilities: { canArrive: true, canDepart: true },
            displayName: 'Employment area',
            id: 'employment',
            type: 'employment',
        };
        const routeResolution = resolveScenarioTrafficRoute(
            network,
            graph,
            [residential, employment],
            residential.id,
            employment.id,
        );
        if (routeResolution.status !== 'available') {
            throw new Error('Expected residential commute route options.');
        }
        expect(
            new Set(
                routeResolution.alternatives.map(
                    (route) =>
                        graph.lanes.find(
                            (lane) => lane.id === route.start.laneId,
                        )?.segmentId,
                ),
            ),
        ).toEqual(new Set(['north-access', 'south-access']));
        expect(
            new Set(
                routeResolution.alternatives.map(
                    (route) =>
                        graph.lanes.find(
                            (lane) => lane.id === route.destination.laneId,
                        )?.segmentId,
                ),
            ),
        ).toEqual(
            new Set(['employment-north-access', 'employment-south-access']),
        );
        const relationship: ScenarioTrafficRelationship = {
            destinationLocationId: employment.id,
            id: 'residential-to-employment-only',
            kind: 'primary-commute',
            originLocationId: residential.id,
            weight: 100,
        };
        const session: ScenarioTrafficDemandSession = createSession(
            network,
            graph,
            [residential, employment],
            [relationship],
        );
        const generator: AutomaticTrafficGenerator = createGenerator(graph);
        const simulation: VehicleSimulation = new VehicleSimulation(graph);
        const departureSegments: Set<string> = new Set();
        const arrivalSegments: Set<string> = new Set();

        for (let tripNumber: number = 1; tripNumber <= 4; tripNumber += 1) {
            const result = session.advance(1, simulation, generator);
            expect(result.reason).toBe('spawned');
            const startLaneId: string | undefined = result.vehicle?.path?.id;
            const startLane = graph.lanes.find(
                (lane) => lane.id === startLaneId,
            );
            if (startLane !== undefined) {
                departureSegments.add(startLane.segmentId);
            }

            advanceSimulation(simulation, 40);
            const completedVehicle = simulation.getVehicle(
                `scenario-trip-${tripNumber}`,
            );
            const completedLane = graph.lanes.find(
                (lane) => lane.id === completedVehicle?.path?.id,
            );
            if (completedLane !== undefined) {
                arrivalSegments.add(completedLane.segmentId);
            }
            session.updateCompletedTrips(simulation);
        }

        expect(departureSegments).toEqual(
            new Set(['north-access', 'south-access']),
        );
        expect(arrivalSegments).toEqual(
            new Set(['employment-north-access', 'employment-south-access']),
        );
        expect(session.getSnapshot().completedTrips).toBe(4);
    });

    it('retains blocked trips, rejects overflow explicitly, and keeps IDs unique', () => {
        const network: RoadNetwork = createStraightNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const locations: readonly ScenarioTrafficLocation[] = [
            createLocation('origin', 'origin-road', 'origin'),
            createLocation('destination', 'destination-road', 'destination'),
        ];
        const relationships: readonly ScenarioTrafficRelationship[] = [
            {
                destinationLocationId: 'destination',
                id: 'origin-to-destination',
                kind: 'primary-commute',
                originLocationId: 'origin',
                weight: 100,
            },
        ];
        const session: ScenarioTrafficDemandSession = createSession(
            network,
            graph,
            locations,
            relationships,
            2,
        );
        const generator: AutomaticTrafficGenerator = createGenerator(graph);
        const simulation: VehicleSimulation = new VehicleSimulation(graph);
        const blockingVehicle = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: DEMAND_FIXED_STEP_SECONDS,
        }).selectRoute();
        if (blockingVehicle === null) {
            throw new Error('Expected a blocker route.');
        }
        const blocker = simulation.spawn('blocker', {
            destination: blockingVehicle.destination,
            start: blockingVehicle.start,
            steps: blockingVehicle.steps,
        });
        expect(blocker).not.toBeNull();

        session.advance(1, simulation, generator);
        session.advance(1, simulation, generator);
        session.advance(1, simulation, generator);

        const snapshot = session.getSnapshot();
        expect(snapshot.requestedTrips).toBe(3);
        expect(snapshot.pendingTrips).toBe(2);
        expect(snapshot.pendingLimitRejectedTrips).toBe(1);
        expect(snapshot.blockedSpawnAttempts).toBeGreaterThanOrEqual(2);
        expect(snapshot.relationships[0]?.spawnedTrips).toBe(0);
    });

    it('keeps unavailable trips pending and serves them after connectivity returns', () => {
        const disconnectedNetwork: RoadNetwork = createDisconnectedNetwork();
        const disconnectedGraph: LaneGraph =
            buildLaneGraph(disconnectedNetwork);
        const locations: readonly ScenarioTrafficLocation[] = [
            createLocation('origin', 'origin-road', 'origin'),
            createLocation('destination', 'destination-road', 'destination'),
        ];
        const relationships: readonly ScenarioTrafficRelationship[] = [
            {
                destinationLocationId: 'destination',
                id: 'origin-to-destination',
                kind: 'primary-commute',
                originLocationId: 'origin',
                weight: 100,
            },
        ];
        const session: ScenarioTrafficDemandSession = createSession(
            disconnectedNetwork,
            disconnectedGraph,
            locations,
            relationships,
        );
        const generator: AutomaticTrafficGenerator =
            createGenerator(disconnectedGraph);
        const simulation: VehicleSimulation = new VehicleSimulation(
            disconnectedGraph,
        );

        expect(session.advance(1, simulation, generator).reason).toBe(
            'no-valid-route',
        );
        expect(session.getSnapshot()).toMatchObject({
            pendingTrips: 1,
            relationships: [
                {
                    pendingTrips: 1,
                    unavailableRouteAttempts: 1,
                },
            ],
        });

        const reconnectedNetwork: RoadNetwork = createReconnectedNetwork();
        const reconnectedGraph: LaneGraph = buildLaneGraph(reconnectedNetwork);
        session.updateNetwork(reconnectedNetwork, reconnectedGraph);
        const reconnectedSimulation: VehicleSimulation =
            simulation.reconcileLaneGraph(reconnectedGraph, {});

        const result = session.advance(1, reconnectedSimulation, generator);
        expect(result.reason).toBe('spawned');
        expect(result.vehicle?.id).toBe('scenario-trip-1');
        expect(session.getSnapshot()).toMatchObject({
            pendingTrips: 1,
            relationships: [
                {
                    pendingTrips: 1,
                    spawnedTrips: 1,
                },
            ],
        });
    });

    it('serves reachable origins even when earlier demand is unreachable', () => {
        const network: RoadNetwork = createPartiallyConnectedNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const locations: readonly ScenarioTrafficLocation[] = [
            createLocation(
                'unreachable-origin',
                'isolated-origin-road',
                'unreachable-origin',
            ),
            createLocation(
                'reachable-origin',
                'reachable-origin-road',
                'reachable-origin',
            ),
            createLocation('destination', 'destination-road', 'destination'),
        ];
        const relationships: readonly ScenarioTrafficRelationship[] = [
            {
                destinationLocationId: 'destination',
                id: 'unreachable-demand',
                kind: 'primary-commute',
                originLocationId: 'unreachable-origin',
                weight: 50,
            },
            {
                destinationLocationId: 'destination',
                id: 'reachable-demand',
                kind: 'primary-commute',
                originLocationId: 'reachable-origin',
                weight: 50,
            },
        ];
        const session: ScenarioTrafficDemandSession = createSession(
            network,
            graph,
            locations,
            relationships,
        );
        const generator: AutomaticTrafficGenerator = createGenerator(graph);
        const simulation: VehicleSimulation = new VehicleSimulation(graph);

        for (let interval: number = 0; interval < 20; interval += 1) {
            session.advance(1, simulation, generator);
        }

        const snapshot = session.getSnapshot();
        expect(snapshot.relationships).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    relationshipId: 'unreachable-demand',
                    unavailableRouteAttempts: expect.any(Number),
                }),
                expect.objectContaining({
                    relationshipId: 'reachable-demand',
                    spawnedTrips: 1,
                }),
            ]),
        );
        expect(
            snapshot.relationships.find(
                (relationship) =>
                    relationship.relationshipId === 'unreachable-demand',
            )?.unavailableRouteAttempts,
        ).toBeGreaterThan(0);
    });

    it('completes finite trips at their requested destination access', () => {
        const network: RoadNetwork = createStraightNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const locations: readonly ScenarioTrafficLocation[] = [
            createLocation('origin', 'origin-road', 'origin'),
            createLocation('destination', 'destination-road', 'destination'),
        ];
        const relationships: readonly ScenarioTrafficRelationship[] = [
            {
                destinationLocationId: 'destination',
                id: 'origin-to-destination',
                kind: 'primary-commute',
                originLocationId: 'origin',
                weight: 100,
            },
        ];
        const session: ScenarioTrafficDemandSession = createSession(
            network,
            graph,
            locations,
            relationships,
        );
        const generator: AutomaticTrafficGenerator = createGenerator(graph);
        const simulation: VehicleSimulation = new VehicleSimulation(graph);

        const result = session.advance(1, simulation, generator);
        expect(result.vehicle?.path?.id).toContain('origin-road');
        advanceSimulation(simulation, 30);
        session.updateCompletedTrips(simulation);

        expect(simulation.getVehicle('scenario-trip-1')?.movementState).toBe(
            'completed',
        );
        expect(session.getSnapshot()).toMatchObject({
            completedTrips: 1,
            spawnedTrips: 1,
            relationships: [
                {
                    completedTrips: 1,
                    relationshipId: 'origin-to-destination',
                },
            ],
        });
    });

    it('does not count a vehicle completed at an unrelated exit', () => {
        const network: RoadNetwork = createStraightNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const session = createSession(
            network,
            graph,
            [
                createLocation('origin', 'origin-road', 'origin'),
                createLocation(
                    'destination',
                    'destination-road',
                    'destination',
                ),
            ],
            [
                {
                    destinationLocationId: 'destination',
                    id: 'origin-to-destination',
                    kind: 'primary-commute',
                    originLocationId: 'origin',
                    weight: 100,
                },
            ],
        );
        const simulation = new VehicleSimulation(graph);
        session.advance(1, simulation, createGenerator(graph));
        advanceSimulation(simulation, 30);
        const completed = simulation.getVehicle('scenario-trip-1');
        expect(completed?.movementState).toBe('completed');
        const completedVehicles = Reflect.get(
            simulation,
            'completedVehicles',
        ) as Map<string, NonNullable<typeof completed>>;
        if (completed === null) throw new Error('Expected completed vehicle.');
        completedVehicles.set(completed.id, {
            ...completed,
            path: { id: 'origin-road:backward:0', kind: 'lane' },
        });

        session.updateCompletedTrips(simulation);

        expect(session.getSnapshot().completedTrips).toBe(0);
    });

    it('does not count completion before the destination access endpoint', () => {
        const network: RoadNetwork = createStraightNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const session = createSession(
            network,
            graph,
            [
                createLocation('origin', 'origin-road', 'origin'),
                createLocation(
                    'destination',
                    'destination-road',
                    'destination',
                ),
            ],
            [
                {
                    destinationLocationId: 'destination',
                    id: 'origin-to-destination',
                    kind: 'primary-commute',
                    originLocationId: 'origin',
                    weight: 100,
                },
            ],
        );
        const simulation = new VehicleSimulation(graph);
        session.advance(1, simulation, createGenerator(graph));
        advanceSimulation(simulation, 30);
        const completed = simulation.getVehicle('scenario-trip-1');
        expect(completed?.movementState).toBe('completed');
        if (completed === null || completed.position === null) {
            throw new Error('Expected completed vehicle position.');
        }
        const completedVehicles = Reflect.get(
            simulation,
            'completedVehicles',
        ) as Map<string, NonNullable<typeof completed>>;
        completedVehicles.set(completed.id, {
            ...completed,
            position: { x: completed.position.x - 1, z: completed.position.z },
        });

        session.updateCompletedTrips(simulation);

        expect(session.getSnapshot().completedTrips).toBe(0);
    });

    it('applies intensity changes through the shared generator cadence', () => {
        const network: RoadNetwork = createStraightNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const session: ScenarioTrafficDemandSession = createSession(
            network,
            graph,
            [
                createLocation('origin', 'origin-road', 'origin'),
                createLocation(
                    'destination',
                    'destination-road',
                    'destination',
                ),
            ],
            [
                {
                    destinationLocationId: 'destination',
                    id: 'origin-to-destination',
                    kind: 'primary-commute',
                    originLocationId: 'origin',
                    weight: 100,
                },
            ],
        );
        const generator: AutomaticTrafficGenerator = createGenerator(graph, 5);
        const simulation: VehicleSimulation = new VehicleSimulation(graph);

        session.advance(2, simulation, generator);
        expect(session.getSnapshot().requestedTrips).toBe(0);
        generator.setSpawnIntervalSeconds(1);
        session.advance(1, simulation, generator);

        expect(session.getSnapshot().requestedTrips).toBe(1);
    });

    it('restarts request IDs, weighted selection, and accounting from the seed', () => {
        const network: RoadNetwork = createStraightNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const locations: readonly ScenarioTrafficLocation[] = [
            createLocation('origin', 'origin-road', 'origin'),
            createLocation('destination', 'destination-road', 'destination'),
        ];
        const relationships: readonly ScenarioTrafficRelationship[] = [
            {
                destinationLocationId: 'destination',
                id: 'origin-to-destination',
                kind: 'primary-commute',
                originLocationId: 'origin',
                weight: 100,
            },
        ];
        const session: ScenarioTrafficDemandSession = createSession(
            network,
            graph,
            locations,
            relationships,
        );
        const generator: AutomaticTrafficGenerator = createGenerator(graph);
        const simulation: VehicleSimulation = new VehicleSimulation(graph);

        const firstResult = session.advance(1, simulation, generator);
        session.reset();
        generator.reset();
        simulation.reset();
        const restartedResult = session.advance(1, simulation, generator);

        expect(firstResult.vehicle?.id).toBe('scenario-trip-1');
        expect(restartedResult.vehicle?.id).toBe('scenario-trip-1');
        expect(session.getSnapshot().requestedTrips).toBe(1);
        expect(session.getSnapshot().spawnedTrips).toBe(1);
    });
});

function createNorthVillageSession(
    network: RoadNetwork,
    graph: LaneGraph,
): ScenarioTrafficDemandSession {
    return createSession(
        network,
        graph,
        NORTH_VILLAGE.trafficLocations,
        NORTH_VILLAGE.trafficRelationships,
        1,
        NORTH_VILLAGE.trafficDemand.seed,
    );
}

function createSession(
    network: RoadNetwork,
    graph: LaneGraph,
    locations: readonly ScenarioTrafficLocation[],
    relationships: readonly ScenarioTrafficRelationship[],
    maximumPendingTrips: number = 64,
    seed: number = 0x0212b,
): ScenarioTrafficDemandSession {
    return new ScenarioTrafficDemandSession(network, graph, {
        locations,
        maximumPendingTrips,
        relationships,
        seed,
    });
}

function createGenerator(
    graph: LaneGraph,
    spawnIntervalSeconds: number = DEMAND_INTERVAL_SECONDS,
): AutomaticTrafficGenerator {
    return new AutomaticTrafficGenerator(graph, {
        fixedStepSeconds: DEMAND_FIXED_STEP_SECONDS,
        maximumActiveVehicleCount: 1,
        seed: 11,
        spawnIntervalSeconds,
    });
}

function createStraightNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'origin', point: { x: 0, z: 0 } },
            { id: 'center', point: { x: 10, z: 0 } },
            { id: 'destination', point: { x: 20, z: 0 } },
        ],
        segments: [
            createSegment('origin-road', 'origin', 'center'),
            createSegment('destination-road', 'center', 'destination'),
        ],
    };
}

function createMultiAccessNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'north-origin', point: { x: 0, z: -8 } },
            { id: 'south-origin', point: { x: 0, z: 8 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'employment-north', point: { x: 12, z: -6 } },
            { id: 'employment-south', point: { x: 12, z: 6 } },
        ],
        segments: [
            createSegment('north-access', 'north-origin', 'center'),
            createSegment('south-access', 'south-origin', 'center'),
            createSegment(
                'employment-north-access',
                'center',
                'employment-north',
            ),
            createSegment(
                'employment-south-access',
                'center',
                'employment-south',
            ),
        ],
    };
}

function createPartiallyConnectedNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'unreachable-origin', point: { x: 0, z: 0 } },
            { id: 'isolated-inner', point: { x: 10, z: 0 } },
            { id: 'reachable-origin', point: { x: 0, z: 10 } },
            { id: 'center', point: { x: 10, z: 10 } },
            { id: 'destination', point: { x: 20, z: 10 } },
        ],
        segments: [
            createSegment(
                'isolated-origin-road',
                'unreachable-origin',
                'isolated-inner',
            ),
            createSegment(
                'reachable-origin-road',
                'reachable-origin',
                'center',
            ),
            createSegment('destination-road', 'center', 'destination'),
        ],
    };
}

function createDisconnectedNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'origin', point: { x: 0, z: 0 } },
            { id: 'origin-inner', point: { x: 10, z: 0 } },
            { id: 'destination-inner', point: { x: 20, z: 0 } },
            { id: 'destination', point: { x: 30, z: 0 } },
        ],
        segments: [
            createSegment('origin-road', 'origin', 'origin-inner'),
            createSegment(
                'destination-road',
                'destination-inner',
                'destination',
            ),
        ],
    };
}

function createReconnectedNetwork(): RoadNetwork {
    const disconnectedNetwork: RoadNetwork = createDisconnectedNetwork();
    return {
        ...disconnectedNetwork,
        segments: [
            ...disconnectedNetwork.segments,
            createSegment('connector', 'origin-inner', 'destination-inner'),
        ],
    };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile = 'two-lane',
): RoadNetwork['segments'][number] {
    return { endNodeId, id, profile, startNodeId };
}

function createLocation(
    id: string,
    segmentId: string,
    nodeId: string,
): ScenarioTrafficLocation {
    return {
        accessPoints: [{ nodeId, segmentId }],
        capabilities: { canArrive: true, canDepart: true },
        displayName: id,
        id,
        type: 'external-connection',
    };
}

function advanceSimulation(
    simulation: VehicleSimulation,
    elapsedSeconds: number,
): void {
    const stepSeconds: number = 1 / 60;
    const stepCount: number = Math.ceil(elapsedSeconds / stepSeconds);
    for (let step: number = 0; step < stepCount; step += 1) {
        simulation.advance(stepSeconds);
    }
}
