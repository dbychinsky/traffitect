import type { RoadNetwork } from '#/roads/network';
import { isHighwayProfile } from '#/roads/model';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type { CalculatedRoute } from '#/traffic/routing/model';
import { getStableVehicleFraction } from '#/traffic/vehicles/vehicleMotionPlanning';
import {
    selectVehicleTypeId,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

/** Share of buses and trucks among the vehicles that pass a town. */
export const HEAVY_VEHICLE_SHARE: number = 0.4;

/**
 * Returns whether a route never leaves the highway.
 */
export function isHighwayRoute(
    network: RoadNetwork,
    graph: LaneGraph,
    route: CalculatedRoute,
): boolean {
    const laneIds: ReadonlySet<string> = new Set(
        route.steps.filter(({ kind }) => kind === 'lane').map(({ id }) => id),
    );
    const segmentIds: ReadonlySet<string> = new Set(
        graph.lanes
            .filter(({ id }) => laneIds.has(id))
            .map(({ segmentId }) => segmentId),
    );

    return (
        segmentIds.size > 0 &&
        network.segments
            .filter(({ id }) => segmentIds.has(id))
            .every(({ profile }) => isHighwayProfile(profile))
    );
}

/**
 * Returns the bus or the truck of a trip on the highway, or undefined for a
 * trip in a passenger car.
 *
 * The same trip always uses the same vehicle.
 */
export function selectHeavyVehicleTypeId(
    tripKey: string,
): VehicleTypeId | undefined {
    const fraction: number = getStableVehicleFraction(`${tripKey}:heavy`);

    return fraction < HEAVY_VEHICLE_SHARE
        ? selectVehicleTypeId('heavy-vehicle', fraction / HEAVY_VEHICLE_SHARE)
        : undefined;
}
