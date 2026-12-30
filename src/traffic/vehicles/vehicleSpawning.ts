import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import type { RouteSlotId } from '#/state/vehicleRoutingStore';
import type { Vehicle, VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import {
    getVehicleTypeDefinition,
    LARGEST_PASSENGER_CAR_DIMENSIONS,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import {
    DEFAULT_MINIMUM_FOLLOWING_GAP,
    MAX_FOLLOWING_GAP_VARIATION,
} from '#/traffic/vehicles/vehicleSimulationConstants';

/**
 * Limits the number of vehicles requested for one manually configured route.
 */
export const MAX_ROUTE_VEHICLE_COUNT: number = 50;
const SPAWN_CLEARANCE_BUFFER: number = 0.02;
const MAX_PASSENGER_CAR_LENGTH: number =
    LARGEST_PASSENGER_CAR_DIMENSIONS.length;

/**
 * Describes one immutable route snapshot and its requested vehicle count.
 */
export interface VehicleRouteSpawnRequest {
    readonly count: number;
    readonly route: VehicleRoute;
    readonly slot: RouteSlotId;
    readonly vehicleTypeId?: VehicleTypeId;
}

/**
 * Reports the result of adding several route fleets in one simulation tick.
 */
export interface VehicleBatchSpawnResult {
    readonly blockedCount: number;
    readonly vehicles: readonly Vehicle[];
}

/**
 * Creates an immutable route snapshot for a vehicle at spawn time.
 */
export function createVehicleRouteSnapshot(
    route: CalculatedRoute,
): VehicleRoute {
    return Object.freeze({
        destination: freezeLanePosition(route.destination),
        ...(route.plannedSegmentIds === undefined
            ? {}
            : { plannedSegmentIds: route.plannedSegmentIds }),
        start: freezeLanePosition(route.start),
        steps: Object.freeze(
            route.steps.map((step) =>
                Object.freeze({ id: step.id, kind: step.kind }),
            ),
        ),
    });
}

/**
 * Returns whether every requested route still resolves on the current graph.
 */
export function hasValidVehicleRoutes(
    graph: LaneGraph,
    requests: readonly VehicleRouteSpawnRequest[],
): boolean {
    return requests.every(
        (request) =>
            resolveVehicleRoutePaths(graph, request.route).length ===
            request.route.steps.length,
    );
}

/**
 * Spawns all requested route fleets before the next fixed simulation step.
 */
export function spawnVehicleRoutes(
    simulation: VehicleSimulation,
    requests: readonly VehicleRouteSpawnRequest[],
    batchId: number,
    maximumActiveVehicleCount: number = Number.POSITIVE_INFINITY,
): VehicleBatchSpawnResult {
    const vehicles: Vehicle[] = [];
    let blockedCount: number = 0;

    for (const request of requests) {
        for (let index: number = 0; index < request.count; index += 1) {
            if (simulation.getVehicles().length >= maximumActiveVehicleCount) {
                blockedCount += 1;
                continue;
            }

            const vehicle: Vehicle | null = simulation.spawn(
                `${request.slot}-${batchId}-${index + 1}`,
                request.route,
                getVehicleSpawnDistance(index, request.vehicleTypeId),
                undefined,
                undefined,
                request.vehicleTypeId,
            );

            if (vehicle === null) {
                blockedCount += 1;
                continue;
            }

            vehicles.push(vehicle);
        }
    }

    return { blockedCount, vehicles: Object.freeze(vehicles) };
}

function freezeLanePosition(
    position: RoutingLanePosition,
): RoutingLanePosition {
    return Object.freeze({ ...position });
}

function getVehicleSpawnDistance(
    index: number,
    vehicleTypeId: VehicleTypeId | undefined,
): number {
    const vehicleLength: number =
        vehicleTypeId === undefined
            ? MAX_PASSENGER_CAR_LENGTH
            : getVehicleTypeDefinition(vehicleTypeId).length;
    const spacing: number =
        vehicleLength +
        DEFAULT_MINIMUM_FOLLOWING_GAP +
        MAX_FOLLOWING_GAP_VARIATION +
        SPAWN_CLEARANCE_BUFFER;

    return index * spacing;
}
