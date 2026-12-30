import { fromMilesPerHour } from '#/shared/speed';
import type { Lane, LaneMovementType } from '#/traffic/lanes/laneGraph';

/** Speed at which a vehicle turns at a junction. */
const MAXIMUM_TURN_SPEED: number = fromMilesPerHour(25);

/**
 * Returns the speed limit between two lanes in world units per second.
 *
 * A connection keeps the lower limit of both lanes, and a turn is never faster
 * than an ordinary street.
 */
export function getConnectionSpeedLimit(
    sourceLane: Lane | undefined,
    targetLane: Lane | undefined,
    movement: LaneMovementType,
): number {
    return Math.min(
        sourceLane?.speedLimit ?? Number.POSITIVE_INFINITY,
        targetLane?.speedLimit ?? Number.POSITIVE_INFINITY,
        movement === 'straight' ? Number.POSITIVE_INFINITY : MAXIMUM_TURN_SPEED,
    );
}
