import { fromMilesPerHour } from '#/shared/speed';

/**
 * Identifies a registered vehicle type.
 */
export type VehicleTypeId =
    | 'ambulance'
    | 'bus'
    | 'coupe'
    | 'fire-engine'
    | 'hatchback'
    | 'ladder-truck'
    | 'minivan'
    | 'police-sedan'
    | 'police-suv'
    | 'sedan'
    | 'truck';

/**
 * Identifies the broad category of a vehicle type.
 */
export type VehicleCategory =
    'emergency-vehicle' | 'heavy-vehicle' | 'passenger-car';

/**
 * Describes how strongly a driver wants to pass slower vehicles: 1 is calm, 2
 * is normal, and 3 is aggressive.
 */
export type DriverAggression = 1 | 2 | 3;

/**
 * Defines immutable physical data for one vehicle type.
 */
export interface VehicleTypeDefinition {
    readonly aggression: DriverAggression;
    readonly category: VehicleCategory;
    /** Average free-driving speed of the drivers of this type. */
    readonly desiredSpeed: number;
    readonly displayName: string;
    readonly height: number;
    readonly id: VehicleTypeId;
    readonly length: number;
    readonly maximumAcceleration: number;
    /** Share of this type among automatic vehicles of its category. */
    readonly share: number;
    readonly width: number;
}

/**
 * Contains all vehicle types available to the simulation.
 */
export const VEHICLE_TYPES: Readonly<
    Record<VehicleTypeId, VehicleTypeDefinition>
> = Object.freeze({
    ambulance: Object.freeze({
        aggression: 2,
        category: 'emergency-vehicle',
        desiredSpeed: fromMilesPerHour(34),
        displayName: 'Ambulance',
        height: 0.41,
        id: 'ambulance',
        length: 0.92,
        maximumAcceleration: 1.5,
        share: 1,
        width: 0.37,
    }),
    bus: Object.freeze({
        aggression: 1,
        category: 'heavy-vehicle',
        desiredSpeed: fromMilesPerHour(22),
        displayName: 'Bus',
        height: 0.5,
        id: 'bus',
        length: 1.7,
        maximumAcceleration: 0.8,
        share: 1,
        width: 0.42,
    }),
    coupe: Object.freeze({
        aggression: 3,
        category: 'passenger-car',
        desiredSpeed: fromMilesPerHour(37),
        displayName: 'Sports coupe',
        height: 0.17,
        id: 'coupe',
        length: 0.78,
        maximumAcceleration: 1.8,
        share: 8,
        width: 0.33,
    }),
    'fire-engine': Object.freeze({
        aggression: 2,
        category: 'emergency-vehicle',
        desiredSpeed: fromMilesPerHour(31),
        displayName: 'Fire engine',
        height: 0.49,
        id: 'fire-engine',
        length: 1.3,
        maximumAcceleration: 1.1,
        share: 1,
        width: 0.42,
    }),
    hatchback: Object.freeze({
        aggression: 2,
        category: 'passenger-car',
        desiredSpeed: fromMilesPerHour(25),
        displayName: 'Hatchback',
        height: 0.19,
        id: 'hatchback',
        length: 0.7,
        maximumAcceleration: 1.2,
        share: 25,
        width: 0.31,
    }),
    'ladder-truck': Object.freeze({
        aggression: 2,
        category: 'emergency-vehicle',
        desiredSpeed: fromMilesPerHour(29),
        displayName: 'Ladder truck',
        height: 0.62,
        id: 'ladder-truck',
        length: 1.55,
        maximumAcceleration: 0.9,
        share: 1,
        width: 0.42,
    }),
    minivan: Object.freeze({
        aggression: 2,
        category: 'passenger-car',
        desiredSpeed: fromMilesPerHour(26),
        displayName: 'Minivan',
        height: 0.29,
        id: 'minivan',
        length: 0.82,
        maximumAcceleration: 1.1,
        share: 20,
        width: 0.33,
    }),
    'police-sedan': Object.freeze({
        aggression: 2,
        category: 'emergency-vehicle',
        desiredSpeed: fromMilesPerHour(36),
        displayName: 'Police sedan',
        height: 0.23,
        id: 'police-sedan',
        length: 0.84,
        maximumAcceleration: 1.8,
        share: 1,
        width: 0.34,
    }),
    'police-suv': Object.freeze({
        aggression: 2,
        category: 'emergency-vehicle',
        desiredSpeed: fromMilesPerHour(35),
        displayName: 'Police SUV',
        height: 0.28,
        id: 'police-suv',
        length: 0.84,
        maximumAcceleration: 1.7,
        share: 1,
        width: 0.34,
    }),
    sedan: Object.freeze({
        aggression: 2,
        category: 'passenger-car',
        desiredSpeed: fromMilesPerHour(28),
        displayName: 'Sedan',
        height: 0.18,
        id: 'sedan',
        length: 0.82,
        maximumAcceleration: 1.3,
        share: 35,
        width: 0.33,
    }),
    truck: Object.freeze({
        aggression: 1,
        category: 'heavy-vehicle',
        desiredSpeed: fromMilesPerHour(20),
        displayName: 'Truck',
        height: 0.51,
        id: 'truck',
        length: 1.4,
        maximumAcceleration: 0.7,
        share: 2,
        width: 0.42,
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

/**
 * Returns whether a type is a bus or a truck, which stays on the highway.
 */
export function isHeavyVehicle(vehicleTypeId: VehicleTypeId): boolean {
    return VEHICLE_TYPES[vehicleTypeId].category === 'heavy-vehicle';
}

/**
 * Selects an automatic vehicle type of one category by its share.
 *
 * The fraction lies between 0 and 1.
 */
export function selectVehicleTypeId(
    category: VehicleCategory,
    fraction: number,
): VehicleTypeId {
    const types: readonly VehicleTypeDefinition[] = Object.values(
        VEHICLE_TYPES,
    ).filter((type) => type.category === category);
    let remaining: number =
        fraction * types.reduce((total, { share }) => total + share, 0);
    for (const { id, share } of types) {
        remaining -= share;
        if (remaining < 0) return id;
    }

    return types[types.length - 1].id;
}
