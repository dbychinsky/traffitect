import type { VehicleTypeId } from '#/traffic/vehicles/vehicleTypes';
import type { TrafficSign } from '#/roads/trafficSigns';

/**
 * Reports junction admission and clearance events collected by the simulation.
 */
export interface JunctionSimulationMetrics {
    readonly blockedExitAdmissionDenials: number;
    readonly deadlockBreakResolutions: number;
    readonly priorityCycleResolutions: number;
    readonly successfulJunctionExits: number;
    readonly totalJunctionAdmissions: number;
}

/**
 * Configures deterministic movement for a vehicle simulation instance.
 */
export interface VehicleSimulationOptions {
    /**
     * Semantic signs that control junction admission for this simulation.
     */
    readonly trafficSigns?: readonly TrafficSign[];
    readonly comfortableBrakingDeceleration?: number;
    readonly maximumAcceleration?: number;
    readonly minimumFollowingGap?: number;
    readonly minimumReactionDelaySeconds?: number;
    readonly maximumReactionDelaySeconds?: number;
    readonly fixedStepSeconds?: number;
    readonly speed?: number;
    /**
     * Sets how long a standing vehicle waits at a junction before it searches
     * for a detour.
     * Defaults to 60 simulated seconds.
     */
    readonly rerouteWaitSeconds?: number;
    /**
     * Standstill time after which a cycle of mutually waiting vehicles is
     * resolved by removing one of them.
     */
    readonly gridlockStandstillSeconds?: number;
    /**
     * Selects the type used by legacy spawns without an explicit type.
     */
    readonly defaultVehicleTypeId?: VehicleTypeId;
    /**
     * Compatibility length used only by legacy spawns without an explicit type.
     */
    readonly vehicleLength?: number;
    /**
     * Compatibility width used only by legacy spawns without an explicit type.
     */
    readonly vehicleWidth?: number;
}
