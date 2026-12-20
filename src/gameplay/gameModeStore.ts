import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { MORNING_RUSH } from '#/gameplay/morningRush';
import type { ScenarioTrafficDemandWeights } from '#/gameplay/scenarioTraffic';
import type { RoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';

interface EditorSnapshot {
    readonly network: RoadNetwork;
    readonly undoStack: readonly RoadNetwork[];
    readonly redoStack: readonly RoadNetwork[];
}

/**
 * Holds the active game mode and the preserved Sandbox editor state.
 */
export interface GameModeState {
    readonly mode: 'sandbox' | 'morning-rush';
    readonly sandbox: EditorSnapshot | null;
    readonly cameraRevision: number;
    readonly isAutonomousLaneChangingEnabled: boolean;
    readonly isTrafficLocationsVisible: boolean;
    readonly trafficDemandWeights: ScenarioTrafficDemandWeights;
    loadMorningRush: () => void;
    restartScenario: () => void;
    returnToSandbox: () => void;
    toggleTrafficLocations: () => void;
    setAutonomousLaneChangingEnabled: (enabled: boolean) => void;
    setTrafficDemandWeight: (relationshipId: string, weight: number) => void;
    resetTrafficDemandWeights: () => void;
}

function createDefaultTrafficDemandWeights(): ScenarioTrafficDemandWeights {
    return Object.freeze(
        Object.fromEntries(
            MORNING_RUSH.trafficRelationships.map((relationship) => [
                relationship.id,
                relationship.weight,
            ]),
        ),
    );
}

const DEFAULT_TRAFFIC_DEMAND_WEIGHTS: ScenarioTrafficDemandWeights =
    createDefaultTrafficDemandWeights();

function resetTraffic(): void {
    const traffic = useVehicleDemoStore.getState();
    traffic.setAutomaticTrafficEnabled(false);
    traffic.requestCommand('reset');
}

function restoreEditor(snapshot: EditorSnapshot): void {
    useRoadEditorStore.getState().replaceNetwork(snapshot.network);
    useRoadEditorStore.setState({
        undoStack: snapshot.undoStack,
        redoStack: snapshot.redoStack,
    });
}

function initialScenario(): EditorSnapshot {
    return {
        network: structuredClone(MORNING_RUSH.initialNetwork),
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
        sandbox: null,
        cameraRevision: 0,
        isAutonomousLaneChangingEnabled: false,
        isTrafficLocationsVisible: true,
        trafficDemandWeights: DEFAULT_TRAFFIC_DEMAND_WEIGHTS,
        loadMorningRush: () => {
            if (get().mode !== 'sandbox') return;
            const { network, undoStack, redoStack } =
                useRoadEditorStore.getState();
            resetTraffic();
            restoreEditor(initialScenario());
            set((state) => ({
                mode: 'morning-rush',
                sandbox: { network, undoStack, redoStack },
                cameraRevision: state.cameraRevision + 1,
                isTrafficLocationsVisible: true,
                trafficDemandWeights: DEFAULT_TRAFFIC_DEMAND_WEIGHTS,
            }));
        },
        restartScenario: () => {
            if (get().mode !== 'morning-rush') return;
            resetTraffic();
            restoreEditor(initialScenario());
            set((state) => ({
                cameraRevision: state.cameraRevision + 1,
                isTrafficLocationsVisible: true,
                trafficDemandWeights: DEFAULT_TRAFFIC_DEMAND_WEIGHTS,
            }));
        },
        returnToSandbox: () => {
            const snapshot = get().sandbox;
            if (get().mode !== 'morning-rush' || snapshot === null) return;
            resetTraffic();
            restoreEditor(snapshot);
            set({
                mode: 'sandbox',
                sandbox: null,
                isTrafficLocationsVisible: true,
                trafficDemandWeights: DEFAULT_TRAFFIC_DEMAND_WEIGHTS,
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
                get().mode !== 'morning-rush' ||
                !MORNING_RUSH.trafficRelationships.some(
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
            if (get().mode !== 'morning-rush') return;
            set({ trafficDemandWeights: DEFAULT_TRAFFIC_DEMAND_WEIGHTS });
        },
    }));
