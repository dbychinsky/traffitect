import type { RoadPoint, RoadSegmentId } from '#/roads/model';
import type { LaneConnectionId, LaneId } from '#/traffic/lanes/laneGraph';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import type { VehicleTypeId } from '#/traffic/vehicles/vehicleTypes';

/**
 * Defines the legacy compatibility length for callers without a vehicle type.
 */
export const DEFAULT_VEHICLE_LENGTH: number = 0.48;

/**
 * Defines the legacy compatibility width for callers without a vehicle type.
 */
export const DEFAULT_VEHICLE_WIDTH: number = 0.28;

/**
 * Identifies one simulated vehicle.
 */
export type VehicleId = string;

/**
 * Identifies whether a vehicle travels along a lane or a junction connection.
 */
export type VehiclePathKind = 'lane' | 'connection';

/**
 * Describes the active directed graph element used by a vehicle.
 */
export interface VehiclePathLocation {
    readonly id: LaneId | LaneConnectionId;
    readonly kind: VehiclePathKind;
}

/**
 * Describes the lifecycle state of one simulated vehicle.
 */
export type VehicleMovementState =
    'running' | 'paused' | 'completed' | 'unavailable';

/**
 * Contains the movement state that rendering reads from the simulation.
 */
export interface Vehicle {
    readonly comfortableBrakingDeceleration: number;
    readonly desiredSpeed: number;
    readonly headingRadians: number;
    /** Time gap to a moving vehicle ahead. Drivers with it join the flow. */
    readonly headwaySeconds?: number;
    readonly id: VehicleId;
    readonly length: number;
    readonly width: number;
    readonly maximumAcceleration: number;
    readonly minimumFollowingGap: number;
    readonly movementState: VehicleMovementState;
    readonly path: VehiclePathLocation | null;
    readonly position: RoadPoint | null;
    readonly progress: number;
    readonly speed: number;
    readonly vehicleTypeId: VehicleTypeId;
}

/**
 * Represents one lane or connection element in a resolved vehicle route.
 */
export interface VehicleRouteStep {
    readonly id: LaneId | LaneConnectionId;
    readonly kind: VehiclePathKind;
}

/**
 * Defines an ordered route that vehicle movement can traverse.
 */
export interface VehicleRoute {
    readonly destination?: RoutingLanePosition;
    /** Roads that the driver plans to use after a lane change. */
    readonly plannedSegmentIds?: readonly RoadSegmentId[];
    readonly start?: RoutingLanePosition;
    readonly steps: readonly VehicleRouteStep[];
}
