import { fromMilesPerHour } from '#/shared/speed';
import { describe, expect, it } from 'vitest';
import {
    createAsymmetricGeometryFixtures,
    type AsymmetricGeometryFixture,
} from '#/roads/asymmetricGeometryFixtures';
import { getRoadProfileDescriptor, type RoadPoint } from '#/roads/model';
import { isVehiclePathWithinPavement } from '#/roads/roadPavement';
import type {
    Lane,
    LaneConnection,
    LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { createConnectionCoverageRoutes } from '#/traffic/routing/coverageRoutes';
import type { CalculatedRoute } from '#/traffic/routing/model';
import {
    createAsymmetricFixtureTraffic,
    type AsymmetricFixtureTraffic,
} from '#/traffic/vehicles/asymmetricFixtureTraffic';
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
import type { RoutePlanTrafficSession } from '#/traffic/vehicles/routePlanTrafficSession';
import {
    auditVehicleCollisionStep,
    createVehicleCollisionAudit,
    type VehicleCollisionAuditReport,
} from '#/traffic/vehicles/vehicleCollisionAudit';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';

const STEP_SECONDS: number = DEFAULT_FIXED_STEP_SECONDS;
/** Time for the generator to spawn every route of the plan once, plus travel. */
const FULL_LAP_SECONDS: number = 200;
/** Largest centerline deviation of a vehicle on a lane or connection path. */
const PATH_DEVIATION_TOLERANCE: number = 0.05;
/** A coupe on the fastest road of the fixtures. */
const MAXIMUM_VEHICLE_SPEED: number = fromMilesPerHour(50);
const STATIONARY_DISTANCE: number = 0.01;
const JUMP_TOLERANCE_FACTOR: number = 1.5;
const MAXIMUM_SIMULTANEOUS_SECONDS: number = 90;
const JUNCTION_FIXTURE_IDS: readonly string[] = [
    'asymmetric-t-junction',
    'mixed-four-way',
    'angled-four-way',
];
const EXPECTED_CONNECTION_COUNTS: ReadonlyMap<string, number> = new Map([
    ['asymmetric-t-junction', 6],
    ['mixed-four-way', 12],
    ['angled-four-way', 16],
]);

const fixtures: readonly AsymmetricGeometryFixture[] =
    createAsymmetricGeometryFixtures();

interface TrafficRun {
    readonly audit: VehicleCollisionAuditReport;
    readonly maximumJump: number;
    readonly maximumPathDeviation: number;
    readonly positionsByVehicleId: ReadonlyMap<string, readonly RoadPoint[]>;
    readonly seenVehicles: ReadonlyMap<string, Vehicle>;
    readonly traversedConnectionIds: ReadonlySet<string>;
    readonly traversedLaneIds: ReadonlySet<string>;
}

function getDistanceToPolyline(
    point: RoadPoint,
    polyline: readonly RoadPoint[],
): number {
    let minimum: number = Number.POSITIVE_INFINITY;

    for (let index: number = 1; index < polyline.length; index += 1) {
        const start: RoadPoint = polyline[index - 1];
        const end: RoadPoint = polyline[index];
        const dx: number = end.x - start.x;
        const dz: number = end.z - start.z;
        const lengthSquared: number = dx * dx + dz * dz;
        const progress: number =
            lengthSquared === 0
                ? 0
                : Math.max(
                      0,
                      Math.min(
                          1,
                          ((point.x - start.x) * dx +
                              (point.z - start.z) * dz) /
                              lengthSquared,
                      ),
                  );

        minimum = Math.min(
            minimum,
            Math.hypot(
                point.x - (start.x + dx * progress),
                point.z - (start.z + dz * progress),
            ),
        );
    }

    return minimum;
}

/**
 * Advances a session with fixed steps and records vehicle behavior.
 */
function runSession(
    traffic: AsymmetricFixtureTraffic,
    seconds: number,
): TrafficRun {
    const { graph, session } = traffic;
    const centerlinesByPathKey: Map<string, readonly RoadPoint[]> = new Map([
        ...graph.lanes.map(
            (lane) => [`lane:${lane.id}`, lane.centerline] as const,
        ),
        ...graph.trajectories.map(
            (trajectory) =>
                [
                    `connection:${trajectory.connectionId}`,
                    trajectory.points,
                ] as const,
        ),
    ]);
    const positionsByVehicleId: Map<string, RoadPoint[]> = new Map();
    const seenVehicles: Map<string, Vehicle> = new Map();
    const traversedConnectionIds: Set<string> = new Set();
    const traversedLaneIds: Set<string> = new Set();
    let audit: VehicleCollisionAuditReport = createVehicleCollisionAudit();
    let maximumJump: number = 0;
    let maximumPathDeviation: number = 0;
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

            if (!seenVehicles.has(vehicle.id)) {
                seenVehicles.set(vehicle.id, vehicle);
            }

            const positions: RoadPoint[] =
                positionsByVehicleId.get(vehicle.id) ?? [];
            const previous: RoadPoint | undefined = positions.at(-1);

            if (previous !== undefined) {
                maximumJump = Math.max(
                    maximumJump,
                    Math.hypot(
                        vehicle.position.x - previous.x,
                        vehicle.position.z - previous.z,
                    ),
                );
            }

            // A waiting vehicle repeats its position, which has no heading.
            if (
                previous === undefined ||
                Math.hypot(
                    vehicle.position.x - previous.x,
                    vehicle.position.z - previous.z,
                ) > STATIONARY_DISTANCE
            ) {
                positions.push(vehicle.position);
            }

            positionsByVehicleId.set(vehicle.id, positions);

            if (vehicle.path.kind === 'connection') {
                traversedConnectionIds.add(vehicle.path.id);
            } else {
                traversedLaneIds.add(vehicle.path.id);
            }

            const centerline: readonly RoadPoint[] | undefined =
                centerlinesByPathKey.get(
                    `${vehicle.path.kind}:${vehicle.path.id}`,
                );

            if (centerline !== undefined) {
                maximumPathDeviation = Math.max(
                    maximumPathDeviation,
                    getDistanceToPolyline(vehicle.position, centerline),
                );
            }
        }
    }

    return {
        audit,
        maximumJump,
        maximumPathDeviation,
        positionsByVehicleId,
        seenVehicles,
        traversedConnectionIds,
        traversedLaneIds,
    };
}

