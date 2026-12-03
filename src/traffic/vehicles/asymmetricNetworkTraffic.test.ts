import { describe, expect, it } from 'vitest';
import {
    ASYMMETRIC_ROAD_PROFILES,
    connectRoad,
    createAngledFourWayNetwork,
    createAsymmetricTJunctionNetwork,
    createCurvedAsymmetricNetwork,
    createMixedFourWayNetwork,
    createStraightAsymmetricNetwork,
} from '#/roads/asymmetricNetwork.fixture';
import {
    getRoadProfileDescriptor,
    type AsymmetricRoadProfile,
    type RoadPoint,
} from '#/roads/model';
import { createRoadNetwork, type RoadNetwork } from '#/roads/network';
import {
    createRoadRenderLayout,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import { isVehiclePathWithinPavement } from '#/roads/roadPavement';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { createConnectionCoverageRoutes } from '#/traffic/routing/coverageRoutes';
import type { CalculatedRoute } from '#/traffic/routing/model';
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
import { RoutePlanTrafficSession } from '#/traffic/vehicles/routePlanTrafficSession';
import {
    auditVehicleCollisionStep,
    createVehicleCollisionAudit,
    type VehicleCollisionAuditReport,
} from '#/traffic/vehicles/vehicleCollisionAudit';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';

const STEP_SECONDS: number = DEFAULT_FIXED_STEP_SECONDS;
const STATIONARY_DISTANCE: number = 0.01;
const SINGLE_ROUTE_SECONDS: number = 60;
const JUNCTION_RUN_SECONDS: number = 120;
const ROAD_RUN_SECONDS: number = 40;
const MAXIMUM_VEHICLE_SPEED: number = 4;
/** Simulation runs take longer when the test files run in parallel. */
const LONG_TEST_TIMEOUT_MILLISECONDS: number = 60_000;

function getLanes(graph: LaneGraph, segmentId: string): readonly Lane[] {
    return graph.lanes.filter((lane) => lane.segmentId === segmentId);
}

function getLaneLength(lane: Lane): number {
    let length: number = 0;

    for (let index: number = 1; index < lane.centerline.length; index += 1) {
        length += Math.hypot(
            lane.centerline[index].x - lane.centerline[index - 1].x,
            lane.centerline[index].z - lane.centerline[index - 1].z,
        );
    }

    return length;
}

/**
 * Drops the samples where a vehicle still overhangs the start of its first
 * lane or already overhangs the end of its last lane. A vehicle spawns with
 * its center at the start of a lane and leaves when its center reaches the end
 * of a lane, which is the same for every network.
 */
function trimEndOverhang(
    positions: readonly RoadPoint[],
    vehicleLength: number,
): readonly RoadPoint[] {
    const start: RoadPoint = positions[0];
    const end: RoadPoint = positions[positions.length - 1];
    const firstClearIndex: number = positions.findIndex(
        (position) =>
            Math.hypot(position.x - start.x, position.z - start.z) >=
            vehicleLength,
    );
    const clearPositions: readonly RoadPoint[] =
        firstClearIndex < 0 ? [] : positions.slice(firstClearIndex);
    let lastClearIndex: number = clearPositions.length - 1;

    while (
        lastClearIndex >= 0 &&
        Math.hypot(
            clearPositions[lastClearIndex].x - end.x,
            clearPositions[lastClearIndex].z - end.z,
        ) < vehicleLength
    ) {
        lastClearIndex -= 1;
    }

    return clearPositions.slice(0, lastClearIndex + 1);
}

interface TrafficRun {
    readonly audit: VehicleCollisionAuditReport;
    readonly completedVehicleCount: number;
    readonly deadlockedVehicleIds: readonly string[];
    readonly maximumJump: number;
    readonly positionsByVehicleId: ReadonlyMap<string, readonly RoadPoint[]>;
    readonly seenVehicles: ReadonlyMap<string, Vehicle>;
    readonly traversedConnectionIds: ReadonlySet<string>;
    readonly traversedLaneIds: ReadonlySet<string>;
}

/**
 * Runs the coverage route plan of a production road network.
 */
function runNetworkTraffic(network: RoadNetwork, seconds: number): TrafficRun {
    const graph: LaneGraph = buildLaneGraph(network);
    const session: RoutePlanTrafficSession = new RoutePlanTrafficSession(
        graph,
        createConnectionCoverageRoutes(graph),
        { fixedStepSeconds: STEP_SECONDS },
    );
    const positionsByVehicleId: Map<string, RoadPoint[]> = new Map();
    const seenVehicles: Map<string, Vehicle> = new Map();
    const traversedConnectionIds: Set<string> = new Set();
    const traversedLaneIds: Set<string> = new Set();
    let audit: VehicleCollisionAuditReport = createVehicleCollisionAudit();
    let maximumJump: number = 0;
    const stepCount: number = Math.round(seconds / STEP_SECONDS);

    session.start();

    for (let step: number = 0; step < stepCount; step += 1) {
        session.advance(STEP_SECONDS);
        const vehicles: readonly Vehicle[] = session.getVehicles();

        audit = auditVehicleCollisionStep(audit, vehicles, step);

        for (const vehicle of vehicles) {
            if (vehicle.position === null || vehicle.path === null) {
                continue;
            }

            seenVehicles.set(vehicle.id, vehicle);

            const positions: RoadPoint[] =
                positionsByVehicleId.get(vehicle.id) ?? [];
            const previous: RoadPoint | undefined = positions.at(-1);
            const distance: number =
                previous === undefined
                    ? 0
                    : Math.hypot(
                          vehicle.position.x - previous.x,
                          vehicle.position.z - previous.z,
                      );

            maximumJump = Math.max(maximumJump, distance);

            // A waiting vehicle repeats its position, which has no heading.
            if (previous === undefined || distance > STATIONARY_DISTANCE) {
                positions.push(vehicle.position);
            }

            positionsByVehicleId.set(vehicle.id, positions);

            if (vehicle.path.kind === 'connection') {
                traversedConnectionIds.add(vehicle.path.id);
            } else {
                traversedLaneIds.add(vehicle.path.id);
            }
        }
    }

    return {
        audit,
        completedVehicleCount: session.getCompletedVehicleCount(),
        deadlockedVehicleIds: session.getSimulation().getTrafficDiagnostics()
            .deadlockedVehicleIds,
        maximumJump,
        positionsByVehicleId,
        seenVehicles,
        traversedConnectionIds,
        traversedLaneIds,
    };
}

describe('physical lanes of asymmetric road networks', () => {
    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'creates the lanes of a straight %s road in both orientations',
        (profile) => {
            const descriptor = getRoadProfileDescriptor(profile);

            for (const isReversed of [false, true]) {
                const graph: LaneGraph = buildLaneGraph(
                    createStraightAsymmetricNetwork(profile, isReversed),
                );
                const lanes: readonly Lane[] = getLanes(graph, 'segment-1');
                const forwardLanes: readonly Lane[] = lanes.filter(
                    (lane) => lane.direction === 'forward',
                );
                const backwardLanes: readonly Lane[] = lanes.filter(
                    (lane) => lane.direction === 'backward',
                );

                // The profile belongs to the segment, so its lane counts do
                // not change when the segment runs the other way.
                expect(forwardLanes).toHaveLength(descriptor.forwardLaneCount);
                expect(backwardLanes).toHaveLength(
                    descriptor.backwardLaneCount,
                );
                expect(
                    lanes.every((lane) => lane.roadProfile === profile),
                ).toBe(true);
                expect(lanes.map((lane) => lane.id).sort()).toEqual(
                    [
                        ...forwardLanes.map(
                            (_lane, index) => `segment-1:forward:${index}`,
                        ),
                        ...backwardLanes.map(
                            (_lane, index) => `segment-1:backward:${index}`,
                        ),
                    ].sort(),
                );
            }
        },
    );

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'puts the extra forward lanes of a reversed %s road on the correct side of the world',
        (profile) => {
            const descriptor = getRoadProfileDescriptor(profile);
            const forward: Lane = getLanes(
                buildLaneGraph(createStraightAsymmetricNetwork(profile)),
                'segment-1',
            ).find((lane) => lane.direction === 'forward')!;
            const reversedForward: Lane = getLanes(
                buildLaneGraph(createStraightAsymmetricNetwork(profile, true)),
                'segment-1',
            ).find((lane) => lane.direction === 'forward')!;

            // West to east drives toward positive x on the positive z side.
            expect(forward.centerline[0].x).toBeLessThan(
                forward.centerline.at(-1)!.x,
            );
            expect(forward.centerline[0].z).toBeCloseTo(
                descriptor.forwardLaneCenterOffsets[0],
                6,
            );
            // East to west drives toward negative x on the negative z side.
            expect(reversedForward.centerline[0].x).toBeGreaterThan(
                reversedForward.centerline.at(-1)!.x,
            );
            expect(reversedForward.centerline[0].z).toBeCloseTo(
                -descriptor.forwardLaneCenterOffsets[0],
                6,
            );
        },
    );

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'creates every lane of a curved %s road along its curve',
        (profile) => {
            const descriptor = getRoadProfileDescriptor(profile);
            const lanes: readonly Lane[] = getLanes(
                buildLaneGraph(createCurvedAsymmetricNetwork(profile)),
                'segment-1',
            );

            expect(lanes).toHaveLength(descriptor.totalLaneCount);

            for (const lane of lanes) {
                expect(lane.centerline.length).toBeGreaterThan(2);
                // The chord of the curve is 20 m and an inner lane is shorter.
                expect(getLaneLength(lane)).toBeGreaterThan(18);
            }
        },
    );
});

