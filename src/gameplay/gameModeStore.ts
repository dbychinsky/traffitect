import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { NORTH_VILLAGE } from '#/gameplay/northVillage';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import type { ScenarioTrafficDemandWeights } from '#/gameplay/scenarioTraffic';
import { replaceEditorMap } from '#/state/editorSession';
import { useRoadEditorStore, type MapSnapshot } from '#/state/roadEditorStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';

interface EditorSnapshot extends MapSnapshot {
    readonly undoStack: readonly MapSnapshot[];
    readonly redoStack: readonly MapSnapshot[];
}

/**
 * Identifies whether the player edits freely or plays a scenario.
 */
export type GameMode = 'sandbox' | 'scenario';

/**
 * Holds the active game mode and the preserved Sandbox editor state.
 */
export interface GameModeState {
    readonly mode: GameMode;
    /** The active scenario, or the one that was loaded last in Sandbox. */
    readonly scenario: ScenarioDefinition;
    readonly sandbox: EditorSnapshot | null;
    readonly cameraRevision: number;
    readonly isAutonomousLaneChangingEnabled: boolean;
    readonly isTrafficLocationsVisible: boolean;
    readonly trafficDemandWeights: ScenarioTrafficDemandWeights;
    loadScenario: (scenario: ScenarioDefinition) => void;
    restartScenario: () => void;
    returnToSandbox: () => void;
    toggleTrafficLocations: () => void;
    setAutonomousLaneChangingEnabled: (enabled: boolean) => void;
    setTrafficDemandWeight: (relationshipId: string, weight: number) => void;
    resetTrafficDemandWeights: () => void;
}

function createDefaultTrafficDemandWeights(
    scenario: ScenarioDefinition,
): ScenarioTrafficDemandWeights {
    return Object.freeze(
        Object.fromEntries(
            scenario.trafficRelationships.map((relationship) => [
                relationship.id,
                relationship.weight,
            ]),
        ),
    );
}

function resetTraffic(): void {
    const traffic = useVehicleDemoStore.getState();
    traffic.setAutomaticTrafficEnabled(false);
    traffic.requestCommand('reset');
}

function restoreEditor(snapshot: EditorSnapshot): void {
    replaceEditorMap(snapshot.network, snapshot.depots, snapshot.scenery);
    useRoadEditorStore.setState({
        undoStack: snapshot.undoStack,
        redoStack: snapshot.redoStack,
    });
}

function createScenarioEditor(scenario: ScenarioDefinition): EditorSnapshot {
    return {
        depots: scenario.initialDepots,
        network: structuredClone(scenario.initialNetwork),
        scenery: scenario.initialScenery,
        undoStack: [],
        redoStack: [],
    };
}

/**
 * Switches editor sessions without mixing Sandbox and scenario history.
 */
export const useGameModeStore: UseBoundStore<StoreApi<GameModeState>> =
    create<GameModeState>()((set, get) => ({
        mode: 'sandbox',
        scenario: NORTH_VILLAGE,
        sandbox: null,
        cameraRevision: 0,
        isAutonomousLaneChangingEnabled: false,
        isTrafficLocationsVisible: true,
        trafficDemandWeights: createDefaultTrafficDemandWeights(NORTH_VILLAGE),
        loadScenario: (scenario) => {
            const { depots, network, scenery, undoStack, redoStack } =
                useRoadEditorStore.getState();
            resetTraffic();
            restoreEditor(createScenarioEditor(scenario));
            set((state) => ({
                mode: 'scenario',
                scenario,
                // Another scenario must not replace the preserved Sandbox.
                sandbox:
                    state.mode === 'sandbox'
                        ? { depots, network, scenery, undoStack, redoStack }
                        : state.sandbox,
                cameraRevision: state.cameraRevision + 1,
                isTrafficLocationsVisible: true,
                trafficDemandWeights:
                    createDefaultTrafficDemandWeights(scenario),
            }));
        },
        restartScenario: () => {
            if (get().mode !== 'scenario') return;
            resetTraffic();
            restoreEditor(createScenarioEditor(get().scenario));
            set((state) => ({
                cameraRevision: state.cameraRevision + 1,
                isTrafficLocationsVisible: true,
                trafficDemandWeights: createDefaultTrafficDemandWeights(
                    get().scenario,
                ),
            }));
        },
        returnToSandbox: () => {
            const snapshot = get().sandbox;
            if (get().mode !== 'scenario' || snapshot === null) return;
            resetTraffic();
            restoreEditor(snapshot);
            set({
                mode: 'sandbox',
                sandbox: null,
                isTrafficLocationsVisible: true,
                trafficDemandWeights: createDefaultTrafficDemandWeights(
                    get().scenario,
                ),
            });
        },
        toggleTrafficLocations: () =>
            set((state) => ({
                isTrafficLocationsVisible: !state.isTrafficLocationsVisible,
            })),
        setAutonomousLaneChangingEnabled: (enabled) =>
            set({ isAutonomousLaneChangingEnabled: enabled }),
        setTrafficDemandWeight: (relationshipId, weight) => {
            if (
                get().mode !== 'scenario' ||
                !get().scenario.trafficRelationships.some(
                    (relationship) => relationship.id === relationshipId,
                )
            ) {
                return;
            }

            const normalizedWeight: number = Number.isFinite(weight)
                ? Math.min(100, Math.max(0, Math.round(weight)))
                : 0;
            set((state) => ({
                trafficDemandWeights: Object.freeze({
                    ...state.trafficDemandWeights,
                    [relationshipId]: normalizedWeight,
                }),
            }));
        },
        resetTrafficDemandWeights: () => {
            if (get().mode !== 'scenario') return;
            set({
                trafficDemandWeights: createDefaultTrafficDemandWeights(
                    get().scenario,
                ),
            });
        },
    }));
