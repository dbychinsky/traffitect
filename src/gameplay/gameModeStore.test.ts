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
    it('loads a separate copy of the scenario and preserves Sandbox history', () => {
        const sandbox = createRoadNetwork();
        const older = createRoadNetwork();
        useRoadEditorStore.setState({
            network: sandbox,
            undoStack: [older],
            redoStack: [older],
        });

        useGameModeStore.getState().loadMorningRush();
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
        useGameModeStore.getState().loadMorningRush();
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
        expect(MORNING_RUSH.initialNetwork.segments.length).toBeGreaterThan(0);
    });

    it('re-resolves semantic traffic locations after a scenario restart', () => {
        const trafficLocationIds: readonly string[] =
            MORNING_RUSH.trafficLocations.map((location) => location.id);
        const trafficRelationshipIds: readonly string[] =
            MORNING_RUSH.trafficRelationships.map(
                (relationship) => relationship.id,
            );
        useGameModeStore.getState().loadMorningRush();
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
});
