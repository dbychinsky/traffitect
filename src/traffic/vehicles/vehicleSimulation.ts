import type { RoadPoint } from '#/roads/model';
import type {
    Lane,
    LaneConnection,
    LaneConnectionId,
    LaneGraph,
    LaneId,
} from '#/traffic/lanes/laneGraph';
import type {
    Vehicle,
    VehicleId,
    VehicleMovementState,
    VehicleRoute,
    VehicleRouteStep,
} from './vehicleModel';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from './vehiclePath';

const DEFAULT_FIXED_STEP_SECONDS: number = 1 / 60;
const DEFAULT_VEHICLE_SPEED: number = 2;
const DISTANCE_EPSILON: number = 0.000001;

/** Configures deterministic movement for a vehicle simulation instance. */
export interface VehicleSimulationOptions {
    readonly fixedStepSeconds?: number;
    readonly speed?: number;
}

/** Runs one vehicle over an immutable route using fixed simulation steps. */
export class VehicleSimulation {
    private accumulatedSeconds: number = 0;
    private currentVehicle: Vehicle | null = null;
    private previousVehicle: Vehicle | null = null;
    private readonly fixedStepSeconds: number;
    private route: VehicleRoute | null = null;
    private readonly routePaths: readonly VehicleRoutePath[];
    private routeStepIndex: number = 0;
    private readonly speed: number;

    constructor(
        graph: LaneGraph,
        route: VehicleRoute,
        options: VehicleSimulationOptions = {},
    ) {
        this.fixedStepSeconds =
            options.fixedStepSeconds ?? DEFAULT_FIXED_STEP_SECONDS;
        this.speed = options.speed ?? DEFAULT_VEHICLE_SPEED;
        this.routePaths = createVehicleRoutePaths(graph, route);
        this.route = this.routePaths.length === 0 ? null : route;
    }

    /** Creates a vehicle at the beginning of the validated route. */
    spawn(vehicleId: VehicleId): Vehicle | null {
        const initialPath: VehicleRoutePath | undefined = this.routePaths[0];

        if (initialPath === undefined || this.route === null) {
            this.currentVehicle = createUnavailableVehicle(vehicleId);
            this.previousVehicle = this.currentVehicle;
            return null;
        }

        this.accumulatedSeconds = 0;
        this.routeStepIndex = 0;
        this.currentVehicle = createVehicleOnPath(
            vehicleId,
            initialPath,
            0,
            'running',
            this.speed,
        );
        this.previousVehicle = this.currentVehicle;

        return this.currentVehicle;
    }

    /** Advances the simulation by elapsed real time using the fixed step. */
    advance(elapsedSeconds: number): void {
        if (
            this.currentVehicle === null ||
            this.currentVehicle.movementState !== 'running'
        ) {
            return;
        }

        this.accumulatedSeconds += Math.max(elapsedSeconds, 0);

        while (
            this.accumulatedSeconds + DISTANCE_EPSILON >=
            this.fixedStepSeconds
        ) {
            this.previousVehicle = this.currentVehicle;
            this.currentVehicle = this.advanceFixedStep(this.currentVehicle);
            this.accumulatedSeconds = Math.max(
                0,
                this.accumulatedSeconds - this.fixedStepSeconds,
            );

            if (this.currentVehicle.movementState !== 'running') {
                this.accumulatedSeconds = 0;
                break;
            }
        }
    }

    /** Pauses the active vehicle without changing its route position. */
    pause(): void {
        this.setMovementState('paused', 0);
    }

    /** Resumes a paused vehicle on the current lane or connection. */
    resume(): void {
        this.setMovementState('running', this.speed);
    }

    /** Removes the current vehicle and clears fixed-step interpolation state. */
    reset(): void {
        this.accumulatedSeconds = 0;
        this.currentVehicle = null;
        this.previousVehicle = null;
        this.routeStepIndex = 0;
    }

    /** Returns the latest deterministic vehicle state. */
    getVehicle(): Vehicle | null {
        return this.currentVehicle;
    }

