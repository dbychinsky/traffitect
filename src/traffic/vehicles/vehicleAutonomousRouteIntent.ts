import type { Lane, LaneGraph, LaneId } from '#/traffic/lanes/laneGraph';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import {
    LANE_CHANGE_SECONDS,
    findShortestRoute,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';
import { createVehiclePathMetrics } from '#/traffic/vehicles/vehiclePath';

/**
 * A change now costs less than the same change on a later road, so a driver does
 * not leave it to the last moment.
 */
const EARLY_LANE_CHANGE_COST_SHARE: number = 0.5;

/**
 * Finds the fastest route to the assigned destination from the current lane or
 * a compatible lane of the same road.
 *
 * The current lane wins a tie. When the search allows lane changes, another lane
 * must also save a part of the time of the change.
 */
export function findFastestRouteOnRoad(
    graph: LaneGraph,
    currentLane: Lane,
    currentProgress: number,
    currentLaneLength: number,
    destination: RoutingLanePosition,
    searchOptions: RouteSearchOptions,
): CalculatedRoute | null {
    const options: RouteSearchOptions = {
        ...searchOptions,
        keepsStartLane: true,
    };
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
        options,
    );
    let bestRoute: CalculatedRoute | null = currentRouteResult.success
        ? currentRouteResult.route
        : null;
    let bestCost: number = bestRoute?.costSeconds ?? Number.POSITIVE_INFINITY;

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
            options,
        );
        if (!result.success) continue;

        const changeSeconds: number =
            options.allowsLaneChanges === true
                ? Math.abs(candidateLane.index - currentLane.index) *
                  LANE_CHANGE_SECONDS *
                  EARLY_LANE_CHANGE_COST_SHARE
                : 0;
        const cost: number = result.route.costSeconds + changeSeconds;
        if (cost < bestCost) {
            bestRoute = result.route;
            bestCost = cost;
        }
    }

    return bestRoute;
}

/**
 * Returns a route only when it requires another lane of the current road.
 */
export function selectTurnRouteIntent(
    route: CalculatedRoute | null,
    currentLaneId: LaneId,
): CalculatedRoute | null {
    return route?.start.laneId === currentLaneId ? null : route;
}

function areCompatibleLanes(first: Lane, second: Lane): boolean {
    return (
        first.id !== second.id &&
        first.segmentId === second.segmentId &&
        first.direction === second.direction &&
        first.roadProfile === second.roadProfile
    );
}
