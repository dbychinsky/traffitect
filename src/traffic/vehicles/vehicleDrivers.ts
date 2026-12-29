import { fromMilesPerHour } from '#/shared/speed';
import { getStableVehicleFraction } from '#/traffic/vehicles/vehicleMotionPlanning';
import {
    getVehicleTypeDefinition,
    type DriverAggression,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

/**
 * Describes how one driver moves in traffic.
 */
export interface VehicleDriver {
    readonly aggression: DriverAggression;
    readonly desiredSpeed: number;
    /** Time gap that the driver keeps to a moving vehicle ahead. */
    readonly headwaySeconds: number;
    readonly maximumAcceleration: number;
}

/** Contains what a driver of one aggression level accepts. */
interface AggressionTraits {
    readonly headwaySeconds: number;
    /** Speed advantage from which a pass is worth it. */
    readonly minimumSpeedAdvantage: number;
    readonly overtakingProbability: number;
}

/** Speed limit of an ordinary street, for which the speeds of types are set. */
const REFERENCE_SPEED_LIMIT: number = fromMilesPerHour(25);
/** Even the slowest vehicle keeps this share of the speed limit. */
const MINIMUM_LIMIT_SHARE: number = 0.6;

/** Drivers of one type differ by at most this share of their speed. */
export const DRIVER_SPEED_VARIATION: number = 0.05;

const AGGRESSION_TRAITS: Readonly<Record<DriverAggression, AggressionTraits>> =
    {
        1: {
            headwaySeconds: 0.9,
            minimumSpeedAdvantage: Number.POSITIVE_INFINITY,
            overtakingProbability: 0,
        },
        2: {
            headwaySeconds: 0.7,
            minimumSpeedAdvantage: fromMilesPerHour(6),
            overtakingProbability: 0.3,
        },
        3: {
            headwaySeconds: 0.45,
            minimumSpeedAdvantage: fromMilesPerHour(3),
            overtakingProbability: 0.8,
        },
    };

/**
 * Creates the driver of a vehicle.
 *
 * The same key always gives the same driver.
 */
export function createVehicleDriver(
    vehicleTypeId: VehicleTypeId,
    key: string,
): VehicleDriver {
    const { aggression, desiredSpeed, maximumAcceleration } =
        getVehicleTypeDefinition(vehicleTypeId);
    const variation: number =
        (getStableVehicleFraction(`${key}:speed`) * 2 - 1) *
        DRIVER_SPEED_VARIATION;

    return Object.freeze({
        aggression,
        desiredSpeed: desiredSpeed * (1 + variation),
        headwaySeconds: AGGRESSION_TRAITS[aggression].headwaySeconds,
        maximumAcceleration,
    });
}

/**
 * Returns the speed of a driver on a road with a speed limit.
 *
 * A driver differs from every limit by as much as from the limit of an ordinary
 * street.
 */
export function adaptToSpeedLimit(
    desiredSpeed: number,
    speedLimit: number,
): number {
    return Math.max(
        speedLimit + desiredSpeed - REFERENCE_SPEED_LIMIT,
        speedLimit * MINIMUM_LIMIT_SHARE,
    );
}

/**
 * Returns the speed advantage from which a driver considers a pass.
 */
export function getMinimumOvertakingAdvantage(
    aggression: DriverAggression,
): number {
    return AGGRESSION_TRAITS[aggression].minimumSpeedAdvantage;
}

/**
 * Decides whether a driver wants to pass one slower vehicle.
 *
 * The same attempt always has the same result.
 */
export function wantsToOvertake(
    aggression: DriverAggression,
    vehicleId: string,
    leaderId: string,
    attempt: number,
): boolean {
    return (
        getStableVehicleFraction(`${vehicleId}>${leaderId}:${attempt}`) <
        AGGRESSION_TRAITS[aggression].overtakingProbability
    );
}
