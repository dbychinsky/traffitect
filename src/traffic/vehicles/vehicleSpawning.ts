import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import type { RouteSlotId } from '#/state/vehicleRoutingStore';
import type { Vehicle, VehicleRoute } from './vehicleModel';
import { resolveVehicleRoutePaths } from './routePaths';
import { VehicleSimulation } from './vehicleSimulation';

/** Limits the total number of active vehicles in the browser demonstration. */
export const MAX_DEMO_VEHICLE_COUNT: number = 10;
const DEMO_VEHICLE_SPAWN_SPACING: number = 1.45;
const DEMO_VEHICLE_SPAWN_VARIATION: number = 0.12;

/** Describes one immutable route snapshot and its requested vehicle count. */
export interface VehicleRouteSpawnRequest {
    readonly count: number;
    readonly route: VehicleRoute;
    readonly slot: RouteSlotId;
}

/** Reports the result of adding several route fleets in one simulation tick. */
export interface VehicleBatchSpawnResult {
    readonly blockedCount: number;
    readonly vehicles: readonly Vehicle[];
}

/** Creates an immutable route snapshot for a vehicle at spawn time. */
export function createVehicleRouteSnapshot(
    route: CalculatedRoute,
): VehicleRoute {
    return Object.freeze({
        destination: freezeLanePosition(route.destination),
        start: freezeLanePosition(route.start),
        steps: Object.freeze(
            route.steps.map((step) =>
                Object.freeze({ id: step.id, kind: step.kind }),
            ),
        ),
    });
}

/** Returns whether every requested route still resolves on the current graph. */
export function areVehicleRoutesValid(
    graph: LaneGraph,
    requests: readonly VehicleRouteSpawnRequest[],
): boolean {
    return requests.every(
        (request) =>
            resolveVehicleRoutePaths(graph, request.route).length ===
            request.route.steps.length,
    );
}

/** Spawns all requested route fleets before the next fixed simulation step. */
export function spawnVehicleRoutes(
    simulation: VehicleSimulation,
    requests: readonly VehicleRouteSpawnRequest[],
    batchId: number,
    maximumVehicleCount: number = MAX_DEMO_VEHICLE_COUNT,
): VehicleBatchSpawnResult {
    const vehicles: Vehicle[] = [];
    let blockedCount: number = 0;
    let availableSlots: number = Math.max(
        maximumVehicleCount - simulation.getVehicles().length,
        0,
    );

    for (const request of requests) {
        for (let index: number = 0; index < request.count; index += 1) {
            if (availableSlots === 0) {
                blockedCount += 1;
                continue;
            }

            const vehicle: Vehicle | null = simulation.spawn(
                `${request.slot}-${batchId}-${index + 1}`,
                request.route,
                getVehicleSpawnDistance(index),
            );

            if (vehicle === null) {
                blockedCount += 1;
                continue;
            }

            vehicles.push(vehicle);
            availableSlots -= 1;
        }
    }

    return { blockedCount, vehicles: Object.freeze(vehicles) };
}

function freezeLanePosition(
    position: RoutingLanePosition,
): RoutingLanePosition {
    return Object.freeze({ ...position });
}

function getVehicleSpawnDistance(index: number): number {
    return (
        index * DEMO_VEHICLE_SPAWN_SPACING +
        (index % 3) * DEMO_VEHICLE_SPAWN_VARIATION
    );
}