describe('lane connections of asymmetric road networks', () => {
    it.each([
        ['T-junction', createAsymmetricTJunctionNetwork(), 11, 6],
        ['mixed four-way intersection', createMixedFourWayNetwork(), 14, 12],
        ['angled four-way intersection', createAngledFourWayNetwork(), 16, 16],
    ] as const)(
        'validates every effective connection of the %s',
        (_name, network, laneCount, connectionCount) => {
            const graph: LaneGraph = buildLaneGraph(network);

            expect(graph.lanes).toHaveLength(laneCount);
            expect(graph.connections).toHaveLength(connectionCount);
            expect(graph.trajectories).toHaveLength(connectionCount);
            expect(graph.trajectoryIssues).toEqual([]);
            expect(
                graph.connections.every((connection) =>
                    graph.trajectories.some(
                        (trajectory) =>
                            trajectory.connectionId === connection.id,
                    ),
                ),
            ).toBe(true);
        },
    );

    it('connects lanes of unequal lane counts and of both asymmetric orientations', () => {
        const graph: LaneGraph = buildLaneGraph(createMixedFourWayNetwork());
        const movements: Set<string> = new Set(
            graph.connections.map((connection) => connection.movement),
        );
        const profiles: Set<string> = new Set(
            graph.lanes.map((lane) => lane.roadProfile),
        );

        expect(movements).toEqual(new Set(['left', 'right', 'straight']));
        expect(profiles).toEqual(
            new Set([
                'asymmetric-1-forward-2-backward',
                'asymmetric-2-forward-3-backward',
                'four-lane',
                'one-way-two-lane',
            ]),
        );
    });

    it('keeps the lane and connection identifiers of the network stable', () => {
        const first: LaneGraph = buildLaneGraph(createMixedFourWayNetwork());
        const second: LaneGraph = buildLaneGraph(createMixedFourWayNetwork());

        expect(second.lanes.map((lane) => lane.id)).toEqual(
            first.lanes.map((lane) => lane.id),
        );
        expect(second.connections.map((connection) => connection.id)).toEqual(
            first.connections.map((connection) => connection.id),
        );
    });
});

