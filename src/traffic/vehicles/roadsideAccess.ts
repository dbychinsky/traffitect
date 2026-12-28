import type { RoadPoint } from '#/roads/model';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import type { TurnSignalSide } from '#/traffic/vehicles/signals/vehicleSignals';

/**
 * Describes one continuous movement beside the road.
 */
export interface RoadsidePath {
    /** Points in the order of movement. */
    readonly points: readonly RoadPoint[];
    /** Whether the vehicle drives backward along the points. */
    readonly isReversed: boolean;
}

/**
 * Connects a private place beside the road with one lane.
 *
 * An exit has one path that ends on the lane. An entrance starts on the lane.
 */
export interface RoadsideAccess {
    readonly id: string;
    readonly lane: RoutingLanePosition;
    readonly paths: readonly RoadsidePath[];
    /**
     * Length of the part between the lane position and the line where a
     * vehicle does not disturb the traffic.
     */
    readonly roadDistance: number;
    readonly turn: TurnSignalSide;
}

/**
 * Names the part of a trip that starts and ends beside the road.
 *
 * - `leaving`: on the way to the road, still outside the traffic.
 * - `merging`: has a gap and joins the lane.
 * - `road`: an ordinary vehicle on the road network.
 * - `entering`: leaves the lane and drives to its place.
 * - `backing`: returns to its place without reaching the road.
 */
export type RoadsideTripStage =
    'backing' | 'entering' | 'leaving' | 'merging' | 'road';

/**
 * Describes whether the vehicle follows a route to the trip destination.
 */
export type RoadsideRouteState = 'pending' | 'planned' | 'unavailable';

/**
 * Stores the trip of a vehicle that belongs to a place beside the road.
 */
export interface RoadsideTrip {
    destination: RoutingLanePosition;
    /** Entrance at the end of the route, or null to stop on the road. */
    entrance: RoadsideAccess | null;
    exit: RoadsideAccess;
    /** Whether the exit still leads to a lane. */
    isExitOpen: boolean;
    routeState: RoadsideRouteState;
    stage: RoadsideTripStage;
}

/**
 * Describes a trip for controls and the renderer.
 */
export type RoadsideTripStatus =
    | 'arrived'
    | 'driving'
    | 'leaving'
    | 'parked'
    | 'parking'
    | 'returning'
    | 'waiting-for-gap'
    | 'waiting-for-route';
