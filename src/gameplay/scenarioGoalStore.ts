import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import {
    EMPTY_GOAL_PROGRESS,
    evaluateScenarioGoals,
    hasDefaultDemand,
    type ScenarioGoalOutcome,
    type ScenarioGoalProgress,
} from '#/gameplay/scenarioGoals';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';

/**
 * Holds the current attempt at the goals of the active scenario.
 */
export interface ScenarioGoalState {
    readonly outcome: ScenarioGoalOutcome;
    /** Stays at the deciding values after the attempt ended. */
    readonly progress: ScenarioGoalProgress;
    /** The scenario of the attempt, or null without goals. */
    readonly scenario: ScenarioDefinition | null;
}

const NO_ATTEMPT: ScenarioGoalState = Object.freeze({
    outcome: 'active',
    progress: EMPTY_GOAL_PROGRESS,
    scenario: null,
});

/**
 * Exposes the attempt to the interface.
 */
export const useScenarioGoalStore: UseBoundStore<StoreApi<ScenarioGoalState>> =
    create<ScenarioGoalState>()(() => NO_ATTEMPT);

/**
 * Evaluates the goals whenever statistics or traffic settings change.
 *
 * Statistics arrive at most once per second. Returns the function that stops
 * the evaluation.
 */
export function watchScenarioGoals(): () => void {
    let latestSeconds: number = 0;

    function update(): void {
        const { mode, scenario, trafficDemandWeights } =
            useGameModeStore.getState();
        const goals = scenario.goals;
        if (mode !== 'scenario' || goals === undefined) {
            latestSeconds = 0;
            if (useScenarioGoalStore.getState().scenario !== null) {
                useScenarioGoalStore.setState(NO_ATTEMPT);
            }
            return;
        }

        const { snapshot } = useTrafficStatisticsStore.getState();
        const progress: ScenarioGoalProgress =
            snapshot === null
                ? EMPTY_GOAL_PROGRESS
                : {
                      completedTrips: snapshot.completedScenarioTrips,
                      efficiency: snapshot.network.efficiency,
                      simulationSeconds: snapshot.simulationSeconds,
                  };
        const attempt: ScenarioGoalState = useScenarioGoalStore.getState();
        // A traffic reset turns the simulation clock back.
        const isNewAttempt: boolean =
            attempt.scenario !== scenario ||
            progress.simulationSeconds < latestSeconds ||
            latestSeconds === 0;
        latestSeconds = progress.simulationSeconds;
        if (!isNewAttempt && attempt.outcome !== 'active') return;

        const { automaticTrafficEnabled, trafficIntensity } =
            useVehicleDemoStore.getState();
        const outcome: ScenarioGoalOutcome = evaluateScenarioGoals(
            goals,
            progress,
            trafficIntensity === goals.trafficIntensity &&
                hasDefaultDemand(scenario, trafficDemandWeights) &&
                (automaticTrafficEnabled || progress.simulationSeconds === 0),
        );
        if (
            attempt.scenario !== scenario ||
            attempt.outcome !== outcome ||
            attempt.progress.completedTrips !== progress.completedTrips ||
            attempt.progress.efficiency !== progress.efficiency ||
            attempt.progress.simulationSeconds !== progress.simulationSeconds
        ) {
            useScenarioGoalStore.setState({ outcome, progress, scenario });
        }
    }

    const unsubscribers: readonly (() => void)[] = [
        useGameModeStore.subscribe(update),
        useTrafficStatisticsStore.subscribe(update),
        useVehicleDemoStore.subscribe(update),
    ];
    update();

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

/**
 * Restores the required traffic settings and resets traffic.
 *
 * The roads stay as the player built them.
 */
export function restartScenarioAttempt(): void {
    const { goals } = useGameModeStore.getState().scenario;
    if (goals === undefined) return;

    const traffic = useVehicleDemoStore.getState();
    useGameModeStore.getState().resetTrafficDemandWeights();
    traffic.setTrafficIntensity(goals.trafficIntensity);
    traffic.requestCommand('reset');
}
