import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import { createVehiclePathMetrics } from '#/traffic/vehicles/vehiclePath';

/**
 * Finds a shorter route to the assigned destination through a compatible lane.
 *
 * A result is returned only when another lane on the current road has a
 * strictly shorter legal route than the current lane.
 */
export function findAutonomousTurnRouteIntent(
    graph: LaneGraph,
    currentLane: Lane,
    currentProgress: number,
    currentLaneLength: number,
    destination: RoutingLanePosition,
    excludedConnectionIds: ReadonlySet<string>,
): VehicleRoute | null {
    const progressRatio: number = Math.min(
        1,
        Math.max(currentProgress / currentLaneLength, 0),
    );
    const currentRouteResult = findShortestRoute(
        graph,
        {
            distance: currentProgress,
            laneId: currentLane.id,
        },
        destination,
        { excludedConnectionIds },
    );
    let bestRoute: VehicleRoute | null = currentRouteResult.success
        ? currentRouteResult.route
        : null;
    let bestDistance: number = currentRouteResult.success
        ? currentRouteResult.route.distance
        : Number.POSITIVE_INFINITY;
    let bestLaneId: string | null = currentRouteResult.success
        ? currentLane.id
        : null;

    for (const candidateLane of graph.lanes) {
        if (!areCompatibleLanes(currentLane, candidateLane)) continue;
        const candidateMetrics = createVehiclePathMetrics(
            candidateLane.centerline,
        );
        if (candidateMetrics === null) continue;

        const result = findShortestRoute(
            graph,
            {
                distance: candidateMetrics.length * progressRatio,
                laneId: candidateLane.id,
            },
            destination,
            { excludedConnectionIds },
        );
        if (!result.success || result.route.distance >= bestDistance) {
            continue;
        }

        bestRoute = result.route;
        bestDistance = result.route.distance;
        bestLaneId = candidateLane.id;
    }

    return bestLaneId === currentLane.id ? null : bestRoute;
}

function areCompatibleLanes(first: Lane, second: Lane): boolean {
    return (
        first.segmentId === second.segmentId &&
        first.direction === second.direction &&
        first.roadProfile === second.roadProfile
    );
}
