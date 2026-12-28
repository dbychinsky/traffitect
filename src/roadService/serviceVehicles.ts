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

/**
 * Describes one vehicle that belongs to a depot.
 */
export interface ServiceVehicle {
    /** Depot that owns the vehicle, also when it later leaves the lot. */
    readonly depotId: string;
    /** Identifier that is unique on the whole map. */
    readonly id: string;
    readonly kind: ServiceVehicleKind;
    readonly parkingSpaceId: string;
    /**
     * State in the map. A trip belongs to the running simulation, so a loaded
     * map always starts with a parked vehicle.
     */
    readonly state: 'parked';
}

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
