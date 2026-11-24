import { describe, expect, it } from 'vitest';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { VehicleRoute, Vehicle } from '#/traffic/vehicles/vehicleModel';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { RoutingResult } from '#/traffic/routing/model';

const STEP_SECONDS: number = 1 / 30;
const DURATION_SECONDS: number = 150;
const SIDE_INTERVAL_SECONDS: number = 5;
const MAIN_LANE_ID: string = 'west-road:forward:0';
const SIDE_LANE_ID: string = 'north-road:forward:0';
const TARGET_LANE_ID: string = 'east-road:forward:0';
/**
 * A main road vehicle that drops below this speed near the junction braked.
 */
const BRAKING_SPEED: number = 1.6;
/**
 * Only the last stretch before the junction counts as near.
 */
const NEAR_JUNCTION_PROGRESS: number = 3;

interface FlowResult {
    readonly brakingMainVehicleIds: readonly string[];
    readonly completedSideVehicleCount: number;
    /**
     * Vehicles that flashed their headlights to let a vehicle go first.
     */
    readonly flashingVehicleIds: ReadonlySet<string>;
    readonly spawnedSideVehicleCount: number;
}

describe('road weight in a continuous flow', () => {
    it('keeps the heavy road moving and still lets the light road through when gaps are long', () => {
        const result: FlowResult = runFlow(11);

        expect(result.brakingMainVehicleIds).toEqual([]);
        expect(result.flashingVehicleIds.size).toBe(0);
        expect(result.completedSideVehicleCount).toBeGreaterThanOrEqual(
            result.spawnedSideVehicleCount - 2,
        );
    });

    it('lets the light road through a dense heavy stream by courtesy', () => {
        const result: FlowResult = runFlow(5);

        expect(result.completedSideVehicleCount).toBeGreaterThanOrEqual(
            result.spawnedSideVehicleCount - 3,
        );
    });

    it('makes a steady heavy stream that leaves no gap let long-waiting light road vehicles go and flash their headlights', () => {
        const result: FlowResult = runFlow(3);

        // Without courtesy no light road vehicle gets through in this flow.
        expect(result.completedSideVehicleCount).toBeGreaterThanOrEqual(10);
        expect(result.flashingVehicleIds.size).toBeGreaterThan(0);
        expect(
            [...result.flashingVehicleIds].every((id) =>
                id.startsWith('main-'),
            ),
        ).toBe(true);
    });
});

function runFlow(mainIntervalSeconds: number): FlowResult {
    const graph: LaneGraph = createJunctionGraph();
    const simulation = new VehicleSimulation(graph, null, {
        fixedStepSeconds: STEP_SECONDS,
        // The detour search would send held back vehicles elsewhere.
        rerouteWaitSeconds: Number.MAX_SAFE_INTEGER,
    });
    const mainRoute: VehicleRoute = createRoute(MAIN_LANE_ID);
    const sideRoute: VehicleRoute = createRoute(SIDE_LANE_ID);
    const mainStepInterval: number = Math.round(
        mainIntervalSeconds / STEP_SECONDS,
    );
    const sideStepInterval: number = Math.round(
        SIDE_INTERVAL_SECONDS / STEP_SECONDS,
    );
    const lowestSpeedByMainVehicle: Map<string, number> = new Map();
    const flashingVehicleIds: Set<string> = new Set();
    let mainCount: number = 0;
    let spawnedSideVehicleCount: number = 0;

    for (
        let step: number = 0;
        step < DURATION_SECONDS / STEP_SECONDS;
        step += 1
    ) {
        if (step % mainStepInterval === 0) {
            simulation.spawn(`main-${mainCount}`, mainRoute, 0, 2, 2);
            mainCount += 1;
        }

        // The side vehicles start a little later than the main ones.
        if (
            step % sideStepInterval === Math.round(0.5 / STEP_SECONDS) &&
            simulation.spawn(
                `side-${spawnedSideVehicleCount}`,
                sideRoute,
                0,
                2,
                2,
            ) !== null
        ) {
            spawnedSideVehicleCount += 1;
        }

        simulation.advance(STEP_SECONDS);

        for (const vehicle of simulation.getVehicles()) {
            if (
                vehicle.id.startsWith('main-') &&
                vehicle.path?.kind === 'lane' &&
                vehicle.path.id === MAIN_LANE_ID &&
                vehicle.progress > NEAR_JUNCTION_PROGRESS
            ) {
                lowestSpeedByMainVehicle.set(
                    vehicle.id,
                    Math.min(
                        lowestSpeedByMainVehicle.get(vehicle.id) ??
                            Number.POSITIVE_INFINITY,
                        vehicle.speed,
                    ),
                );
            }
        }

        for (const [vehicleId, signals] of simulation.getVehicleSignals()) {
            if (signals.headlightFlash) {
                flashingVehicleIds.add(vehicleId);
            }
        }
    }

    let completedSideVehicleCount: number = 0;

    for (let index: number = 0; index < spawnedSideVehicleCount; index += 1) {
        if (
            simulation.getVehicle(`side-${index}`)?.movementState ===
            'completed'
        ) {
            completedSideVehicleCount += 1;
        }
    }

    return {
        brakingMainVehicleIds: [...lowestSpeedByMainVehicle.entries()]
            .filter(([, speed]) => speed < BRAKING_SPEED)
            .map(([id]) => id),
        completedSideVehicleCount,
        flashingVehicleIds,
        spawnedSideVehicleCount,
    };

    function createRoute(fromLaneId: string): VehicleRoute {
        const result: RoutingResult = findShortestRoute(
            graph,
            { distance: 0, laneId: fromLaneId },
            { distance: 5, laneId: TARGET_LANE_ID },
        );

        if (!result.success) {
            throw new Error(`Expected a route from ${fromLaneId}.`);
        }

        return createVehicleRouteSnapshot(result.route);
    }
}

