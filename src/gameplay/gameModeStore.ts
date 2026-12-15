import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { MORNING_RUSH } from '#/gameplay/morningRush';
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
    readonly isTrafficLocationsVisible: boolean;
    loadMorningRush: () => void;
    restartScenario: () => void;
    returnToSandbox: () => void;
    toggleTrafficLocations: () => void;
}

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
        isTrafficLocationsVisible: true,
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
            }));
        },
        restartScenario: () => {
            if (get().mode !== 'morning-rush') return;
            resetTraffic();
            restoreEditor(initialScenario());
            set((state) => ({
                cameraRevision: state.cameraRevision + 1,
                isTrafficLocationsVisible: true,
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
            });
        },
        toggleTrafficLocations: () =>
            set((state) => ({
                isTrafficLocationsVisible: !state.isTrafficLocationsVisible,
            })),
    }));
