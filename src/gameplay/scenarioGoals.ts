import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import type { ScenarioTrafficDemandWeights } from '#/gameplay/scenarioTraffic';
import type { TrafficIntensity } from '#/state/vehicleDemoStore';
import { TRAFFIC_WINDOW_SECONDS } from '#/traffic/analytics/trafficAnalytics';

/**
 * Describes what the player must reach in one attempt at a scenario.
 */
export interface ScenarioGoals {
    /** Trips that must arrive at their assigned location. */
    readonly completedTrips: number;
    /** Network flow efficiency of the last minute, from 0 to 1. */
    readonly minimumEfficiency: number;
    /** Simulated time in which all goals must be met together. */
    readonly timeLimitSeconds: number;
    /** Traffic intensity that makes attempts comparable. */
    readonly trafficIntensity: TrafficIntensity;
}

/**
 * Reports the simulation values that decide the goals.
 */
export interface ScenarioGoalProgress {
    readonly completedTrips: number;
    readonly efficiency: number | null;
    readonly simulationSeconds: number;
}

/**
 * Describes whether an attempt continues, ended, or does not count.
 */
export type ScenarioGoalOutcome = 'active' | 'completed' | 'failed' | 'invalid';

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
 * Decides the outcome of a running attempt.
 */
export function evaluateScenarioGoals(
    goals: ScenarioGoals,
    progress: ScenarioGoalProgress,
    hasRequiredConditions: boolean,
): ScenarioGoalOutcome {
    if (!hasRequiredConditions) return 'invalid';
    if (
        isTripGoalMet(goals, progress) &&
        isEfficiencyGoalMet(goals, progress) &&
        progress.simulationSeconds <= goals.timeLimitSeconds
    ) {
        return 'completed';
    }

    return progress.simulationSeconds >= goals.timeLimitSeconds
        ? 'failed'
        : 'active';
}

/**
 * Tests whether the demand still has the weights of the scenario definition.
 */
export function hasDefaultDemand(
    scenario: ScenarioDefinition,
    weights: ScenarioTrafficDemandWeights,
): boolean {
    return scenario.trafficRelationships.every(
        ({ id, weight }) => weights[id] === weight,
    );
}
