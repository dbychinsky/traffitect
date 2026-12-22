import { describe, expect, it } from 'vitest';
import {
    buildLaneGraph,
    type LaneGraph,
    type Lane,
} from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { VehicleRoute, Vehicle } from '#/traffic/vehicles/vehicleModel';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { RoutingResult } from '#/traffic/routing/model';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

const STEP_SECONDS: number = 1 / 30;
const FIRST_LANE_ID: string = 'first:forward:0';
const SECOND_LANE_ID: string = 'second:forward:0';
/**
 * A queue head this far into a lane leaves too little room for the next
 * vehicle.
 */
const QUEUE_HEAD_PROGRESS: number = 1;

describe('queue in front of a bend', () => {
    it('lets a vehicle roll up to the queue on a short lane behind a bend', () => {
        const graph: LaneGraph = createBendGraph();
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: STEP_SECONDS,
        });

        // A vehicle that stands on purpose fills the end of the short lane.
        expect(
            simulation.spawn(
                'queue-head',
                createRoute(graph, SECOND_LANE_ID, SECOND_LANE_ID),
                QUEUE_HEAD_PROGRESS,
                0,
                0,
            ),
        ).not.toBeNull();
        expect(
            simulation.spawn(
                'follower',
                createRoute(graph, FIRST_LANE_ID, SECOND_LANE_ID),
                0,
                2,
                2,
            ),
        ).not.toBeNull();

        for (let step: number = 0; step < 20 / STEP_SECONDS; step += 1) {
            simulation.advance(STEP_SECONDS);
        }

        const follower: Vehicle | null = simulation.getVehicle('follower');
        const gap: number | null = simulation.getFollowingGap(
            'follower',
            'queue-head',
        );

        // The follower rolls through the bend and stands behind the queue head
        // with the normal following gap instead of waiting in front of the
        // bend.
        expect(follower?.movementState).toBe('running');
        expect(gap).not.toBeNull();
        expect(gap ?? 99).toBeLessThan(1);
        expect(gap ?? 0).toBeGreaterThan(0);
    });

    it('still keeps vehicles out of a junction that has conflicts', () => {
        const graph: LaneGraph = buildLaneGraph({
            nodes: [
                { id: 'west', point: { x: -12, z: 0 } },
                { id: 'center', point: { x: 0, z: 0 } },
                { id: 'east', point: { x: 4, z: 0 } },
                { id: 'north', point: { x: 0, z: 12 } },
                { id: 'south', point: { x: 0, z: -12 } },
            ],
            segments: [
                {
                    endNodeId: 'center',
                    id: 'west-road',
                    profile: 'two-lane',
                    startNodeId: 'west',
                },
                {
                    endNodeId: 'east',
                    id: 'east-road',
                    profile: 'two-lane',
                    startNodeId: 'center',
                },
                {
                    endNodeId: 'center',
                    id: 'south-road',
                    profile: 'two-lane',
                    startNodeId: 'south',
                },
                {
                    endNodeId: 'north',
                    id: 'north-road',
                    profile: 'two-lane',
                    startNodeId: 'center',
                },
            ],
        });
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: STEP_SECONDS,
        });

        simulation.spawn(
            'queue-head',
            createRoute(graph, 'east-road:forward:0', 'east-road:forward:0'),
            QUEUE_HEAD_PROGRESS,
            0,
            0,
        );
        simulation.spawn(
            'follower',
            createRoute(graph, 'west-road:forward:0', 'east-road:forward:0'),
            0,
            2,
            2,
        );

        for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
            simulation.advance(STEP_SECONDS);
        }

        // The receiving lane has no room, so the follower waits before the
        // junction and does not stand inside it.
        expect(simulation.getVehicle('follower')?.path?.id).toBe(
            'west-road:forward:0',
        );
    });
});

function getLaneLength(graph: LaneGraph, laneId: string): number {
    const lane: Lane | undefined = graph.lanes.find(
        (candidate) => candidate.id === laneId,
    );

    if (lane === undefined) {
        throw new Error(`Expected lane ${laneId}.`);
    }

    return calculateRoadPathLength(lane.centerline);
}

function createRoute(
    graph: LaneGraph,
    startLaneId: string,
    targetLaneId: string,
): VehicleRoute {
    const result: RoutingResult = findShortestRoute(
        graph,
        { distance: 0, laneId: startLaneId },
        {
            distance: getLaneLength(graph, targetLaneId),
            laneId: targetLaneId,
        },
    );

    if (!result.success) {
        throw new Error(`Expected a route from ${startLaneId}.`);
    }

    return createVehicleRouteSnapshot(result.route);
}

/**
 * Two roads that meet at a bend.
 * The second road is short.
 */
function createBendGraph(): LaneGraph {
    return buildLaneGraph({
        nodes: [
            { id: 'start', point: { x: -12, z: 0 } },
            { id: 'bend', point: { x: 0, z: 0 } },
            { id: 'end', point: { x: 3.6, z: 2 } },
        ],
        segments: [
            {
                endNodeId: 'bend',
                id: 'first',
                profile: 'two-lane',
                startNodeId: 'start',
            },
            {
                endNodeId: 'end',
                id: 'second',
                profile: 'two-lane',
                startNodeId: 'bend',
            },
        ],
    });
}
