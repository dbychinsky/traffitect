import type { LaneMovementType } from '#/traffic/lanes/laneGraph';
import type { TurnSignalSide } from '#/traffic/vehicles/signals/vehicleSignals';

/**
 * Seconds of free driving before a turn at which the signal starts.
 */
export const TURN_SIGNAL_LEAD_SECONDS: number = 2.5;
/**
 * Shortest lead distance, used by slow and standing vehicles.
 */
export const TURN_SIGNAL_MINIMUM_LEAD_DISTANCE: number = 2.5;

/**
 * Tells where a vehicle is relative to the connection of its next maneuver.
 *
 * - `approaching`: on the lane before the connection.
 * - `inside`: on the connection.
 * - `exiting`: back on a lane, but the tail is still inside the junction.
 */
export type TurnSignalPhase = 'approaching' | 'inside' | 'exiting';

/**
 * Describes the next maneuver of a vehicle.
 */
export interface TurnSignalInput {
    /**
     * Distance to the start of the connection, used while approaching.
     */
    readonly distanceToConnection: number;
    /**
     * Movement of the connection that the vehicle approaches, is on, or just
     * left.
     */
    readonly movement: LaneMovementType;
    readonly phase: TurnSignalPhase;
    readonly speed: number;
}

/**
 * Returns the distance before a turn at which the signal starts.
 */
export function getTurnSignalLeadDistance(speed: number): number {
    return Math.max(
        TURN_SIGNAL_MINIMUM_LEAD_DISTANCE,
        Math.max(speed, 0) * TURN_SIGNAL_LEAD_SECONDS,
    );
}

/**
 * Chooses the turn signal side for the next maneuver.
 *
 * The signal starts ahead of the turn and stays on until the vehicle has
 * completely left the junction.
 * Straight movements never signal.
 */
export function planTurnSignal(input: TurnSignalInput): TurnSignalSide | null {
    if (input.movement === 'straight') {
        return null;
    }

    if (
        input.phase === 'approaching' &&
        input.distanceToConnection > getTurnSignalLeadDistance(input.speed)
    ) {
        return null;
    }

    return input.movement;
}
