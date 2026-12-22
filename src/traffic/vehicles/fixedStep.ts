/**
 * Number of fixed simulation steps that make up one simulated second.
 */
export const SIMULATION_STEPS_PER_SECOND: number = 60;

/**
 * Default duration of one fixed simulation step in seconds.
 */
export const DEFAULT_FIXED_STEP_SECONDS: number =
    1 / SIMULATION_STEPS_PER_SECOND;

/**
 * Treats invalid or negative elapsed time as zero.
 */
export function getNonNegativeFiniteSeconds(elapsedSeconds: number): number {
    return Number.isFinite(elapsedSeconds) ? Math.max(elapsedSeconds, 0) : 0;
}
