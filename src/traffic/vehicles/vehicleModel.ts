import type { RoadPoint } from '#/roads/model';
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
 * Identifies whether a vehicle travels along a lane, a junction connection, or
 * a private access beside the road.
 */
export type VehiclePathKind = 'access' | 'connection' | 'lane';

/**
 * Describes the active path of a vehicle: a directed graph element or an access
 * beside the road.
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
    readonly kind: Exclude<VehiclePathKind, 'access'>;
}

/**
 * Defines an ordered route that vehicle movement can traverse.
 */
export interface VehicleRoute {
    readonly destination?: RoutingLanePosition;
    readonly start?: RoutingLanePosition;
    readonly steps: readonly VehicleRouteStep[];
}
