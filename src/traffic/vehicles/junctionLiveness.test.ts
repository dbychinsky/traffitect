import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
    type InsertRoadSegmentResult,
} from '#/roads/network';
import { buildIntersectionConflicts } from '#/traffic/intersections';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { IntersectionConflict } from '#/traffic/intersections/intersectionConflicts';

/**
 * Two opposite right turns at the tight junction hub of the fixture.
 */
const RIGHT_TURN_FROM_SOUTH_ARM: string =
    'node-6:segment-3:forward:0:segment-6:backward:0:right';
const RIGHT_TURN_FROM_EAST_ARM: string =
    'node-6:segment-8:forward:0:segment-3:backward:0:right';
const STEP_SECONDS: number = 1 / 30;
/**
 * A vehicle that stands this long counts as stalled.
 */
const STALLED_VEHICLE_SECONDS: number = 30;
/**
 * A deadlock inside a junction freezes vehicles there for the rest of the run.
 */
const MAXIMUM_STANDSTILL_INSIDE_JUNCTION_SECONDS: number = 30;
/**
 * A queue stalls a few vehicles, a deadlock stalls dozens.
 */
const MAXIMUM_STALLED_VEHICLE_COUNT: number = 25;

describe('tight junction liveness', () => {
    it('treats movements whose vehicle bodies overlap as conflicting', () => {
        const graph: LaneGraph = createHubGraph();
        const conflict: IntersectionConflict | undefined =
            buildIntersectionConflicts(graph).conflicts.find(
                (candidate) =>
                    [
                        candidate.firstConnectionId,
                        candidate.secondConnectionId,
                    ].includes(RIGHT_TURN_FROM_SOUTH_ARM) &&
                    [
                        candidate.firstConnectionId,
                        candidate.secondConnectionId,
                    ].includes(RIGHT_TURN_FROM_EAST_ARM),
            );

        expect(conflict?.type).toBe('shared-space');
    });

    it('keeps automatic traffic moving at a hub of tight junctions', () => {
        const graph: LaneGraph = createHubGraph();
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: STEP_SECONDS,
        });
        const generator = new AutomaticTrafficGenerator(graph, {
            fixedStepSeconds: STEP_SECONDS,
            maximumActiveVehicleCount: 20,
            seed: 29,
            spawnIntervalSeconds: 1,
        });
        const standstillSeconds: Map<string, number> = new Map();
        const stalledVehicleIds: Set<string> = new Set();
        let longestStandstillInsideJunctionSeconds: number = 0;

        for (let step: number = 0; step < 240 / STEP_SECONDS; step += 1) {
            generator.advance(STEP_SECONDS, simulation);
            simulation.advance(STEP_SECONDS);

            for (const vehicle of simulation.getVehicles()) {
                const seconds: number =
                    vehicle.speed < 0.05
                        ? (standstillSeconds.get(vehicle.id) ?? 0) +
                          STEP_SECONDS
                        : 0;

                standstillSeconds.set(vehicle.id, seconds);

                if (seconds > STALLED_VEHICLE_SECONDS) {
                    stalledVehicleIds.add(vehicle.id);
                }

                if (vehicle.path?.kind === 'connection') {
                    longestStandstillInsideJunctionSeconds = Math.max(
                        longestStandstillInsideJunctionSeconds,
                        seconds,
                    );
                }
            }
        }

        // Vehicles that wait in a queue are not a deadlock, but a deadlock
        // freezes vehicles inside a junction and then a whole queue behind
        // them.
        expect(longestStandstillInsideJunctionSeconds).toBeLessThan(
            MAXIMUM_STANDSTILL_INSIDE_JUNCTION_SECONDS,
        );
        expect(stalledVehicleIds.size).toBeLessThan(
            MAXIMUM_STALLED_VEHICLE_COUNT,
        );
        expect(simulation.getCompletedVehicleCount()).toBeGreaterThan(100);
    }, 120_000);
});

function createHubGraph(): LaneGraph {
    const roads: readonly [RoadPoint, RoadPoint, RoadProfile][] = [
        [{ x: -14, z: 0 }, { x: 14, z: 0 }, 'four-lane'],
        [{ x: 0, z: 0 }, { x: 0, z: 14 }, 'two-lane'],
        [{ x: -6, z: 0 }, { x: 0, z: 8 }, 'two-lane'],
        [{ x: 6, z: 0 }, { x: 0, z: 8 }, 'two-lane'],
    ];
    let network: RoadNetwork = createRoadNetwork();

    for (const [start, end, profile] of roads) {
        const result: InsertRoadSegmentResult = insertRoadSegment(
            network,
            null,
            start,
            null,
            end,
            profile,
        );

        if (!result.success) {
            throw new Error(`Failed to build the hub fixture: ${result.error}`);
        }

        network = result.network;
    }

    return buildLaneGraph(network);
}
