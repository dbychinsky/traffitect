import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { NORTH_VILLAGE } from '#/gameplay/northVillage';
import {
    restartScenarioAttempt,
    useScenarioGoalStore,
    watchScenarioGoals,
} from '#/gameplay/scenarioGoalStore';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';

describe('scenario goals', () => {
    let stopWatching: () => void;

    beforeEach(() => {
        useTrafficStatisticsStore.setState({ snapshot: null });
        useVehicleDemoStore.setState({ trafficIntensity: 'normal' });
        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
        stopWatching = watchScenarioGoals();
        useVehicleDemoStore.setState({ automaticTrafficEnabled: true });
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

    it('completes when both goals are met together and keeps the result', () => {
        publish(200, 124, 0.9);
        expect(readOutcome()).toBe('active');
        publish(210, 125, 0.79);
        expect(readOutcome()).toBe('active');
        publish(220, 130, 0.8);
        expect(readOutcome()).toBe('completed');

        publish(320, 200, 0.1);
        useVehicleDemoStore.getState().setTrafficIntensity('low');
        expect(useScenarioGoalStore.getState()).toMatchObject({
            outcome: 'completed',
            progress: { completedTrips: 130, simulationSeconds: 220 },
        });
    });

    it('fails at the time limit but accepts a success in the last second', () => {
        publish(299, 110, 0.9);
        publish(300, 124, 0.9);
        expect(readOutcome()).toBe('failed');

        publish(0, 0, null);
        expect(readOutcome()).toBe('active');
        publish(299, 124, 0.9);
        publish(300, 125, 0.9);
        expect(readOutcome()).toBe('completed');
    });

    it('needs a complete minute for the efficiency goal', () => {
        publish(59, 500, 1);
        expect(readOutcome()).toBe('active');
        publish(60, 500, 1);
        expect(readOutcome()).toBe('completed');
    });

    it.each([
        [
            'intensity',
            () => useVehicleDemoStore.getState().setTrafficIntensity('low'),
        ],
        [
            'demand',
            () =>
                useGameModeStore
                    .getState()
                    .setTrafficDemandWeight(
                        NORTH_VILLAGE.trafficRelationships[0].id,
                        0,
                    ),
        ],
        [
            'stopped traffic',
            () =>
                useVehicleDemoStore
                    .getState()
                    .setAutomaticTrafficEnabled(false),
        ],
    ])('does not count an attempt with changed %s', (_, change) => {
        publish(30, 5, 1);
        change();
        expect(readOutcome()).toBe('invalid');

        // Changing the setting back does not repair the attempt.
        restartScenarioAttempt();
        useVehicleDemoStore.setState({ automaticTrafficEnabled: true });
        expect(readOutcome()).toBe('invalid');
        expect(useVehicleDemoStore.getState().command.type).toBe('reset');
        publish(0, 0, null);
        expect(readOutcome()).toBe('active');
        publish(20, 2, 1);
        expect(readOutcome()).toBe('active');
    });

    it('allows other settings again before traffic starts', () => {
        useVehicleDemoStore.getState().setTrafficIntensity('high');
        expect(readOutcome()).toBe('invalid');
        useVehicleDemoStore.getState().setTrafficIntensity('normal');
        expect(readOutcome()).toBe('active');
    });

    it('has no attempt in Sandbox or without goals', () => {
        publish(300, 0, 1);
        useGameModeStore.getState().returnToSandbox();
        expect(useScenarioGoalStore.getState().scenario).toBeNull();

        useGameModeStore
            .getState()
            .loadScenario({ ...NORTH_VILLAGE, goals: undefined });
        expect(useScenarioGoalStore.getState().scenario).toBeNull();
    });
});

function readOutcome(): string {
    return useScenarioGoalStore.getState().outcome;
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