    /** Returns a render state interpolated between the two latest fixed steps. */
    getInterpolatedVehicle(): Vehicle | null {
        if (this.currentVehicle === null || this.previousVehicle === null) {
            return this.currentVehicle;
        }

        if (
            this.currentVehicle.position === null ||
            this.previousVehicle.position === null ||
            this.currentVehicle.movementState !== 'running'
        ) {
            return this.currentVehicle;
        }

        const progress: number =
            this.accumulatedSeconds / this.fixedStepSeconds;

        return Object.freeze({
            ...this.currentVehicle,
            headingRadians: interpolateHeading(
                this.previousVehicle.headingRadians,
                this.currentVehicle.headingRadians,
                progress,
            ),
            position: Object.freeze({
                x:
                    this.previousVehicle.position.x +
                    (this.currentVehicle.position.x -
                        this.previousVehicle.position.x) *
                        progress,
                z:
                    this.previousVehicle.position.z +
                    (this.currentVehicle.position.z -
                        this.previousVehicle.position.z) *
                        progress,
            }),
        });
    }

    /** Reports whether the current route remains valid for an updated lane graph. */
    isRouteValid(graph: LaneGraph): boolean {
        return (
            this.route !== null && canCreateVehicleRoutePaths(graph, this.route)
        );
    }

    private advanceFixedStep(vehicle: Vehicle): Vehicle {
        const distance: number = vehicle.speed * this.fixedStepSeconds;

        return this.advanceVehicleByDistance(vehicle, distance);
    }

    private advanceVehicleByDistance(
        vehicle: Vehicle,
        distance: number,
    ): Vehicle {
        let remainingDistance: number = distance;
        let nextVehicle: Vehicle = vehicle;

        while (remainingDistance > DISTANCE_EPSILON) {
            const currentPath: VehicleRoutePath | undefined =
                this.routePaths[this.routeStepIndex];

            if (currentPath === undefined) {
                return completeVehicle(nextVehicle);
            }

            const distanceToPathEnd: number = Math.max(
                currentPath.metrics.length - nextVehicle.progress,
                0,
            );

            if (distanceToPathEnd <= DISTANCE_EPSILON) {
                const advancedVehicle: Vehicle | null =
                    this.advanceToNextPath(nextVehicle);

                if (advancedVehicle === null) {
                    return completeVehicle(nextVehicle);
                }

                nextVehicle = advancedVehicle;
                continue;
            }

            const travelledDistance: number = Math.min(
                remainingDistance,
                distanceToPathEnd,
            );
            nextVehicle = createVehicleOnPath(
                nextVehicle.id,
                currentPath,
                nextVehicle.progress + travelledDistance,
                'running',
                this.speed,
            );
            remainingDistance -= travelledDistance;
        }

        return nextVehicle;
    }

    private advanceToNextPath(vehicle: Vehicle): Vehicle | null {
        this.routeStepIndex += 1;
        const nextPath: VehicleRoutePath | undefined =
            this.routePaths[this.routeStepIndex];

        return nextPath === undefined
            ? null
            : createVehicleOnPath(
                  vehicle.id,
                  nextPath,
                  0,
                  'running',
                  this.speed,
              );
    }

    private setMovementState(
        movementState: VehicleMovementState,
        speed: number,
    ): void {
        if (this.currentVehicle === null) {
            return;
        }

        this.previousVehicle = this.currentVehicle;
        this.currentVehicle = Object.freeze({
            ...this.currentVehicle,
            movementState,
            speed,
        });
    }
}

interface VehicleRoutePath {
    readonly metrics: VehiclePathMetrics;
    readonly step: VehicleRouteStep;
}

function createVehicleRoutePaths(
    graph: LaneGraph,
    route: VehicleRoute,
): readonly VehicleRoutePath[] {
    const laneById: ReadonlyMap<LaneId, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );
    const connectionById: ReadonlyMap<LaneConnectionId, LaneConnection> =
        new Map(
            graph.connections.map((connection) => [connection.id, connection]),
        );
    const trajectoryPointsByConnectionId: ReadonlyMap<
        LaneConnectionId,
        readonly RoadPoint[]
    > = new Map(
        graph.trajectories.map((trajectory) => [
            trajectory.connectionId,
            trajectory.points,
        ]),
    );
    const issueIds: ReadonlySet<LaneConnectionId> = new Set(
        graph.trajectoryIssues.map((issue) => issue.connectionId),
    );
    const paths: VehicleRoutePath[] = [];

    for (let index: number = 0; index < route.steps.length; index += 1) {
        const path: VehicleRoutePath | null = createRoutePath(
            route.steps[index],
            route.steps[index - 1],
            route.steps[index + 1],
            laneById,
            connectionById,
            trajectoryPointsByConnectionId,
            issueIds,
        );

        if (path === null) {
            return [];
        }

        paths.push(path);
    }

    return Object.freeze(paths);
}