/**
 * Drops the samples where a freshly spawned vehicle still overhangs the start
 * of its first lane, which is the same for every network.
 */
function trimSpawnOverhang(
    positions: readonly RoadPoint[],
    vehicleLength: number,
): readonly RoadPoint[] {
    const start: RoadPoint = positions[0];
    const firstClearIndex: number = positions.findIndex(
        (position) =>
            Math.hypot(position.x - start.x, position.z - start.z) >=
            vehicleLength,
    );

    return firstClearIndex < 0 ? [] : positions.slice(firstClearIndex);
}

function findFixtureOfSegment(segmentId: string): AsymmetricGeometryFixture {
    const fixture: AsymmetricGeometryFixture | undefined = fixtures.find(
        (candidate) =>
            candidate.sections.some((section) => section.id === segmentId),
    );

    if (fixture === undefined) {
        throw new Error(`Missing fixture for segment '${segmentId}'.`);
    }

    return fixture;
}

function getLane(graph: LaneGraph, laneId: string): Lane {
    const lane: Lane | undefined = graph.lanes.find(
        (candidate) => candidate.id === laneId,
    );

    if (lane === undefined) {
        throw new Error(`Missing lane '${laneId}'.`);
    }

    return lane;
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

describe('asymmetric fixture traffic', () => {
    const traffic: AsymmetricFixtureTraffic =
        createAsymmetricFixtureTraffic(fixtures);
    const run: TrafficRun = runSession(traffic, FULL_LAP_SECONDS);
    const session: RoutePlanTrafficSession = traffic.session;

    it('completes routes without losing a vehicle', () => {
        expect(session.getCompletedVehicleCount()).toBeGreaterThanOrEqual(
            traffic.routePlan.length,
        );
        expect(run.seenVehicles.size).toBe(
            session.getCompletedVehicleCount() +
                session.getActiveVehicleCount(),
        );
        expect(session.getActiveVehicleCount()).toBeLessThanOrEqual(12);
        expect(
            session.getSimulation().getTrafficDiagnostics()
                .deadlockedVehicleIds,
        ).toEqual([]);
    });

    it('drives through all 34 automatic connections', () => {
        const connectionIds: ReadonlySet<string> = new Set(
            traffic.graph.connections.map((connection) => connection.id),
        );

        expect(connectionIds.size).toBe(34);
        expect(run.traversedConnectionIds).toEqual(connectionIds);
    });

    it.each(JUNCTION_FIXTURE_IDS)(
        'drives through every automatic connection of %s',
        (fixtureId) => {
            const connections: readonly LaneConnection[] =
                traffic.graph.connections.filter((connection) =>
                    connection.nodeId.startsWith(fixtureId),
                );

            expect(connections).toHaveLength(
                EXPECTED_CONNECTION_COUNTS.get(fixtureId)!,
            );

            for (const connection of connections) {
                expect(run.traversedConnectionIds.has(connection.id)).toBe(
                    true,
                );
            }
        },
    );

    it('drives straight, left and right movements', () => {
        const movements: ReadonlySet<string> = new Set(
            traffic.graph.connections
                .filter((connection) =>
                    run.traversedConnectionIds.has(connection.id),
                )
                .map((connection) => connection.movement),
        );

        expect(movements).toEqual(new Set(['straight', 'left', 'right']));
    });

    it('drives on every lane of every straight and curved road', () => {
        const laneIds: ReadonlySet<string> = new Set(
            traffic.graph.lanes.map((lane) => lane.id),
        );

        expect(run.traversedLaneIds).toEqual(laneIds);
    });

    it('keeps vehicle bodies apart', () => {
        expect(run.audit.stepsInspected).toBeGreaterThan(0);
        expect(run.audit.pairChecks).toBeGreaterThan(0);
        expect(run.audit.physicalOverlapCount).toBe(0);
    });

    it('moves continuously along lane centerlines and junction trajectories', () => {
        expect(run.maximumPathDeviation).toBeLessThan(PATH_DEVIATION_TOLERANCE);
        expect(run.maximumJump).toBeLessThan(
            MAXIMUM_VEHICLE_SPEED * STEP_SECONDS * JUMP_TOLERANCE_FACTOR,
        );
    });

    it('moves every vehicle forward along its route', () => {
        for (const vehicleId of run.seenVehicles.keys()) {
            const positions: readonly RoadPoint[] =
                run.positionsByVehicleId.get(vehicleId)!;
            const first: RoadPoint = positions[0];
            const last: RoadPoint = positions.at(-1)!;

            expect(positions.length).toBeGreaterThan(1);
            expect(
                Math.hypot(last.x - first.x, last.z - first.z),
            ).toBeGreaterThan(0);
        }
    });

    it('keeps every vehicle body on the paved surface of its fixture', () => {
        const checkedFixtureIds: Set<string> = new Set();

        for (const [vehicleId, positions] of run.positionsByVehicleId) {
            const vehicle: Vehicle = run.seenVehicles.get(vehicleId)!;
            const segmentId: string | undefined = traffic.graph.lanes.find(
                (lane) => lane.id === vehicle.path?.id,
            )?.segmentId;

            if (segmentId === undefined) {
                continue;
            }

            const fixture: AsymmetricGeometryFixture =
                findFixtureOfSegment(segmentId);

            checkedFixtureIds.add(fixture.id);
            expect(
                isVehiclePathWithinPavement(
                    fixture,
                    trimSpawnOverhang(positions, vehicle.length),
                    vehicle.length,
                    vehicle.width,
                ),
            ).toBe(true);
        }

        expect(checkedFixtureIds.size).toBeGreaterThan(1);
    });

    it('uses both directions of every road and both asymmetric orientations', () => {
        const directions: Set<string> = new Set();
        const orientations: Set<string> = new Set();

        for (const laneId of run.traversedLaneIds) {
            const lane: Lane = getLane(traffic.graph, laneId);
            const orientation: string | null = getRoadProfileDescriptor(
                lane.roadProfile,
            ).asymmetricOrientation;

            directions.add(lane.direction);

            if (orientation !== null) {
                orientations.add(orientation);
            }
        }

        expect(directions).toEqual(new Set(['forward', 'backward']));
        expect(orientations).toEqual(
            new Set(['forward-extra', 'backward-extra']),
        );
    });

    it('is deterministic for the same seed and fixed step', () => {
        const first: AsymmetricFixtureTraffic = createAsymmetricFixtureTraffic(
            fixtures,
            { seed: 7 },
        );
        const second: AsymmetricFixtureTraffic = createAsymmetricFixtureTraffic(
            fixtures,
            { seed: 7 },
        );

        runSession(first, 40);
        runSession(second, 40);

        expect(first.session.getVehicles()).toEqual(
            second.session.getVehicles(),
        );
        expect(first.session.getCompletedVehicleCount()).toBe(
            second.session.getCompletedVehicleCount(),
        );
    });
});

describe('concurrent traffic at asymmetric junctions', () => {
    const traffic: AsymmetricFixtureTraffic =
        createAsymmetricFixtureTraffic(fixtures);
    const graph: LaneGraph = traffic.graph;
    const routes: readonly CalculatedRoute[] =
        createConnectionCoverageRoutes(graph);

    /** Returns one route per distinct source lane that enters a junction. */
    function getApproachRoutes(nodeId: string): readonly CalculatedRoute[] {
        const selected: Map<string, CalculatedRoute> = new Map();

        for (const route of routes) {
            const connectionStep = route.steps.find(
                (step) => step.kind === 'connection',
            );
            const connection: LaneConnection | undefined =
                graph.connections.find(
                    (candidate) => candidate.id === connectionStep?.id,
                );

            if (
                connection !== undefined &&
                connection.nodeId === nodeId &&
                !selected.has(connection.sourceLaneId)
            ) {
                selected.set(connection.sourceLaneId, route);
            }
        }

        return [...selected.values()];
    }

    interface SimultaneousArrivalResult {
        readonly audit: VehicleCollisionAuditReport;
        readonly simulation: VehicleSimulation;
        readonly waitedStepCount: number;
    }

    /** Spawns each route so that all vehicles reach the junction together. */
    function runSimultaneousArrival(
        arrivalRoutes: readonly CalculatedRoute[],
        approachDistance: number,
    ): SimultaneousArrivalResult {
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            { fixedStepSeconds: STEP_SECONDS },
        );

        arrivalRoutes.forEach((route, index) => {
            const lane: Lane = getLane(graph, route.start.laneId);
            const vehicle: Vehicle | null = simulation.spawn(
                `arrival-${index}`,
                createVehicleRouteSnapshot(route),
                Math.max(0, getLaneLength(lane) - approachDistance),
            );

            expect(vehicle).not.toBeNull();
        });

        let audit: VehicleCollisionAuditReport = createVehicleCollisionAudit();
        let waitedStepCount: number = 0;
        const stepCount: number = Math.round(
            MAXIMUM_SIMULTANEOUS_SECONDS / STEP_SECONDS,
        );

        for (let step: number = 0; step < stepCount; step += 1) {
            simulation.advance(STEP_SECONDS);
            const vehicles: readonly Vehicle[] = simulation.getVehicles();

            audit = auditVehicleCollisionStep(audit, vehicles, step);

            if (
                vehicles.some(
                    (vehicle) =>
                        vehicle.movementState === 'running' &&
                        vehicle.speed < 0.01,
                )
            ) {
                waitedStepCount += 1;
            }

            if (vehicles.length === 0) {
                break;
            }
        }

        return { audit, simulation, waitedStepCount };
    }

    it.each(JUNCTION_FIXTURE_IDS)(
        'lets vehicles from every approach lane of %s arrive together and complete',
        (fixtureId) => {
            const arrivalRoutes: readonly CalculatedRoute[] =
                getApproachRoutes(fixtureId);
            const result: SimultaneousArrivalResult = runSimultaneousArrival(
                arrivalRoutes,
                3,
            );

            expect(arrivalRoutes.length).toBeGreaterThanOrEqual(4);
            expect(result.audit.physicalOverlapCount).toBe(0);
            expect(result.simulation.getVehicles()).toEqual([]);
            expect(result.simulation.getCompletedVehicleCount()).toBe(
                arrivalRoutes.length,
            );
            expect(
                result.simulation.getTrafficDiagnostics().deadlockedVehicleIds,
            ).toEqual([]);
            expect(
                result.simulation.getJunctionMetrics().totalJunctionAdmissions,
            ).toBeGreaterThanOrEqual(arrivalRoutes.length);
        },
    );

    it('makes conflicting simultaneous movements wait for each other', () => {
        const waitedStepCounts: number[] = JUNCTION_FIXTURE_IDS.map(
            (fixtureId) =>
                runSimultaneousArrival(getApproachRoutes(fixtureId), 3)
                    .waitedStepCount,
        );

        expect(Math.max(...waitedStepCounts)).toBeGreaterThan(0);
    });

    it('merges several incoming lanes into one shared receiving lane safely', () => {
        const sourcesByTargetLaneId: Map<string, Set<string>> = new Map();

        for (const connection of graph.connections) {
            const sources: Set<string> =
                sourcesByTargetLaneId.get(connection.targetLaneId) ?? new Set();

            sources.add(connection.sourceLaneId);
            sourcesByTargetLaneId.set(connection.targetLaneId, sources);
        }

        const sharedTargets: readonly (readonly [string, Set<string>])[] = [
            ...sourcesByTargetLaneId.entries(),
        ].filter(([, sources]) => sources.size > 1);

        expect(sharedTargets.length).toBeGreaterThan(0);

        for (const [targetLaneId, sources] of sharedTargets) {
            const mergeRoutes: CalculatedRoute[] = [];

            for (const sourceLaneId of sources) {
                const route: CalculatedRoute | undefined = routes.find(
                    (candidate) =>
                        candidate.start.laneId === sourceLaneId &&
                        candidate.destination.laneId === targetLaneId,
                );

                expect(route).toBeDefined();
                mergeRoutes.push(route!);
            }

            const result: SimultaneousArrivalResult = runSimultaneousArrival(
                mergeRoutes,
                2,
            );

            expect(result.audit.physicalOverlapCount).toBe(0);
            expect(result.simulation.getVehicles()).toEqual([]);
            expect(result.simulation.getCompletedVehicleCount()).toBe(
                mergeRoutes.length,
            );
        }
    });

    it('rejects a route over a connection without a validated trajectory', () => {
        const route: CalculatedRoute = routes.find((candidate) =>
            candidate.steps.some((step) => step.kind === 'connection'),
        )!;
        const connectionId: string = route.steps.find(
            (step) => step.kind === 'connection',
        )!.id;
        const invalidGraph: LaneGraph = {
            ...graph,
            trajectories: graph.trajectories.filter(
                (trajectory) => trajectory.connectionId !== connectionId,
            ),
            trajectoryIssues: [
                { connectionId, reason: 'unsafe-vehicle-footprint' },
            ],
        };
        const simulation: VehicleSimulation = new VehicleSimulation(
            invalidGraph,
            null,
            { fixedStepSeconds: STEP_SECONDS },
        );

        expect(
            simulation.spawn('invalid', createVehicleRouteSnapshot(route)),
        ).toBeNull();
        expect(simulation.getVehicles()).toEqual([]);
    });
});
