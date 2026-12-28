import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import {
    areGoalsMet,
    EMPTY_GOAL_PROGRESS,
    type ScenarioGoalProgress,
} from '#/gameplay/scenarioGoals';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';

/**
 * Holds the progress toward the goals of the active scenario.
 */
export interface ScenarioGoalState {
    /** Stays true until the scenario is restarted or left. */
    readonly areReached: boolean;
    /** Follows the current traffic, also after the goals were reached. */
    readonly progress: ScenarioGoalProgress;
    /** The active scenario, or null without goals. */
    readonly scenario: ScenarioDefinition | null;
}

const NO_GOALS: ScenarioGoalState = Object.freeze({
    areReached: false,
    progress: EMPTY_GOAL_PROGRESS,
    scenario: null,
});

/**
 * Exposes the goal progress to the interface.
 */
export const useScenarioGoalStore: UseBoundStore<StoreApi<ScenarioGoalState>> =
    create<ScenarioGoalState>()(() => NO_GOALS);

/**
 * Evaluates the goals whenever the statistics or the scenario change.
 *
 * Statistics arrive at most once per second. Returns the function that stops
 * the evaluation.
 */
export function watchScenarioGoals(): () => void {
    let scenarioRevision: number | null = null;
    // Old statistics stay published until the traffic reset is processed.
    let staleSeconds: number = 0;

    function update(): void {
        const { cameraRevision, mode, scenario } = useGameModeStore.getState();
        const { snapshot } = useTrafficStatisticsStore.getState();
        if (mode !== 'scenario' || scenario.goals === undefined) {
            scenarioRevision = null;
            if (useScenarioGoalStore.getState().scenario !== null) {
                useScenarioGoalStore.setState(NO_GOALS);
            }
            return;
        }

        // Loading and restarting a scenario both advance the camera revision.
        const isNewStart: boolean = scenarioRevision !== cameraRevision;
        if (isNewStart) {
            scenarioRevision = cameraRevision;
            staleSeconds = snapshot?.simulationSeconds ?? 0;
        }
        if (snapshot === null || snapshot.simulationSeconds < staleSeconds) {
            staleSeconds = 0;
        }

        const progress: ScenarioGoalProgress =
            snapshot === null || staleSeconds > 0
                ? EMPTY_GOAL_PROGRESS
                : {
                      completedTrips: snapshot.completedScenarioTrips,
                      efficiency: snapshot.network.efficiency,
                      simulationSeconds: snapshot.simulationSeconds,
                  };
        useScenarioGoalStore.setState((current) => ({
            areReached:
                (!isNewStart && current.areReached) ||
                (scenario.goals !== undefined &&
                    areGoalsMet(scenario.goals, progress)),
            progress,
            scenario,
        }));
    }

    const unsubscribers: readonly (() => void)[] = [
        useGameModeStore.subscribe(update),
        useTrafficStatisticsStore.subscribe(update),
    ];
    update();

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}
