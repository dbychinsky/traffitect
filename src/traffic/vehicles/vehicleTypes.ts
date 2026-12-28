/**
 * Identifies a passenger car type of the ordinary traffic.
 */
export type PassengerVehicleTypeId = 'hatchback' | 'sedan';

/**
 * Identifies a registered vehicle type.
 */
export type VehicleTypeId = PassengerVehicleTypeId | 'service-car';

/**
 * Identifies the broad category of a vehicle.
 */
export type VehicleCategory = 'passenger-car' | 'road-service';

/**
 * Defines immutable physical data for one vehicle type.
 */
export interface VehicleTypeDefinition {
    readonly category: VehicleCategory;
    readonly displayName: string;
    readonly height: number;
    readonly id: VehicleTypeId;
    readonly length: number;
    readonly width: number;
}

/**
 * Contains all vehicle types available to the simulation.
 */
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
    // Only a road service depot sends this type into the traffic.
    'service-car': Object.freeze({
        category: 'road-service',
        displayName: 'Service car',
        height: 0.24,
        id: 'service-car',
        length: 0.78,
        width: 0.33,
    }),
});

/**
 * Describes the body size of a vehicle in world units.
 */
export interface VehicleBodyDimensions {
    readonly length: number;
    readonly width: number;
}

/**
 * Returns the largest length and the largest width among registered vehicle
 * types, optionally limited to the types that match a filter.
 */
export function getLargestVehicleDimensions(
    filter: (type: VehicleTypeDefinition) => boolean = () => true,
): VehicleBodyDimensions {
    return Object.freeze(
        Object.values(VEHICLE_TYPES)
            .filter(filter)
            .reduce<VehicleBodyDimensions>(
                (largest, type) => ({
                    length: Math.max(largest.length, type.length),
                    width: Math.max(largest.width, type.width),
                }),
                { length: 0, width: 0 },
            ),
    );
}

/**
 * Contains the length and width of the largest registered vehicle of any
 * category.
 */
export const LARGEST_VEHICLE_DIMENSIONS: VehicleBodyDimensions =
    getLargestVehicleDimensions();

/**
 * Contains the length and width of the largest registered passenger car.
 */
export const LARGEST_PASSENGER_CAR_DIMENSIONS: VehicleBodyDimensions =
    getLargestVehicleDimensions((type) => type.category === 'passenger-car');

/**
 * Identifies the default type used when a spawn does not select one.
 */
export const DEFAULT_VEHICLE_TYPE_ID: VehicleTypeId = 'hatchback';

/**
 * Returns whether a runtime value identifies a registered vehicle type.
 */
export function isVehicleTypeId(value: string): value is VehicleTypeId {
    return Object.prototype.hasOwnProperty.call(VEHICLE_TYPES, value);
}

/**
 * Returns the immutable definition for a registered vehicle type.
 */
export function getVehicleTypeDefinition(
    vehicleTypeId: VehicleTypeId,
): VehicleTypeDefinition {
    return VEHICLE_TYPES[vehicleTypeId];
}
