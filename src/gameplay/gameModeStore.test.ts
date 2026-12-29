import { afterEach, describe, expect, it } from 'vitest';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import { PINE_CREEK } from '#/gameplay/pineCreek';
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
    it('starts with autonomous lane changes and keeps the choice in both game modes', () => {
        expect(
            useGameModeStore.getState().isAutonomousLaneChangingEnabled,
        ).toBe(true);

        useGameModeStore.getState().setAutonomousLaneChangingEnabled(false);
        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
        expect(
            useGameModeStore.getState().isAutonomousLaneChangingEnabled,
        ).toBe(false);

        useGameModeStore.getState().returnToSandbox();
        expect(
            useGameModeStore.getState().isAutonomousLaneChangingEnabled,
        ).toBe(false);
        useGameModeStore.getState().setAutonomousLaneChangingEnabled(true);
    });

    it('loads a separate copy of the scenario and preserves Sandbox history', () => {
        const sandbox = createRoadNetwork();
        const older = {
            depots: [],
            network: createRoadNetwork(),
            scenery: [],
        };
        useRoadEditorStore.setState({
            network: sandbox,
            undoStack: [older],
            redoStack: [older],
        });

        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
        const scenario = useRoadEditorStore.getState();
        expect(scenario.network).toEqual(NORTH_VILLAGE.initialNetwork);
        expect(scenario.network).not.toBe(NORTH_VILLAGE.initialNetwork);
        expect(scenario.undoStack).toEqual([]);
        expect(scenario.redoStack).toEqual([]);

        useGameModeStore.getState().returnToSandbox();
        const restored = useRoadEditorStore.getState();
        expect(restored.network).toBe(sandbox);
        expect(restored.undoStack).toEqual([older]);
        expect(restored.redoStack).toEqual([older]);
    });

    it('shows the scenery of a scenario and removes it in Sandbox', () => {
        const getScenery = () => useRoadEditorStore.getState().scenery;

        useGameModeStore.getState().loadScenario(PINE_CREEK);
        expect(getScenery()).toBe(PINE_CREEK.initialScenery);

        useRoadEditorStore.setState({ scenery: [] });
        useGameModeStore.getState().restartScenario();
        expect(getScenery()).toBe(PINE_CREEK.initialScenery);

        useGameModeStore.getState().returnToSandbox();
        expect(getScenery()).toEqual([]);
    });

    it('restarts the scenario without changing its initial definition', () => {
        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
        useGameModeStore.getState().toggleTrafficLocations();
        useRoadEditorStore.getState().replaceNetwork(createRoadNetwork());
        const revision = useGameModeStore.getState().cameraRevision;

        useGameModeStore.getState().restartScenario();
        expect(useRoadEditorStore.getState().network).toEqual(
            NORTH_VILLAGE.initialNetwork,
        );
        expect(useRoadEditorStore.getState().undoStack).toEqual([]);
        expect(useGameModeStore.getState().cameraRevision).toBe(revision + 1);
        expect(useGameModeStore.getState().isTrafficLocationsVisible).toBe(
            true,
        );
        expect(useGameModeStore.getState().trafficDemandWeights).toEqual(
            Object.fromEntries(
                NORTH_VILLAGE.trafficRelationships.map((relationship) => [
                    relationship.id,
                    relationship.weight,
                ]),
            ),
        );
        expect(NORTH_VILLAGE.initialNetwork.segments.length).toBeGreaterThan(0);
    });

    it('keeps runtime demand weights scenario-only and resets them on lifecycle changes', () => {
        const store = useGameModeStore.getState();
        store.setTrafficDemandWeight('residential-to-employment', 0);
        expect(
            useGameModeStore.getState().trafficDemandWeights[
                'residential-to-employment'
            ],
        ).toBe(50);

        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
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
        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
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
            NORTH_VILLAGE.trafficLocations.map((location) => location.id);
        const trafficRelationshipIds: readonly string[] =
            NORTH_VILLAGE.trafficRelationships.map(
                (relationship) => relationship.id,
            );
        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
        useRoadEditorStore.getState().replaceNetwork(createRoadNetwork());

        useGameModeStore.getState().restartScenario();

        const network = useRoadEditorStore.getState().network;
        const graph = buildLaneGraph(network);
        expect(
            NORTH_VILLAGE.trafficLocations.map((location) => location.id),
        ).toEqual(trafficLocationIds);
        expect(
            NORTH_VILLAGE.trafficRelationships.map(
                (relationship) => relationship.id,
            ),
        ).toEqual(trafficRelationshipIds);
        expect(
            resolveScenarioTrafficRoute(
                network,
                graph,
                NORTH_VILLAGE.trafficLocations,
                'residential',
                'employment',
            ).status,
        ).toBe('available');
    });

    it('keeps the preserved Sandbox when one scenario replaces another', () => {
        const sandboxNetwork = useRoadEditorStore.getState().network;
        const other = { ...NORTH_VILLAGE, id: 'other', name: 'Other' };
        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
        useGameModeStore.getState().loadScenario(other);

        expect(useGameModeStore.getState().scenario).toBe(other);
        useGameModeStore.getState().returnToSandbox();
        expect(useRoadEditorStore.getState().network).toBe(sandboxNetwork);
    });
});
