/**
 * Provides the default free-driving speed for legacy vehicle simulation.
 */
export const DEFAULT_VEHICLE_SPEED: number = 2;

/**
 * Provides the comfortable braking deceleration used by vehicle dynamics.
 */
export const DEFAULT_COMFORTABLE_BRAKING_DECELERATION: number = 3.5;

/**
 * Provides the soft deceleration of a driver who approaches slower traffic.
 */
export const FLOW_BRAKING_DECELERATION: number = 1.2;

/**
 * Limits how much slower than the vehicle ahead a driver becomes to open a gap.
 */
export const FLOW_GAP_RECOVERY_SHARE: number = 0.1;

/**
 * Provides the maximum acceleration used by vehicle dynamics.
 */
export const DEFAULT_MAXIMUM_ACCELERATION: number = 1.2;

/**
 * Provides the minimum following gap between vehicles.
 */
export const DEFAULT_MINIMUM_FOLLOWING_GAP: number = 0.2;

/**
 * Provides the shortest deterministic driver reaction delay.
 */
export const DEFAULT_MINIMUM_REACTION_DELAY_SECONDS: number = 0.4;

/**
 * Provides the longest deterministic driver reaction delay.
 */
export const DEFAULT_MAXIMUM_REACTION_DELAY_SECONDS: number = 1.1;

/**
 * Limits deterministic variation of vehicle following gaps.
 */
export const MAX_FOLLOWING_GAP_VARIATION: number = 0.24;

/**
 * Defines the numerical tolerance used for distance comparisons.
 */
export const DISTANCE_EPSILON: number = 0.000001;

/**
 * Keeps yielding vehicles close to a junction when no separate crossing exists.
 */
export const JUNCTION_STOP_LINE_DISTANCE: number = 0.5;

/**
 * Gap between a waiting vehicle front and a pedestrian crossing.
 */
export const JUNCTION_CROSSING_STOP_GAP: number = 0.02;

/**
 * Gap between a stopped vehicle front and its stop position.
 */
export const JUNCTION_STOP_FRONT_GAP: number = 0.12;

/**
 * Limits junction admission reservations to vehicles approaching the junction.
 */
export const JUNCTION_COORDINATION_APPROACH_DISTANCE: number = 3.5;

/**
 * Defines the oncoming coordination horizon in seconds.
 */
export const JUNCTION_ONCOMING_HORIZON_SECONDS: number = 6;

/**
 * Keeps a vehicle's physical tail in the junction transition envelope.
 */
export const JUNCTION_EXIT_CLEARANCE_FRACTION: number = 1 / 3;

/**
 * Defines how long a stopped vehicle waits before searching for a detour.
 */
export const DEFAULT_REROUTE_WAIT_SECONDS: number = 60;

/**
 * Defines how long vehicles must stand still before they are analysed for a
 * cyclic blocking dependency.
 */
export const DEFAULT_GRIDLOCK_STANDSTILL_SECONDS: number = 15;

/**
 * Defines how often the simulation searches for gridlock cycles.
 */
export const GRIDLOCK_CHECK_INTERVAL_SECONDS: number = 1;

/**
 * Defines how long a blocking cycle must remain unchanged before diagnostics
 * reports it as a deadlock.
 */
export const GRIDLOCK_PERSISTENCE_SECONDS: number = 2;

/**
 * Defines the speed below which a running vehicle is standing still.
 */
export const STANDSTILL_SPEED: number = 0.05;

/**
 * Defines the speed drop that activates brake lights.
 */
export const BRAKE_LIGHT_SPEED_DROP: number = 0.005;

/**
 * Defines the delay before a queued follower checks whether it became first.
 */
export const REROUTE_RECHECK_SECONDS: number = 1;
