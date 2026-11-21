import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { DISTANCE_EPSILON } from '#/traffic/vehicles/vehicleSimulationConstants';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';
import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';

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
 * Returns the route distance from a follower to a vehicle ahead.
 */
export function getDistanceToVehicleAhead(
    follower: VehicleRuntime,
    candidate: VehicleRuntime,
): number | null {
    const followerPath: VehicleRoutePath | undefined =
        follower.routePaths[follower.routeStepIndex];
    const candidatePath: Vehicle['path'] = candidate.currentVehicle.path;

    if (followerPath === undefined || candidatePath === null) {
        return null;
    }

    const candidatePathIndex: number = follower.routePaths.findIndex(
        (path, index) =>
            index >= follower.routeStepIndex &&
            path.step.id === candidatePath.id &&
            path.step.kind === candidatePath.kind,
    );

    if (candidatePathIndex < follower.routeStepIndex) {
        return null;
    }

    // Progress counts from the start of the route path, which is mid-lane for a
    // route that starts inside a lane.
    // Compare absolute lane distances.
    if (candidatePathIndex === follower.routeStepIndex) {
        const distance: number =
            getAbsoluteLaneProgress(candidate) -
            getAbsoluteLaneProgress(follower);

        return distance >= -DISTANCE_EPSILON ? Math.max(distance, 0) : null;
    }

    let distance: number =
        followerPath.metrics.length - follower.currentVehicle.progress;

    for (
        let index: number = follower.routeStepIndex + 1;
        index < candidatePathIndex;
        index += 1
    ) {
        distance += follower.routePaths[index].metrics.length;
    }

    // Later paths of the follower always start at the beginning of the lane.
    return distance + getAbsoluteLaneProgress(candidate);
}
