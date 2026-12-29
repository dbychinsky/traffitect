import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import {
    useScenarioGoalStore,
    watchScenarioGoals,
} from '#/gameplay/scenarioGoalStore';
import type { ScenarioGoalProgress } from '#/gameplay/scenarioGoals';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';

describe('scenario goals', () => {
    let stopWatching: () => void;

    beforeEach(() => {
        useTrafficStatisticsStore.setState({ snapshot: null });
        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
        stopWatching = watchScenarioGoals();
    });

    afterEach(() => {
        stopWatching();
        useGameModeStore.getState().returnToSandbox();
        useTrafficStatisticsStore.setState({ snapshot: null });
        useVehicleDemoStore.setState({
            automaticTrafficEnabled: false,
            trafficIntensity: 'normal',
        });
    });

    it('reaches the goals when both are met together', () => {
        publish(200, 124, 0.9);
        expect(areReached()).toBe(false);
        publish(210, 125, 0.79);
        expect(areReached()).toBe(false);
        publish(220, 130, 0.8);
        expect(areReached()).toBe(true);
    });

    it('has no time limit', () => {
        publish(36_000, 124, 0.9);
        expect(areReached()).toBe(false);
        publish(36_001, 125, 0.9);
        expect(areReached()).toBe(true);
    });

    it('needs a complete minute for the efficiency goal', () => {
        publish(59, 500, 1);
        expect(areReached()).toBe(false);
        publish(60, 500, 1);
        expect(areReached()).toBe(true);
    });

    it('allows other traffic settings on the way to the goals', () => {
        publish(100, 50, 0.9);
        useVehicleDemoStore.getState().setTrafficIntensity('low');
        useGameModeStore
            .getState()
            .setTrafficDemandWeight(
                NORTH_VILLAGE.trafficRelationships[0].id,
                0,
            );
        useVehicleDemoStore.getState().setAutomaticTrafficEnabled(false);
        expect(readProgress().completedTrips).toBe(50);

        publish(400, 125, 0.9);
        expect(areReached()).toBe(true);
    });

    it('keeps reached goals while play and progress continue', () => {
        publish(220, 130, 0.8);
        publish(320, 200, 0.1);
        expect(areReached()).toBe(true);
        expect(readProgress()).toEqual({
            completedTrips: 200,
            efficiency: 0.1,
            simulationSeconds: 320,
        });

        // A traffic reset restarts the counters only.
        publish(0, 0, null);
        expect(areReached()).toBe(true);
        expect(readProgress().completedTrips).toBe(0);
    });

    it('starts again with a restarted scenario despite old statistics', () => {
        publish(220, 130, 0.8);
        useGameModeStore.getState().restartScenario();
        expect(areReached()).toBe(false);
        // The simulation can publish once more before it is reset.
        publish(221, 131, 0.8);
        expect(areReached()).toBe(false);
        expect(readProgress().completedTrips).toBe(0);

        publish(0, 0, null);
        publish(300, 125, 0.8);
        expect(areReached()).toBe(true);
    });

    it('is inactive in Sandbox and without goals', () => {
        publish(300, 200, 1);
        useGameModeStore.getState().returnToSandbox();
        expect(useScenarioGoalStore.getState()).toMatchObject({
            areReached: false,
            scenario: null,
        });

        useGameModeStore
            .getState()
            .loadScenario({ ...NORTH_VILLAGE, goals: undefined });
        expect(useScenarioGoalStore.getState().scenario).toBeNull();
    });
});

function areReached(): boolean {
    return useScenarioGoalStore.getState().areReached;
}

function readProgress(): ScenarioGoalProgress {
    return useScenarioGoalStore.getState().progress;
}

function publish(
    simulationSeconds: number,
    completedScenarioTrips: number,
    efficiency: number | null,
): void {
    useTrafficStatisticsStore.setState({
        snapshot: {
            completedScenarioTrips,
            directionEfficiencies: new Map(),
            efficiencyHistory: [],
            elements: {
                directions: new Map(),
                intersections: new Map(),
                lanes: new Map(),
                segments: new Map(),
            },
            history: [],
            intersectionEfficiencies: new Map(),
            network: {
                activeVehicles: 0,
                averageDelaySeconds: null,
                averageSpeed: null,
                averageTripDelaySeconds: null,
                averageTripSeconds: null,
                // Trips to other places do not count.
                completedTrips: 999,
                congestedVehicles: 0,
                efficiency,
                throughputPerMinute: 0,
            },
            simulationSeconds,
            windowSeconds: Math.min(simulationSeconds, 60),
        },
    });
}
