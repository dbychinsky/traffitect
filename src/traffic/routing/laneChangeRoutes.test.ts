import { describe, expect, it } from 'vitest';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { createLaneChangeMarkingSnapshot } from '#/traffic/lanes/laneChangeMarkingSnapshot';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { planMandatoryTurnLane } from '#/traffic/lanes/mandatoryTurnLanePlan';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import {
    findShortestRoute,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
import { createVehicleDriver } from '#/traffic/vehicles/vehicleDrivers';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const WIDENED_SEGMENT_IDS: readonly string[] = ['main-4', 'main-5'];
/** The center of Pine Creek after a player widened its main street. */
const NETWORK: RoadNetwork = {
    ...PINE_CREEK.initialNetwork,
    segments: PINE_CREEK.initialNetwork.segments.map((segment) =>
        WIDENED_SEGMENT_IDS.includes(segment.id)
            ? { ...segment, profile: 'four-lane' }
            : segment,
    ),
};
const GRAPH: LaneGraph = buildLaneGraph(NETWORK);
const DIRECT_WAY: readonly string[] = ['maple-5', 'main-5', 'main-4', 'main-3'];
/** A left turn leads to this lane, and only the other one leads straight on. */
const INNER_LANE_ID: string = 'main-4:backward:1';
const OUTER_LANE_ID: string = 'main-4:backward:0';
const MAPLE_START: RoutingLanePosition = {
    distance: 0,
    laneId: 'maple-5:backward:0',
};

describe('routes with a lane change', () => {
    it('drives around the park without lane changes', () => {
        expect(getSegmentIds(findRouteWest())).toEqual([
            'maple-5',
            'maple-4',
            'park-2',
            'central-4',
            'main-3',
        ]);
    });

    it('uses the widened road when the driver may change lanes', () => {
        const route: CalculatedRoute = findRouteWest({
            allowsLaneChanges: true,
        });

        expect(route.plannedSegmentIds).toEqual(DIRECT_WAY);
        expect(getSegmentIds(route).slice(0, 2)).toEqual(['maple-5', 'main-5']);
        expect(route.costSeconds).toBeLessThan(findRouteWest().costSeconds);
    });

    it('returns connected steps to the same destination', () => {
        const route: CalculatedRoute = findRouteWest({
            allowsLaneChanges: true,
        });

        expect(resolveVehicleRoutePaths(GRAPH, route)).toHaveLength(
            route.steps.length,
        );
        expect(route.steps.at(-1)?.id).toBe(route.destination.laneId);
    });

    it('keeps the first lane when the search requires it', () => {
        const start = { distance: 0, laneId: INNER_LANE_ID };
        const free: CalculatedRoute = findRouteWest(
            { allowsLaneChanges: true },
            start,
        );
        const kept: CalculatedRoute = findRouteWest(
            { allowsLaneChanges: true, keepsStartLane: true },
            start,
        );

        expect(free.plannedSegmentIds).toEqual(['main-4', 'main-3']);
        expect(kept.costSeconds).toBeGreaterThan(free.costSeconds);
    });
});

describe('changing lanes to go straight on', () => {
    it('requires another lane only when the current one does not lead straight on', () => {
        const intendedRoute: CalculatedRoute = findRouteWest(
            {},
            { distance: 0, laneId: OUTER_LANE_ID },
        );
        const plan = planMandatoryTurnLane({
            currentLaneId: INNER_LANE_ID,
            graph: GRAPH,
            intendedLaneStepIndex: 0,
            intendedRoute,
        });

        expect(plan).toMatchObject({
            direction: 'right',
            intendedLaneId: OUTER_LANE_ID,
            movement: 'straight',
            status: 'change-required',
        });
        expect(
            planMandatoryTurnLane({
                currentLaneId: 'main-5:backward:1',
                graph: GRAPH,
                intendedLaneStepIndex: 0,
                intendedRoute: findRouteWest(
                    {},
                    { distance: 0, laneId: 'main-5:backward:0' },
                ),
            }).status,
        ).toBe('not-a-turn');
    });

    it('drives straight through the widened center without a detour', () => {
        expect(driveFromMaple('main-3:backward:0')).toEqual({
            hasArrived: true,
            segmentIds: DIRECT_WAY,
        });
    });

    it('changes lanes quickly on a short road before a turn', () => {
        expect(driveFromMaple('parking-access:forward:0')).toEqual({
            hasArrived: true,
            segmentIds: ['maple-5', 'main-5', 'parking-access'],
        });
    });
});

/**
 * Drives one car alone and lists the roads that it used.
 */
function driveFromMaple(destinationLaneId: string): {
    readonly hasArrived: boolean;
    readonly segmentIds: readonly string[];
} {
    const layout = createRoadRenderLayout(NETWORK);
    const simulation = new VehicleSimulation(GRAPH, null, {
        autonomousLaneChangesEnabled: true,
        avoidsCongestion: true,
        experimentalLaneChangeLayout: layout,
        experimentalLaneChangeMarkings: createLaneChangeMarkingSnapshot(
            NETWORK,
            GRAPH,
            layout,
            [],
            'US',
        ),
    });
    const route: CalculatedRoute = findRoute(
        simulation.getTripRouteOptions(),
        MAPLE_START,
        { distance: 2, laneId: destinationLaneId },
    );
    simulation.spawn('car', route, 0, 0, undefined, 'sedan', {
        driver: createVehicleDriver('sedan', 'car'),
    });

    const segmentIds: string[] = [];
    for (let step: number = 0; step < 400; step += 1) {
        simulation.advance(0.1);
        const path = simulation.getVehicle('car')?.path;
        const segmentId: string | undefined = GRAPH.lanes.find(
            ({ id }) => id === path?.id,
        )?.segmentId;
        if (segmentId !== undefined && segmentId !== segmentIds.at(-1)) {
            segmentIds.push(segmentId);
        }
    }

    return {
        hasArrived: simulation.getVehicle('car')?.movementState === 'completed',
        segmentIds,
    };
}

function findRouteWest(
    options?: RouteSearchOptions,
    start: RoutingLanePosition = MAPLE_START,
): CalculatedRoute {
    return findRoute(options, start, {
        distance: 5,
        laneId: 'main-3:backward:0',
    });
}

function findRoute(
    options: RouteSearchOptions | undefined,
    start: RoutingLanePosition,
    destination: RoutingLanePosition,
): CalculatedRoute {
    const result = findShortestRoute(GRAPH, start, destination, options);
    if (!result.success) throw new Error('Expected a route.');

    return result.route;
}

function getSegmentIds({ steps }: CalculatedRoute): readonly string[] {
    return steps.flatMap(
        ({ id }) => GRAPH.lanes.find((lane) => lane.id === id)?.segmentId ?? [],
    );
}
