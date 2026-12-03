import type { AsymmetricGeometryFixture } from '#/roads/asymmetricGeometryFixtures';
import { createAsymmetricFixtureLaneGraph } from '#/traffic/lanes/asymmetricFixtureLanes';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { createConnectionCoverageRoutes } from '#/traffic/routing/coverageRoutes';
import type { CalculatedRoute } from '#/traffic/routing/model';
import {
    RoutePlanTrafficSession,
    type RoutePlanTrafficSessionOptions,
} from '#/traffic/vehicles/routePlanTrafficSession';

/**
 * Limits active vehicles on the development fixtures to a density that is easy
 * to inspect.
 */
export const ASYMMETRIC_FIXTURE_MAXIMUM_VEHICLE_COUNT: number = 12;

/**
 * Seconds of simulated time between two fixture vehicle spawns.
 */
export const ASYMMETRIC_FIXTURE_SPAWN_INTERVAL_SECONDS: number = 1.5;

/**
 * Contains the lane graph, route plan and traffic session of the fixtures.
 */
export interface AsymmetricFixtureTraffic {
    readonly graph: LaneGraph;
    readonly routePlan: readonly CalculatedRoute[];
    readonly session: RoutePlanTrafficSession;
}

/**
 * Creates repeatable traffic on the asymmetric geometry fixtures.
 *
 * The route plan traverses every effective junction connection and every lane
 * once per lap, in a fixed order, so vehicles use all straight, left and right
 * movements and both directions of every road. Vehicles use the production
 * routing and simulation on the validated fixture lane graph.
 */
export function createAsymmetricFixtureTraffic(
    fixtures: readonly AsymmetricGeometryFixture[],
    options: RoutePlanTrafficSessionOptions = {},
): AsymmetricFixtureTraffic {
    const graph: LaneGraph = createAsymmetricFixtureLaneGraph(fixtures);
    const routePlan: readonly CalculatedRoute[] =
        createConnectionCoverageRoutes(graph);

    return Object.freeze({
        graph,
        routePlan,
        session: new RoutePlanTrafficSession(graph, routePlan, {
            maximumActiveVehicleCount: ASYMMETRIC_FIXTURE_MAXIMUM_VEHICLE_COUNT,
            spawnIntervalSeconds: ASYMMETRIC_FIXTURE_SPAWN_INTERVAL_SECONDS,
            ...options,
        }),
    });
}