/**
 * A four-lane main road meets a two-lane side road in a T junction.
 */
function createJunctionGraph(): LaneGraph {
    return buildLaneGraph({
        nodes: [
            { id: 'west', point: { x: -14, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 14, z: 0 } },
            { id: 'north', point: { x: 0, z: 14 } },
        ],
        segments: [
            {
                id: 'west-road',
                startNodeId: 'west',
                endNodeId: 'center',
                profile: 'four-lane',
            },
            {
                id: 'east-road',
                startNodeId: 'center',
                endNodeId: 'east',
                profile: 'four-lane',
            },
            {
                id: 'north-road',
                startNodeId: 'north',
                endNodeId: 'center',
                profile: 'two-lane',
            },
        ],
    });
}

describe('left turn against an oncoming right turn', () => {
    it.each([0, 0.5, 1, 1.5, 2, 3])(
        'never makes the right turn brake when it starts %s s after the left turn',
        (delaySeconds) => {
            const graph: LaneGraph = createEqualCrossGraph();
            const simulation = new VehicleSimulation(graph, null, {
                fixedStepSeconds: STEP_SECONDS,
                rerouteWaitSeconds: Number.MAX_SAFE_INTEGER,
            });
            // Left turns use the lane next to the median, right turns the outer
            // lane.
            const leftRoute: VehicleRoute = createTurnRoute(
                graph,
                'west-road:forward:1',
            );
            const rightRoute: VehicleRoute = createTurnRoute(
                graph,
                'east-road:backward:0',
            );
            let lowestRightSpeed: number = Number.POSITIVE_INFINITY;

            simulation.spawn('left', leftRoute, 0, 2, 2);

            for (let step: number = 0; step < 25 / STEP_SECONDS; step += 1) {
                if (step === Math.round(delaySeconds / STEP_SECONDS)) {
                    simulation.spawn('right', rightRoute, 0, 2, 2);
                }

                simulation.advance(STEP_SECONDS);

                const right: Vehicle | null = simulation.getVehicle('right');

                if (
                    right?.movementState === 'running' &&
                    right.path?.kind === 'lane' &&
                    right.path.id === 'east-road:backward:0' &&
                    right.progress > NEAR_JUNCTION_PROGRESS
                ) {
                    lowestRightSpeed = Math.min(lowestRightSpeed, right.speed);
                }
            }

            expect(lowestRightSpeed).toBeGreaterThan(BRAKING_SPEED);
            expect(simulation.getVehicle('left')?.movementState).toBe(
                'completed',
            );
            expect(simulation.getVehicle('right')?.movementState).toBe(
                'completed',
            );
        },
    );
});

/**
 * Two equal roads cross.
 * Left of the west road and right of the east road merge.
 */
function createEqualCrossGraph(): LaneGraph {
    return buildLaneGraph({
        nodes: [
            { id: 'west', point: { x: -14, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 14, z: 0 } },
            { id: 'north', point: { x: 0, z: 14 } },
            { id: 'south', point: { x: 0, z: -14 } },
        ],
        segments: [
            {
                id: 'west-road',
                startNodeId: 'west',
                endNodeId: 'center',
                profile: 'four-lane',
            },
            {
                id: 'east-road',
                startNodeId: 'center',
                endNodeId: 'east',
                profile: 'four-lane',
            },
            {
                id: 'south-road',
                startNodeId: 'south',
                endNodeId: 'center',
                profile: 'two-lane',
            },
            {
                id: 'north-road',
                startNodeId: 'center',
                endNodeId: 'north',
                profile: 'two-lane',
            },
        ],
    });
}

/**
 * Both turns end in the same lane of the south road.
 */
function createTurnRoute(graph: LaneGraph, startLaneId: string): VehicleRoute {
    const result: RoutingResult = findShortestRoute(
        graph,
        { distance: 0, laneId: startLaneId },
        { distance: 5, laneId: 'south-road:backward:0' },
    );

    if (!result.success) {
        throw new Error(`Expected a route from ${startLaneId}.`);
    }

    return createVehicleRouteSnapshot(result.route);
}