describe('vehicles on asymmetric production road networks', () => {
    const networks: readonly (readonly [string, RoadNetwork, number])[] = [
        ...ASYMMETRIC_ROAD_PROFILES.map(
            (profile: AsymmetricRoadProfile) =>
                [
                    `straight ${profile}`,
                    createStraightAsymmetricNetwork(profile),
                    ROAD_RUN_SECONDS,
                ] as const,
        ),
        ...ASYMMETRIC_ROAD_PROFILES.map(
            (profile: AsymmetricRoadProfile) =>
                [
                    `curved ${profile}`,
                    createCurvedAsymmetricNetwork(profile),
                    ROAD_RUN_SECONDS,
                ] as const,
        ),
        [
            'reversed straight asymmetric-1-forward-2-backward',
            createStraightAsymmetricNetwork(
                'asymmetric-1-forward-2-backward',
                true,
            ),
            ROAD_RUN_SECONDS,
        ],
        [
            'T-junction',
            createAsymmetricTJunctionNetwork(),
            JUNCTION_RUN_SECONDS,
        ],
        [
            'mixed four-way intersection',
            createMixedFourWayNetwork(),
            JUNCTION_RUN_SECONDS,
        ],
        [
            'angled four-way intersection',
            createAngledFourWayNetwork(),
            JUNCTION_RUN_SECONDS,
        ],
    ];

    it.each(networks)(
        'drives every lane and connection of the %s without a collision and stays on the pavement',
        (_name, network, seconds) => {
            const graph: LaneGraph = buildLaneGraph(network);
            const layout: RoadRenderLayout = createRoadRenderLayout(network);
            const run: TrafficRun = runNetworkTraffic(network, seconds);

            expect(run.audit.physicalOverlapCount).toBe(0);
            expect(run.deadlockedVehicleIds).toEqual([]);
            expect(run.completedVehicleCount).toBeGreaterThan(0);
            expect(run.traversedLaneIds).toEqual(
                new Set(graph.lanes.map((lane) => lane.id)),
            );
            expect(run.traversedConnectionIds).toEqual(
                new Set(
                    graph.trajectories.map(
                        (trajectory) => trajectory.connectionId,
                    ),
                ),
            );
            // Vehicles are never teleported between two fixed steps.
            expect(run.maximumJump).toBeLessThanOrEqual(
                MAXIMUM_VEHICLE_SPEED * STEP_SECONDS,
            );

            expect(run.positionsByVehicleId.size).toBeGreaterThan(0);

            for (const [vehicleId, positions] of run.positionsByVehicleId) {
                const vehicle: Vehicle = run.seenVehicles.get(vehicleId)!;
                const bodyPositions: readonly RoadPoint[] = trimEndOverhang(
                    positions,
                    vehicle.length,
                );

                if (bodyPositions.length < 2) {
                    continue;
                }

                expect(
                    isVehiclePathWithinPavement(
                        layout,
                        bodyPositions,
                        vehicle.length,
                        vehicle.width,
                    ),
                ).toBe(true);
            }
        },
        LONG_TEST_TIMEOUT_MILLISECONDS,
    );

    it.each([
        ['T-junction', createAsymmetricTJunctionNetwork()],
        ['mixed four-way intersection', createMixedFourWayNetwork()],
        ['angled four-way intersection', createAngledFourWayNetwork()],
    ] as const)(
        'completes the route of every connection alone on the %s',
        (_name, network) => {
            const graph: LaneGraph = buildLaneGraph(network);
            const routes: readonly CalculatedRoute[] =
                createConnectionCoverageRoutes(graph);
            const connectionRoutes: readonly CalculatedRoute[] = routes.filter(
                (route) =>
                    route.steps.some((step) => step.kind === 'connection'),
            );

            expect(connectionRoutes).toHaveLength(graph.connections.length);

            for (const route of connectionRoutes) {
                const simulation: VehicleSimulation = new VehicleSimulation(
                    graph,
                    null,
                    { fixedStepSeconds: STEP_SECONDS },
                );

                expect(
                    simulation.spawn(
                        'single',
                        createVehicleRouteSnapshot(route),
                    ),
                ).not.toBeNull();

                const stepCount: number = Math.round(
                    SINGLE_ROUTE_SECONDS / STEP_SECONDS,
                );

                for (let step: number = 0; step < stepCount; step += 1) {
                    simulation.advance(STEP_SECONDS);

                    if (simulation.getVehicles().length === 0) {
                        break;
                    }
                }

                expect(simulation.getVehicles()).toEqual([]);
                expect(simulation.getCompletedVehicleCount()).toBe(1);
            }
        },
        LONG_TEST_TIMEOUT_MILLISECONDS,
    );

    it(
        'keeps vehicles of balanced and one-way roads working next to asymmetric roads',
        () => {
            const run: TrafficRun = runNetworkTraffic(
                createMixedFourWayNetwork(),
                JUNCTION_RUN_SECONDS,
            );
            const graph: LaneGraph = buildLaneGraph(
                createMixedFourWayNetwork(),
            );
            const balancedLaneIds: ReadonlySet<string> = new Set(
                graph.lanes
                    .filter(
                        (lane) =>
                            lane.roadProfile === 'four-lane' ||
                            lane.roadProfile === 'one-way-two-lane',
                    )
                    .map((lane) => lane.id),
            );

            expect(
                [...balancedLaneIds].every((laneId) =>
                    run.traversedLaneIds.has(laneId),
                ),
            ).toBe(true);
        },
        LONG_TEST_TIMEOUT_MILLISECONDS,
    );

    it('routes nothing on a network without roads', () => {
        const graph: LaneGraph = buildLaneGraph(createRoadNetwork());

        expect(graph.lanes).toEqual([]);
        expect(createConnectionCoverageRoutes(graph)).toEqual([]);
    });

    it('keeps an isolated asymmetric road routable in both travel directions', () => {
        const network: RoadNetwork = connectRoad(
            createRoadNetwork(),
            { x: 0, z: 0 },
            { x: 12, z: 0 },
            'asymmetric-2-forward-3-backward',
        );
        const graph: LaneGraph = buildLaneGraph(network);
        const routes: readonly CalculatedRoute[] =
            createConnectionCoverageRoutes(graph);

        expect(routes).toHaveLength(5);
        expect(
            new Set(routes.map((route) => route.start.laneId.split(':')[1])),
        ).toEqual(new Set(['forward', 'backward']));
    });
});
