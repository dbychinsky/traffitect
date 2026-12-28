import type { RoutingLanePosition } from '#/traffic/routing/model';
import type {
    Vehicle,
    VehiclePathLocation,
} from '#/traffic/vehicles/vehicleModel';
import { DISTANCE_EPSILON } from '#/traffic/vehicles/vehicleSimulationConstants';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';
import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';

/** Lane distance covered by one unit of the turn into an entrance. */
const ENTRANCE_LANE_ADVANCE: number = 0.6;

/**
 * Returns the lane distance where the current route path starts.
 *
 * Only the first path of a route that starts inside a lane is trimmed at its
 * start; every later lane path starts at the beginning of the lane.
 */
export function getLaneStartOffset(runtime: VehicleRuntime): number {
    const currentPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex];

    return runtime.routeStepIndex === 0 &&
        currentPath?.step.kind === 'lane' &&
        runtime.route?.start?.laneId === currentPath.step.id
        ? runtime.route.start.distance
        : 0;
}

/**
 * Returns the distance of a vehicle from the start of its current lane or
 * connection.
 */
export function getAbsoluteLaneProgress(runtime: VehicleRuntime): number {
    return runtime.currentVehicle.progress + getLaneStartOffset(runtime);
}

/**
 * Returns the lane position that a vehicle beside the road holds while it joins
 * or leaves the traffic.
 *
 * Other drivers follow this position like a vehicle on the lane. It never lies
 * ahead of the real vehicle, so they keep at least the ordinary distance.
 */
export function getRoadsideLaneClaim(
    runtime: VehicleRuntime,
): RoutingLanePosition | null {
    const { currentVehicle, routePaths, routeStepIndex, trip } = runtime;
    if (trip === null) return null;

    if (trip.stage === 'merging') {
        const { distance, laneId } = trip.exit.lane;
        const pathLength: number =
            routePaths[routeStepIndex]?.metrics.length ?? 0;

        return {
            distance: distance - (pathLength - currentVehicle.progress),
            laneId,
        };
    }
    if (
        trip.stage !== 'entering' ||
        trip.entrance === null ||
        routeStepIndex !== 0 ||
        currentVehicle.progress >
            trip.entrance.roadDistance + currentVehicle.length / 2
    ) {
        return null;
    }

    return {
        distance:
            trip.entrance.lane.distance +
            currentVehicle.progress * ENTRANCE_LANE_ADVANCE,
        laneId: trip.entrance.lane.laneId,
    };
}

/**
 * Returns the route distance from a follower to a vehicle ahead.
 */
export function getDistanceToVehicleAhead(
    follower: VehicleRuntime,
    candidate: VehicleRuntime,
): number | null {
    const candidatePath: Vehicle['path'] = candidate.currentVehicle.path;
    if (candidatePath === null) return null;

    const candidateClaim: RoutingLanePosition | null =
        getRoadsideLaneClaim(candidate);
    if (candidateClaim !== null) {
        return getRouteDistanceToLanePosition(
            follower,
            candidateClaim.laneId,
            candidateClaim.distance,
        );
    }

    const followerClaim: RoutingLanePosition | null =
        follower.trip?.stage === 'merging'
            ? getRoadsideLaneClaim(follower)
            : null;
    if (followerClaim !== null) {
        const distance: number =
            candidatePath.kind === 'lane' &&
            candidatePath.id === followerClaim.laneId
                ? getAbsoluteLaneProgress(candidate) - followerClaim.distance
                : -1;

        return distance >= 0 ? distance : null;
    }

    return getRouteDistanceToPathPosition(
        follower,
        candidatePath,
        getAbsoluteLaneProgress(candidate),
    );
}

/**
 * Returns the route distance from a vehicle to a position on a lane ahead.
 */
export function getRouteDistanceToLanePosition(
    follower: VehicleRuntime,
    laneId: string,
    laneDistance: number,
): number | null {
    return getRouteDistanceToPathPosition(
        follower,
        { id: laneId, kind: 'lane' },
        laneDistance,
    );
}

function getRouteDistanceToPathPosition(
    follower: VehicleRuntime,
    target: VehiclePathLocation,
    targetProgress: number,
): number | null {
    const followerPath: VehicleRoutePath | undefined =
        follower.routePaths[follower.routeStepIndex];
    if (followerPath === undefined) return null;

    const targetPathIndex: number = follower.routePaths.findIndex(
        (path, index) =>
            index >= follower.routeStepIndex &&
            path.step.id === target.id &&
            path.step.kind === target.kind,
    );

    if (targetPathIndex < follower.routeStepIndex) {
        return null;
    }

    // Progress counts from the start of the route path, which is mid-lane for a
    // route that starts inside a lane.
    // Compare absolute lane distances.
    if (targetPathIndex === follower.routeStepIndex) {
        const distance: number =
            targetProgress - getAbsoluteLaneProgress(follower);

        return distance >= -DISTANCE_EPSILON ? Math.max(distance, 0) : null;
    }

    let distance: number =
        followerPath.metrics.length - follower.currentVehicle.progress;

    for (
        let index: number = follower.routeStepIndex + 1;
        index < targetPathIndex;
        index += 1
    ) {
        distance += follower.routePaths[index].metrics.length;
    }

    // Later paths of the follower always start at the beginning of the lane.
    return distance + targetProgress;
}
