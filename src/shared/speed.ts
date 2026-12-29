/** Length of one world unit in the scale of the vehicles. */
const METRES_PER_UNIT: number = 5.85;
const METRES_PER_MILE: number = 1609.344;
const SECONDS_PER_HOUR: number = 3600;
const UNITS_PER_SECOND: number =
    METRES_PER_MILE / SECONDS_PER_HOUR / METRES_PER_UNIT;

/** Converts miles per hour to world units per second. */
export function fromMilesPerHour(speed: number): number {
    return speed * UNITS_PER_SECOND;
}

/** Converts world units per second to miles per hour. */
export function toMilesPerHour(speed: number): number {
    return speed / UNITS_PER_SECOND;
}
