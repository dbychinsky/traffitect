import type { RoadPoint } from '#/roads/model';
import type { ParkingPose } from '#/scenery/parking';
import type { ParkingMotion } from '#/traffic/parking/parkingMotion';
import type { TurnSignalSide } from '#/traffic/vehicles/signals/vehicleSignals';

/** A driver starts to signal this far before a turn off the road. */
export const APPROACH_SIGNAL_DISTANCE: number = 3;
/** Beside the road, the signal runs until the car is this far from the lane. */
const YARD_SIGNAL_DISTANCE: number = 1.8;

/** Returns the side of a driver on a lane at which a point lies. */
export function getSideOfLane(
    { headingRadians, position }: ParkingPose,
    point: RoadPoint,
): TurnSignalSide {
    const right: number =
        Math.cos(headingRadians) * (point.z - position.z) -
        Math.sin(headingRadians) * (point.x - position.x);

    return right > 0 ? 'right' : 'left';
}

/** Returns the signal of a car that turns off the road. */
export function getArrivalSignal(
    position: RoadPoint,
    { path }: ParkingMotion,
): TurnSignalSide | null {
    const [lanePose] = path.poses;

    return isNear(position, lanePose)
        ? getSideOfLane(lanePose, path.poses[path.poses.length - 1].position)
        : null;
}

/** Returns the signal of a car that joins the road. */
export function getDepartureSignal(
    position: RoadPoint,
    { path }: ParkingMotion,
): TurnSignalSide | null {
    const lanePose: ParkingPose = path.poses[path.poses.length - 1];

    return isNear(position, lanePose)
        ? getSideOfLane(lanePose, path.poses[0].position)
        : null;
}

/** Returns the signal of a car that waits at the exit of a lot. */
export function getExitSignal(
    position: RoadPoint,
    lanePose: ParkingPose,
): TurnSignalSide | null {
    return isNear(position, lanePose)
        ? getSideOfLane(lanePose, position)
        : null;
}

function isNear({ x, z }: RoadPoint, { position }: ParkingPose): boolean {
    return Math.hypot(x - position.x, z - position.z) < YARD_SIGNAL_DISTANCE;
}
