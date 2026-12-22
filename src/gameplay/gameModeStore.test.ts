import { afterEach, describe, expect, it } from 'vitest';
import { MORNING_RUSH } from '#/gameplay/morningRush';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { resolveScenarioTrafficRoute } from '#/gameplay/scenarioTraffic';

afterEach(() => {
    useGameModeStore.getState().returnToSandbox();
    useRoadEditorStore.setState({
        network: createRoadNetwork(),
        undoStack: [],
        redoStack: [],
    });
});

describe('game mode switching', () => {
    it('keeps autonomous lane changes opt-in across both game modes', () => {
        expect(
            useGameModeStore.getState().isAutonomousLaneChangingEnabled,
        ).toBe(false);

        useGameModeStore.getState().setAutonomousLaneChangingEnabled(true);
        useGameModeStore.getState().loadScenario(MORNING_RUSH);
        expect(
            useGameModeStore.getState().isAutonomousLaneChangingEnabled,
        ).toBe(true);

        useGameModeStore.getState().returnToSandbox();
        expect(
            useGameModeStore.getState().isAutonomousLaneChangingEnabled,
        ).toBe(true);
        useGameModeStore.getState().setAutonomousLaneChangingEnabled(false);
    });

    it('loads a separate copy of the scenario and preserves Sandbox history', () => {
        const sandbox = createRoadNetwork();
        const older = createRoadNetwork();
        useRoadEditorStore.setState({
            network: sandbox,
            undoStack: [older],
            redoStack: [older],
        });

        useGameModeStore.getState().loadScenario(MORNING_RUSH);
        const scenario = useRoadEditorStore.getState();
        expect(scenario.network).toEqual(MORNING_RUSH.initialNetwork);
        expect(scenario.network).not.toBe(MORNING_RUSH.initialNetwork);
        expect(scenario.undoStack).toEqual([]);
        expect(scenario.redoStack).toEqual([]);

        useGameModeStore.getState().returnToSandbox();
        const restored = useRoadEditorStore.getState();
        expect(restored.network).toBe(sandbox);
        expect(restored.undoStack).toEqual([older]);
        expect(restored.redoStack).toEqual([older]);
    });

    it('restarts the scenario without changing its initial definition', () => {
        useGameModeStore.getState().loadScenario(MORNING_RUSH);
        useGameModeStore.getState().toggleTrafficLocations();
        useRoadEditorStore.getState().replaceNetwork(createRoadNetwork());
        const revision = useGameModeStore.getState().cameraRevision;

        useGameModeStore.getState().restartScenario();
        expect(useRoadEditorStore.getState().network).toEqual(
            MORNING_RUSH.initialNetwork,
        );
        expect(useRoadEditorStore.getState().undoStack).toEqual([]);
        expect(useGameModeStore.getState().cameraRevision).toBe(revision + 1);
        expect(useGameModeStore.getState().isTrafficLocationsVisible).toBe(
            true,
        );
        expect(useGameModeStore.getState().trafficDemandWeights).toEqual(
            Object.fromEntries(
                MORNING_RUSH.trafficRelationships.map((relationship) => [
                    relationship.id,
                    relationship.weight,
                ]),
            ),
        );
        expect(MORNING_RUSH.initialNetwork.segments.length).toBeGreaterThan(0);
    });

    it('keeps runtime demand weights scenario-only and resets them on lifecycle changes', () => {
        const store = useGameModeStore.getState();
        store.setTrafficDemandWeight('residential-to-employment', 0);
        expect(
            useGameModeStore.getState().trafficDemandWeights[
                'residential-to-employment'
            ],
        ).toBe(50);

        useGameModeStore.getState().loadScenario(MORNING_RUSH);
        useGameModeStore
            .getState()
            .setTrafficDemandWeight('residential-to-employment', 0);
        expect(
            useGameModeStore.getState().trafficDemandWeights[
                'residential-to-employment'
            ],
        ).toBe(0);
        useGameModeStore
            .getState()
            .setTrafficDemandWeight('residential-to-employment', Number.NaN);
        expect(
            useGameModeStore.getState().trafficDemandWeights[
                'residential-to-employment'
            ],
        ).toBe(0);

        useGameModeStore.getState().restartScenario();
        expect(
            useGameModeStore.getState().trafficDemandWeights[
                'residential-to-employment'
            ],
        ).toBe(50);
        useGameModeStore
            .getState()
            .setTrafficDemandWeight('west-to-employment', 100);
        useGameModeStore.getState().returnToSandbox();
        expect(useGameModeStore.getState().mode).toBe('sandbox');
        expect(
            useGameModeStore.getState().trafficDemandWeights[
                'west-to-employment'
            ],
        ).toBe(20);
    });

    it('clamps editable runtime demand weights to integer values from 0 to 100', () => {
        useGameModeStore.getState().loadScenario(MORNING_RUSH);
        useGameModeStore
            .getState()
            .setTrafficDemandWeight('residential-to-employment', 140.4);
        expect(
            useGameModeStore.getState().trafficDemandWeights[
                'residential-to-employment'
            ],
        ).toBe(100);
        useGameModeStore
            .getState()
            .setTrafficDemandWeight('residential-to-employment', -20);
        expect(
            useGameModeStore.getState().trafficDemandWeights[
                'residential-to-employment'
            ],
        ).toBe(0);
        useGameModeStore
            .getState()
            .setTrafficDemandWeight('unknown-relationship', 10);
        expect(
            useGameModeStore.getState().trafficDemandWeights[
                'unknown-relationship'
            ],
        ).toBeUndefined();
    });

    it('re-resolves semantic traffic locations after a scenario restart', () => {
        const trafficLocationIds: readonly string[] =
            MORNING_RUSH.trafficLocations.map((location) => location.id);
        const trafficRelationshipIds: readonly string[] =
            MORNING_RUSH.trafficRelationships.map(
                (relationship) => relationship.id,
            );
        useGameModeStore.getState().loadScenario(MORNING_RUSH);
        useRoadEditorStore.getState().replaceNetwork(createRoadNetwork());

        useGameModeStore.getState().restartScenario();

        const network = useRoadEditorStore.getState().network;
        const graph = buildLaneGraph(network);
        expect(
            MORNING_RUSH.trafficLocations.map((location) => location.id),
        ).toEqual(trafficLocationIds);
        expect(
            MORNING_RUSH.trafficRelationships.map(
                (relationship) => relationship.id,
            ),
        ).toEqual(trafficRelationshipIds);
        expect(
            resolveScenarioTrafficRoute(
                network,
                graph,
                MORNING_RUSH.trafficLocations,
                'residential',
                'employment',
            ).status,
        ).toBe('available');
    });

    it('keeps the preserved Sandbox when one scenario replaces another', () => {
        const sandboxNetwork = useRoadEditorStore.getState().network;
        const other = { ...MORNING_RUSH, id: 'other', name: 'Other' };
        useGameModeStore.getState().loadScenario(MORNING_RUSH);
        useGameModeStore.getState().loadScenario(other);

        expect(useGameModeStore.getState().scenario).toBe(other);
        useGameModeStore.getState().returnToSandbox();
        expect(useRoadEditorStore.getState().network).toBe(sandboxNetwork);
    });
});
