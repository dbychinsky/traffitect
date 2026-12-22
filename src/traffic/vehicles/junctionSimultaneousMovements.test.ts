import { describe, expect, it } from 'vitest';
import type { RoadProfile } from '#/roads/model';
import {
    buildIntersectionConflicts,
    type IntersectionConflict,
} from '#/traffic/intersections';
import {
    buildLaneGraph,
    type LaneConnection,
    type LaneGraph,
    type Lane,
} from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { VehicleRoute, Vehicle } from '#/traffic/vehicles/vehicleModel';
import {
    isVehicleFootprintOverlapping,
    createVehicleFootprint,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';
import type { VehicleTypeId } from '#/traffic/vehicles/vehicleTypes';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { RoutingResult } from '#/traffic/routing/model';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

const STEP_SECONDS: number = 1 / 60;
const APPROACH_DISTANCE: number = 6;

describe('movements that pass each other at a junction', () => {
    it('lets opposing left turns of four-lane roads proceed at the same time', () => {
        const graph: LaneGraph = createCrossGraph('four-lane', 'four-lane');

        expect(findOpposingLeftTurnConflicts(graph)).toEqual([]);
    });

    it('lets opposing left turns from the main road pass each other on a four-lane road', () => {
        const graph: LaneGraph = createCrossGraph('four-lane', 'two-lane');
        const conflictedPairs: readonly string[] =
            findOpposingLeftTurnConflicts(graph).map((conflict) =>
                [conflict.firstConnectionId, conflict.secondConnectionId]
                    .sort()
                    .join(' | '),
            );

        // The two turns from the main road lanes next to the median pass 0.5
        // apart.
        // The turns of the two-lane side road still cross the main road turns
        // in the middle of the junction.
        expect(conflictedPairs).not.toContain(
            [
                'center:east-road:backward:1:north-road:forward:0:left',
                'center:west-road:forward:1:south-road:backward:0:left',
            ]
                .sort()
                .join(' | '),
        );
    });

    it('keeps opposing left turns of two-lane roads in conflict because their paths cross', () => {
        const graph: LaneGraph = createCrossGraph('two-lane', 'two-lane');

        expect(findOpposingLeftTurnConflicts(graph)).toHaveLength(2);
    });

    it.each<VehicleTypeId>(['hatchback', 'sedan'])(
        'drives two opposing left turns at once without braking or overlap (%s)',
        (vehicleTypeId) => {
            const graph: LaneGraph = createCrossGraph('four-lane', 'two-lane');
            const simulation = new VehicleSimulation(graph, null, {
                fixedStepSeconds: STEP_SECONDS,
            });

            expect(
                simulation.spawn(
                    'eastbound',
                    createLeftTurnRoute(
                        graph,
                        'west-road:forward:1',
                        'south-road:backward:0',
                    ),
                    0,
                    2,
                    2,
                    vehicleTypeId,
                ),
            ).not.toBeNull();
            expect(
                simulation.spawn(
                    'westbound',
                    createLeftTurnRoute(
                        graph,
                        'east-road:backward:1',
                        'north-road:forward:0',
                    ),
                    0,
                    2,
                    2,
                    vehicleTypeId,
                ),
            ).not.toBeNull();

            let overlappingStepCount: number = 0;
            let lowestSpeed: number = Number.POSITIVE_INFINITY;

            for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
                simulation.advance(STEP_SECONDS);

                const eastbound: Vehicle | null =
                    simulation.getVehicle('eastbound');
                const westbound: Vehicle | null =
                    simulation.getVehicle('westbound');

                if (
                    eastbound?.movementState !== 'running' ||
                    westbound?.movementState !== 'running'
                ) {
                    continue;
                }

                const eastboundBody: VehicleFootprint | null =
                    createVehicleFootprint(eastbound);
                const westboundBody: VehicleFootprint | null =
                    createVehicleFootprint(westbound);

                if (
                    eastboundBody !== null &&
                    westboundBody !== null &&
                    isVehicleFootprintOverlapping(eastboundBody, westboundBody)
                ) {
                    overlappingStepCount += 1;
                }

                lowestSpeed = Math.min(
                    lowestSpeed,
                    eastbound.speed,
                    westbound.speed,
                );
            }

            expect(simulation.getVehicle('eastbound')?.movementState).toBe(
                'completed',
            );
            expect(simulation.getVehicle('westbound')?.movementState).toBe(
                'completed',
            );
            expect(overlappingStepCount).toBe(0);
            // Neither vehicle had to wait for the other.
            expect(lowestSpeed).toBeGreaterThan(1.9);
        },
    );
});

function findOpposingLeftTurnConflicts(
    graph: LaneGraph,
): readonly IntersectionConflict[] {
    const connectionsById: ReadonlyMap<string, LaneConnection> = new Map(
        graph.connections.map((connection) => [connection.id, connection]),
    );

    return buildIntersectionConflicts(graph).conflicts.filter((conflict) => {
        const first: LaneConnection | undefined = connectionsById.get(
            conflict.firstConnectionId,
        );
        const second: LaneConnection | undefined = connectionsById.get(
            conflict.secondConnectionId,
        );

        return (
            first?.movement === 'left' &&
            second?.movement === 'left' &&
            isOpposingRoadPair(first.sourceLaneId, second.sourceLaneId)
        );
    });
}

/**
 * The west and east roads, and the north and south roads, face each other.
 */
function isOpposingRoadPair(
    firstLaneId: string,
    secondLaneId: string,
): boolean {
    const roadOf: (laneId: string) => string = (laneId: string): string =>
        laneId.split(':')[0];
    const opposite: Readonly<Record<string, string>> = {
        'east-road': 'west-road',
        'north-road': 'south-road',
        'south-road': 'north-road',
        'west-road': 'east-road',
    };

    return opposite[roadOf(firstLaneId)] === roadOf(secondLaneId);
}

function createLeftTurnRoute(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): VehicleRoute {
    const sourceLane: Lane | undefined = graph.lanes.find(
        (lane) => lane.id === sourceLaneId,
    );

    if (sourceLane === undefined) {
        throw new Error(`Expected lane ${sourceLaneId}.`);
    }

    const result: RoutingResult = findShortestRoute(
        graph,
        {
            distance:
                calculateRoadPathLength(sourceLane.centerline) -
                APPROACH_DISTANCE,
            laneId: sourceLaneId,
        },
        { distance: 4, laneId: targetLaneId },
    );

    if (!result.success) {
        throw new Error(`Expected a route to ${targetLaneId}.`);
    }

    return createVehicleRouteSnapshot(result.route);
}

/**
 * Builds a cross where the west-east road and the north-south road meet.
 */
function createCrossGraph(
    mainProfile: RoadProfile,
    sideProfile: RoadProfile,
): LaneGraph {
    return buildLaneGraph({
        nodes: [
            { id: 'west', point: { x: -12, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 12, z: 0 } },
            { id: 'north', point: { x: 0, z: 12 } },
            { id: 'south', point: { x: 0, z: -12 } },
        ],
        segments: [
            {
                id: 'west-road',
                startNodeId: 'west',
                endNodeId: 'center',
                profile: mainProfile,
            },
            {
                id: 'east-road',
                startNodeId: 'center',
                endNodeId: 'east',
                profile: mainProfile,
            },
            {
                id: 'south-road',
                startNodeId: 'south',
                endNodeId: 'center',
                profile: sideProfile,
            },
            {
                id: 'north-road',
                startNodeId: 'center',
                endNodeId: 'north',
                profile: sideProfile,
            },
        ],
    });
}
