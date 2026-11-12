import type { RoadPoint } from '#/roads/model';
import type {
    Lane,
    LaneConnection,
    LaneConnectionId,
    LaneGraph,
    LaneId,
} from '#/traffic/lanes/laneGraph';
import type { VehicleRoute, VehicleRouteStep } from './vehicleModel';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from './vehiclePath';

/** Represents one physical lane or connection path in a validated vehicle route. */
export interface VehicleRoutePath {
    readonly metrics: VehiclePathMetrics;
    readonly step: VehicleRouteStep;
}

/** Resolves a vehicle route into the exact physical paths used for movement. */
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
    const points: readonly RoadPoint[] | null =
        step.kind === 'lane'
            ? getLanePathPoints(route, step, stepIndex, laneById)
            : getConnectionPathPoints(
                  route.steps,
                  stepIndex,
                  connectionById,
                  trajectoryPointsByConnectionId,
                  issueIds,
              );
    const metrics: VehiclePathMetrics | null =
        points === null ? null : createVehiclePathMetrics(points);

    return metrics === null ? null : Object.freeze({ metrics, step });
}

function getLanePathPoints(
    route: VehicleRoute,
    step: VehicleRouteStep,
    stepIndex: number,
    laneById: ReadonlyMap<LaneId, Lane>,
): readonly RoadPoint[] | null {
    const lane: Lane | undefined = laneById.get(step.id);

    if (lane === undefined) {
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
            : calculatePathLength(lane.centerline);

    return createPathSection(lane.centerline, startDistance, endDistance);
}

function getConnectionPathPoints(
    steps: readonly VehicleRouteStep[],
    stepIndex: number,
    connectionById: ReadonlyMap<LaneConnectionId, LaneConnection>,
    trajectoryPointsByConnectionId: ReadonlyMap<
        LaneConnectionId,
        readonly RoadPoint[]
    >,
    issueIds: ReadonlySet<LaneConnectionId>,
): readonly RoadPoint[] | null {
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

    return trajectoryPointsByConnectionId.get(connection.id) ?? null;
}

function createPathSection(
    points: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
): readonly RoadPoint[] | null {
    const metrics: VehiclePathMetrics | null = createVehiclePathMetrics(points);

    if (
        metrics === null ||
        startDistance < 0 ||
        endDistance < startDistance ||
        endDistance > metrics.length
    ) {
        return null;
    }

    const sectionPoints: RoadPoint[] = [
        sampleVehiclePath(metrics, startDistance).position,
    ];

    for (let index: number = 1; index < points.length - 1; index += 1) {
        const distance: number = metrics.segmentEndDistances[index];

        if (distance > startDistance && distance < endDistance) {
            sectionPoints.push(points[index]);
        }
    }

    if (endDistance > startDistance) {
        sectionPoints.push(sampleVehiclePath(metrics, endDistance).position);
    }

    return Object.freeze(sectionPoints);
}

function calculatePathLength(points: readonly RoadPoint[]): number {
    let length: number = 0;

    for (let index: number = 1; index < points.length; index += 1) {
        length += Math.hypot(
            points[index].x - points[index - 1].x,
            points[index].z - points[index - 1].z,
        );
    }

    return length;
}
