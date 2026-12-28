import type { MapPose } from '#/roadService/mapPose';

/**
 * Names the vehicles of the road service.
 */
export type ServiceVehicleKind =
    | 'aerial-platform'
    | 'dump-truck'
    | 'line-marker'
    | 'road-roller'
    | 'service-car';

/** Lists all road service vehicles in the order of the starting fleet. */
export const SERVICE_VEHICLE_KINDS: readonly ServiceVehicleKind[] =
    Object.freeze([
        'service-car',
        'dump-truck',
        'road-roller',
        'line-marker',
        'aerial-platform',
    ]);

interface FleetVehicle {
    /** Depot that owns the vehicle, also when it later leaves the lot. */
    readonly depotId: string;
    /** Identifier that is unique on the whole map. */
    readonly id: string;
    readonly kind: ServiceVehicleKind;
    readonly parkingSpaceId: string;
}

/**
 * Describes an available vehicle in its parking space.
 */
export interface ParkedServiceVehicle extends FleetVehicle {
    readonly state: 'parked';
}

/**
 * Describes a vehicle that is busy in a work zone. Its parking space stays
 * reserved.
 */
export interface WorkingServiceVehicle extends FleetVehicle {
    readonly state: 'working';
    readonly workZone: MapPose;
}

/**
 * Describes one vehicle that belongs to a depot.
 */
export type ServiceVehicle = ParkedServiceVehicle | WorkingServiceVehicle;

/**
 * Creates the starting fleet of a depot, one vehicle in each parking space.
 */
export function createStartingFleet(
    depotId: string,
): readonly ServiceVehicle[] {
    return SERVICE_VEHICLE_KINDS.map((kind, index) => ({
        depotId,
        id: `${depotId}-${kind}`,
        kind,
        parkingSpaceId: getParkingSpaceId(index),
        state: 'parked',
    }));
}

/**
 * Returns the stable identifier of a parking space, counted from zero.
 */
export function getParkingSpaceId(index: number): string {
    return `space-${index + 1}`;
}
