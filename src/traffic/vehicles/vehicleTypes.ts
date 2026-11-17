/** Identifies a registered vehicle type. */
export type VehicleTypeId = 'hatchback' | 'sedan';

/** Identifies the broad category used by the current passenger vehicles. */
export type VehicleCategory = 'passenger-car';

/** Defines immutable physical data for one vehicle type. */
export interface VehicleTypeDefinition {
    readonly category: VehicleCategory;
    readonly displayName: string;
    readonly height: number;
    readonly id: VehicleTypeId;
    readonly length: number;
    readonly width: number;
}

/** Contains all vehicle types available to the simulation. */
export const VEHICLE_TYPES: Readonly<
    Record<VehicleTypeId, VehicleTypeDefinition>
> = Object.freeze({
    hatchback: Object.freeze({
        category: 'passenger-car',
        displayName: 'Hatchback',
        height: 0.19,
        id: 'hatchback',
        length: 0.7,
        width: 0.31,
    }),
    sedan: Object.freeze({
        category: 'passenger-car',
        displayName: 'Sedan',
        height: 0.18,
        id: 'sedan',
        length: 0.82,
        width: 0.33,
    }),
});

/** Identifies the default type used when a spawn does not select one. */
export const DEFAULT_VEHICLE_TYPE_ID: VehicleTypeId = 'hatchback';

/** Returns whether a runtime value identifies a registered vehicle type. */
export function isVehicleTypeId(value: string): value is VehicleTypeId {
    return Object.prototype.hasOwnProperty.call(VEHICLE_TYPES, value);
}

/** Returns the immutable definition for a registered vehicle type. */
export function getVehicleTypeDefinition(
    vehicleTypeId: VehicleTypeId,
): VehicleTypeDefinition {
    return VEHICLE_TYPES[vehicleTypeId];
}
