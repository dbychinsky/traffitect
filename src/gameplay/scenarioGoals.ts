import { TRAFFIC_WINDOW_SECONDS } from '#/traffic/analytics/trafficAnalytics';

/**
 * Describes what the player can work toward in a scenario.
 *
 * Goals never limit time, traffic settings, or road edits.
 */
export interface ScenarioGoals {
    /** Trips that must arrive at their assigned location. */
    readonly completedTrips: number;
    /** Network flow efficiency of the last minute, from 0 to 1. */
    readonly minimumEfficiency: number;
}

/**
 * Reports the simulation values that decide the goals.
 */
export interface ScenarioGoalProgress {
    readonly completedTrips: number;
    readonly efficiency: number | null;
    /** Decides only whether the efficiency covers a complete minute. */
    readonly simulationSeconds: number;
}

/**
 * Provides the progress before traffic starts.
 */
export const EMPTY_GOAL_PROGRESS: ScenarioGoalProgress = Object.freeze({
    completedTrips: 0,
    efficiency: null,
    simulationSeconds: 0,
});

/**
 * Tests the efficiency goal.
 *
 * It needs a complete minute, because a few first vehicles always drive freely.
 */
export function isEfficiencyGoalMet(
    goals: ScenarioGoals,
    { efficiency, simulationSeconds }: ScenarioGoalProgress,
): boolean {
    return (
        efficiency !== null &&
        simulationSeconds >= TRAFFIC_WINDOW_SECONDS &&
        efficiency >= goals.minimumEfficiency
    );
}

/**
 * Tests the goal for completed trips.
 */
export function isTripGoalMet(
    goals: ScenarioGoals,
    { completedTrips }: ScenarioGoalProgress,
): boolean {
    return completedTrips >= goals.completedTrips;
}

/**
 * Tests whether all goals are met at the same time.
 */
export function areGoalsMet(
    goals: ScenarioGoals,
    progress: ScenarioGoalProgress,
): boolean {
    return (
        isTripGoalMet(goals, progress) && isEfficiencyGoalMet(goals, progress)
    );
}
