/**
 * Estimates the time a vehicle needs to cover a distance when it accelerates
 * freely toward its desired speed and then keeps that speed.
 *
 * The estimate is optimistic about traffic ahead of the vehicle and
 * conservative about the moment it clears a junction, which is the direction
 * that gap acceptance needs.
 * It returns `Infinity` when the vehicle cannot reach the distance because it
 * can neither move nor accelerate.
 */
export function estimateTravelSeconds(
    distance: number,
    speed: number,
    desiredSpeed: number,
    acceleration: number,
): number {
    if (distance <= 0) {
        return 0;
    }

    const startSpeed: number = Math.max(speed, 0);
    const cruiseSpeed: number = Math.max(desiredSpeed, startSpeed);

    if (cruiseSpeed <= 0) {
        return Number.POSITIVE_INFINITY;
    }

    if (acceleration <= 0) {
        return startSpeed > 0
            ? distance / startSpeed
            : Number.POSITIVE_INFINITY;
    }

    const accelerationDistance: number =
        (cruiseSpeed * cruiseSpeed - startSpeed * startSpeed) /
        (2 * acceleration);

    if (distance <= accelerationDistance) {
        return (
            (-startSpeed +
                Math.sqrt(
                    startSpeed * startSpeed + 2 * acceleration * distance,
                )) /
            acceleration
        );
    }

    return (
        (cruiseSpeed - startSpeed) / acceleration +
        (distance - accelerationDistance) / cruiseSpeed
    );
}