function canCreateVehicleRoutePaths(
    graph: LaneGraph,
    route: VehicleRoute,
): boolean {
    return createVehicleRoutePaths(graph, route).length === route.steps.length;
}

function createRoutePath(
    step: VehicleRouteStep,
    previousStep: VehicleRouteStep | undefined,
    nextStep: VehicleRouteStep | undefined,
    laneById: ReadonlyMap<LaneId, Lane>,
    connectionById: ReadonlyMap<LaneConnectionId, LaneConnection>,
    trajectoryPointsByConnectionId: ReadonlyMap<
        LaneConnectionId,
        readonly RoadPoint[]
    >,
    issueIds: ReadonlySet<LaneConnectionId>,
): VehicleRoutePath | null {
    const points: readonly RoadPoint[] | null =
        step.kind === 'lane'
            ? getLanePathPoints(step, laneById)
            : getConnectionPathPoints(
                  step,
                  connectionById,
                  trajectoryPointsByConnectionId,
                  issueIds,
                  previousStep,
                  nextStep,
              );
    const metrics: VehiclePathMetrics | null =
        points === null ? null : createVehiclePathMetrics(points);

    return metrics === null ? null : Object.freeze({ metrics, step });
}

function getLanePathPoints(
    step: VehicleRouteStep,
    laneById: ReadonlyMap<LaneId, Lane>,
): readonly RoadPoint[] | null {
    return laneById.get(step.id)?.centerline ?? null;
}

function getConnectionPathPoints(
    step: VehicleRouteStep,
    connectionById: ReadonlyMap<LaneConnectionId, LaneConnection>,
    trajectoryPointsByConnectionId: ReadonlyMap<
        LaneConnectionId,
        readonly RoadPoint[]
    >,
    issueIds: ReadonlySet<LaneConnectionId>,
    previousStep: VehicleRouteStep | undefined,
    nextStep: VehicleRouteStep | undefined,
): readonly RoadPoint[] | null {
    const connection: LaneConnection | undefined = connectionById.get(step.id);

    if (
        connection === undefined ||
        issueIds.has(connection.id) ||
        previousStep?.kind !== 'lane' ||
        previousStep.id !== connection.sourceLaneId ||
        nextStep?.kind !== 'lane' ||
        nextStep.id !== connection.targetLaneId
    ) {
        return null;
    }

    return trajectoryPointsByConnectionId.get(connection.id) ?? null;
}

function createVehicleOnPath(
    vehicleId: VehicleId,
    path: VehicleRoutePath,
    progress: number,
    movementState: VehicleMovementState,
    speed: number,
): Vehicle {
    const sample = sampleVehiclePath(path.metrics, progress);

    return Object.freeze({
        headingRadians: sample.headingRadians,
        id: vehicleId,
        movementState,
        path: Object.freeze({ id: path.step.id, kind: path.step.kind }),
        position: sample.position,
        progress: Math.min(progress, path.metrics.length),
        speed,
    });
}

function createUnavailableVehicle(vehicleId: VehicleId): Vehicle {
    return Object.freeze({
        headingRadians: 0,
        id: vehicleId,
        movementState: 'unavailable',
        path: null,
        position: null,
        progress: 0,
        speed: 0,
    });
}

function completeVehicle(vehicle: Vehicle): Vehicle {
    return Object.freeze({
        ...vehicle,
        movementState: 'completed',
        speed: 0,
    });
}

function interpolateHeading(
    previousHeading: number,
    currentHeading: number,
    progress: number,
): number {
    const difference: number = Math.atan2(
        Math.sin(currentHeading - previousHeading),
        Math.cos(currentHeading - previousHeading),
    );

    return previousHeading + difference * progress;
}
