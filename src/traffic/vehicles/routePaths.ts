import type { RoadPoint } from '#/roads/model';
import { fromMilesPerHour } from '#/shared/speed';
import type {
    Lane,
    LaneConnection,
    LaneConnectionId,
    LaneGraph,
    LaneId,
} from '#/traffic/lanes/laneGraph';
import { getLaneEndTangent } from '#/traffic/lanes/laneTangents';
import type {
    VehicleRoute,
    VehicleRouteStep,
} from '#/traffic/vehicles/vehicleModel';
import {
    createPathSection,
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';

/**
 * Represents one physical lane or connection path in a validated vehicle route.
 */
export interface VehicleRoutePath {
    readonly metrics: VehiclePathMetrics;
    /** Speed limit in world units per second, if the road has one. */
    readonly speedLimit?: number;
    readonly step: VehicleRouteStep;
}

/** Speed at which a vehicle turns at a junction. */
const MAXIMUM_TURN_SPEED: number = fromMilesPerHour(25);

interface RoutePathGeometry {
    /**
     * Travel direction used when the physical path has zero length.
     */
    readonly fallbackDirection: RoadPoint | undefined;
    readonly points: readonly RoadPoint[];
}

/**
 * Resolves a vehicle route into the exact physical paths used for movement.
 */
export function resolveVehicleRoutePaths(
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
            route,
            index,
            laneById,
            connectionById,
            trajectoryPointsByConnectionId,
            issueIds,
        );

        if (path === null) {
            return Object.freeze([]);
        }

        paths.push(path);
    }

    return Object.freeze(paths);
}

function createRoutePath(
    route: VehicleRoute,
    stepIndex: number,
    laneById: ReadonlyMap<LaneId, Lane>,
    connectionById: ReadonlyMap<LaneConnectionId, LaneConnection>,
    trajectoryPointsByConnectionId: ReadonlyMap<
        LaneConnectionId,
        readonly RoadPoint[]
    >,
    issueIds: ReadonlySet<LaneConnectionId>,
): VehicleRoutePath | null {
    const step: VehicleRouteStep = route.steps[stepIndex];
    const geometry: RoutePathGeometry | null =
        step.kind === 'lane'
            ? getLanePathGeometry(route, step, stepIndex, laneById)
            : getConnectionPathGeometry(
                  route.steps,
                  stepIndex,
                  laneById,
                  connectionById,
                  trajectoryPointsByConnectionId,
                  issueIds,
              );
    const metrics: VehiclePathMetrics | null =
        geometry === null
            ? null
            : createVehiclePathMetrics(
                  geometry.points,
                  geometry.fallbackDirection,
              );

    return metrics === null
        ? null
        : Object.freeze({
              metrics,
              speedLimit: getStepSpeedLimit(step, laneById, connectionById),
              step,
          });
}

/**
 * Returns the speed limit of a lane. A connection keeps the lower limit of both
 * lanes, and a turn is never faster than an ordinary street.
 */
function getStepSpeedLimit(
    { id, kind }: VehicleRouteStep,
    laneById: ReadonlyMap<LaneId, Lane>,
    connectionById: ReadonlyMap<LaneConnectionId, LaneConnection>,
): number | undefined {
    if (kind === 'lane') return laneById.get(id)?.speedLimit;

    const connection: LaneConnection | undefined = connectionById.get(id);
    if (connection === undefined) return undefined;

    return Math.min(
        laneById.get(connection.sourceLaneId)?.speedLimit ??
            Number.POSITIVE_INFINITY,
        laneById.get(connection.targetLaneId)?.speedLimit ??
            Number.POSITIVE_INFINITY,
        connection.movement === 'straight'
            ? Number.POSITIVE_INFINITY
            : MAXIMUM_TURN_SPEED,
    );
}

function getLanePathGeometry(
    route: VehicleRoute,
    step: VehicleRouteStep,
    stepIndex: number,
    laneById: ReadonlyMap<LaneId, Lane>,
): RoutePathGeometry | null {
    const lane: Lane | undefined = laneById.get(step.id);
    const laneMetrics: VehiclePathMetrics | null =
        lane === undefined ? null : createVehiclePathMetrics(lane.centerline);

    if (lane === undefined || laneMetrics === null) {
        return null;
    }

    const startDistance: number =
        stepIndex === 0 && route.start?.laneId === lane.id
            ? route.start.distance
            : 0;
    const endDistance: number =
        stepIndex === route.steps.length - 1 &&
        route.destination?.laneId === lane.id
            ? route.destination.distance
            : laneMetrics.length;
    const points: readonly RoadPoint[] | null = createPathSection(
        lane.centerline,
        startDistance,
        endDistance,
    );

    if (points === null) {
        return null;
    }

    const headingRadians: number = sampleVehiclePath(
        laneMetrics,
        startDistance,
    ).headingRadians;

    return {
        fallbackDirection: {
            x: Math.cos(headingRadians),
            z: Math.sin(headingRadians),
        },
        points,
    };
}

function getConnectionPathGeometry(
    steps: readonly VehicleRouteStep[],
    stepIndex: number,
    laneById: ReadonlyMap<LaneId, Lane>,
    connectionById: ReadonlyMap<LaneConnectionId, LaneConnection>,
    trajectoryPointsByConnectionId: ReadonlyMap<
        LaneConnectionId,
        readonly RoadPoint[]
    >,
    issueIds: ReadonlySet<LaneConnectionId>,
): RoutePathGeometry | null {
    const step: VehicleRouteStep = steps[stepIndex];
    const connection: LaneConnection | undefined = connectionById.get(step.id);
    const previousStep: VehicleRouteStep | undefined = steps[stepIndex - 1];
    const nextStep: VehicleRouteStep | undefined = steps[stepIndex + 1];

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

    const points: readonly RoadPoint[] | undefined =
        trajectoryPointsByConnectionId.get(connection.id);
    const sourceLane: Lane | undefined = laneById.get(connection.sourceLaneId);

    return points === undefined
        ? null
        : {
              fallbackDirection:
                  sourceLane === undefined
                      ? undefined
                      : (getLaneEndTangent(sourceLane) ?? undefined),
              points,
          };
}

/**
 * Identifies a route by its ordered steps.
 */
export function createRouteKey(route: VehicleRoute): string {
    return route.steps.map((step) => `${step.kind}:${step.id}`).join('|');
}
