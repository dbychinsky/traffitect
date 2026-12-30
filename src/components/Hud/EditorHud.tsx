import { useEffect, type ReactElement } from 'react';
import { HUD_TOOL_CATEGORIES } from '#/components/Hud/editorToolRegistry';
import { HistoryPanel } from '#/components/Hud/HistoryPanel';
import { RoadEditNotice } from '#/components/Hud/RoadEditNotice';
import { SimulationBar } from '#/components/Hud/SimulationBar';
import { ToolSettings } from '#/components/Hud/ToolSettings';
import { ToolCatalogue } from '#/components/Hud/ToolCatalogue';
import { ToolCategoryRail } from '#/components/Hud/ToolCategoryRail';
import { useRoadEditorStore, type RoadShape } from '#/state/roadEditorStore';
import { useHudStore, type HudToolCategory } from '#/state/hudStore';
import { useEditorToolActions } from '#/components/Hud/useEditorToolActions';
import { useSimulationControl } from '#/components/Hud/useSimulationControl';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useDepotToolStore } from '#/state/depotToolStore';
import styles from './EditorHud.module.css';

/**
 * Composes the bottom edge of the desktop HUD: simulation, tools, and history
 * in one row, with the options of the active tool category above it.
 */
export function EditorHud(): ReactElement {
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const {
        activeCategory,
        handleCloseCatalogue,
        handleSelectCategory,
        handleSelectTool,
        selectedTool,
    } = useEditorToolActions();

    useEditorKeyboardShortcuts(handleSelectCategory);

    return (
        <div
            className={styles.editorHud}
            data-road-construction={isRoadToolActive}
        >
            <div className={styles.toolShelf}>
                <RoadEditNotice layout="desktop" />
                <div className={styles.toolPanels}>
                    <ToolSettings
                        layout="desktop"
                        category={activeCategory}
                        selectedTool={selectedTool}
                    />
                    {activeCategory === null ? null : (
                        <ToolCatalogue
                            category={activeCategory}
                            selectedTool={
                                // Escape can stop a road tool while its
                                // catalogue stays open.
                                activeCategory === 'roads' && !isRoadToolActive
                                    ? undefined
                                    : selectedTool
                            }
                            onClose={handleCloseCatalogue}
                            onSelectTool={handleSelectTool}
                        />
                    )}
                </div>
            </div>
            <div className={styles.bottomBar}>
                <div data-hud-window-obstacle>
                    <SimulationBar />
                </div>
                <div data-hud-window-obstacle>
                    <ToolCategoryRail onSelectCategory={handleSelectCategory} />
                </div>
                <div data-hud-window-obstacle>
                    <HistoryPanel />
                </div>
            </div>
        </div>
    );
}

function useEditorKeyboardShortcuts(
    selectCategory: (category: HudToolCategory) => void,
): void {
    const { run: runSimulationControl } = useSimulationControl();
    const activateRoadTool: () => void = useRoadEditorStore(
        (state) => state.activateRoadTool,
    );
    const cancelRoad: () => void = useRoadEditorStore(
        (state) => state.cancelRoad,
    );
    const deactivateRoadTool: () => void = useRoadEditorStore(
        (state) => state.deactivateRoadTool,
    );
    const draft = useRoadEditorStore((state) => state.draft);
    const finishRoad: () => void = useRoadEditorStore(
        (state) => state.finishRoad,
    );
    const isRoadRemovalToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadRemovalToolActive,
    );
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const selectedRoadShape: RoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const trafficSignEditMode = useRoadEditorStore(
        (state) => state.trafficSignEditMode,
    );
    const crosswalkEditMode = useRoadEditorStore(
        (state) => state.crosswalkEditMode,
    );
    const trafficControlMarkingEditMode = useRoadEditorStore(
        (state) => state.trafficControlMarkingEditMode,
    );
    const hasPickedUpMarking: boolean = useRoadEditorStore(
        (state) => state.selectedTrafficControlMarkingApproach !== null,
    );
    const cancelTrafficControlMarkingSelection: () => void = useRoadEditorStore(
        (state) => state.cancelTrafficControlMarkingSelection,
    );
    const isLongitudinalMarkingToolActive: boolean = useRoadEditorStore(
        (state) => state.isLongitudinalMarkingToolActive,
    );
    const hasLongitudinalAnchor: boolean = useRoadEditorStore(
        (state) => state.longitudinalMarkingAnchor !== null,
    );
    const cancelLongitudinalMarkingAnchor: () => void = useRoadEditorStore(
        (state) => state.cancelLongitudinalMarkingAnchor,
    );
    const redo: () => void = useRoadEditorStore((state) => state.redo);
    const undo: () => void = useRoadEditorStore((state) => state.undo);
    const closeCatalogue = useHudStore((state) => state.closeCatalogue);
    const activeCategory = useHudStore((state) => state.activeCategory);

    useEffect(() => {
        function onKeyDown(event: KeyboardEvent): void {
            if (isEditableTarget(event.target)) {
                return;
            }
            const letter: string | null = getShortcutLetter(event);
            const isCommand: boolean = event.ctrlKey || event.metaKey;
            if (isCommand && letter === 'z') {
                event.preventDefault();
                if (event.shiftKey) {
                    redo();
                } else {
                    undo();
                }
                return;
            }
            if (isCommand && letter === 'y') {
                event.preventDefault();
                redo();
                return;
            }
            if (event.ctrlKey || event.metaKey || event.altKey) {
                return;
            }
            if (letter === 'p' && !event.repeat) {
                runSimulationControl();
                return;
            }
            const category: HudToolCategory | undefined =
                HUD_TOOL_CATEGORIES[Number(event.key) - 1]?.id;
            if (category !== undefined && !event.repeat) {
                selectCategory(category);
                return;
            }
            const depotTool = useDepotToolStore.getState();
            if (letter === 'r' && depotTool.mode === 'place') {
                depotTool.rotate(event.shiftKey ? -1 : 1);
                return;
            }
            if (letter === 'r') {
                depotTool.deactivate();
                useLaneConnectorStore.getState().deactivate();
                useApproachPriorityStore.getState().deactivate();
                activateRoadTool();
                return;
            }
            if (
                event.key === 'Enter' &&
                isRoadToolActive &&
                selectedRoadShape === 'curved'
            ) {
                finishRoad();
                return;
            }
            if (event.key !== 'Escape') {
                return;
            }
            if (depotTool.mode !== null) {
                depotTool.deactivate();
                return;
            }
            if (useLaneConnectorStore.getState().isActive) {
                useLaneConnectorStore.getState().deactivate();
                useRoadEditorStore.getState().selectLaneMovementTool(false);
                return;
            }
            if (useApproachPriorityStore.getState().isActive) {
                useApproachPriorityStore.getState().deactivate();
                return;
            }
            if (draft !== null) {
                cancelRoad();
                return;
            }
            if (hasPickedUpMarking) {
                cancelTrafficControlMarkingSelection();
                return;
            }
            if (hasLongitudinalAnchor) {
                cancelLongitudinalMarkingAnchor();
                return;
            }
            if (
                isRoadToolActive ||
                isRoadRemovalToolActive ||
                trafficSignEditMode !== null ||
                crosswalkEditMode !== null ||
                trafficControlMarkingEditMode !== null ||
                isLongitudinalMarkingToolActive ||
                useRoadEditorStore.getState().isLaneMovementToolActive ||
                useRoadEditorStore.getState().isSpeedLimitToolActive ||
                useRoadEditorStore.getState().pavementWordEditMode !== null
            ) {
                deactivateRoadTool();
                return;
            }
            if (activeCategory !== null) {
                closeCatalogue();
                return;
            }
            useHudStore.getState().clearSelectedObject();
        }

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [
        activateRoadTool,
        activeCategory,
        cancelLongitudinalMarkingAnchor,
        cancelRoad,
        cancelTrafficControlMarkingSelection,
        closeCatalogue,
        crosswalkEditMode,
        deactivateRoadTool,
        draft,
        finishRoad,
        hasLongitudinalAnchor,
        hasPickedUpMarking,
        isLongitudinalMarkingToolActive,
        isRoadRemovalToolActive,
        isRoadToolActive,
        redo,
        runSimulationControl,
        selectCategory,
        selectedRoadShape,
        trafficControlMarkingEditMode,
        trafficSignEditMode,
        undo,
    ]);
}

/**
 * Returns the Latin letter of a shortcut in every keyboard layout.
 *
 * Layouts such as Russian report another character, so the position of the key
 * decides there.
 */
function getShortcutLetter({ code, key }: KeyboardEvent): string | null {
    const letter: string = key.toLowerCase();
    if (/^[a-z]$/.test(letter)) return letter;

    return /^Key[A-Z]$/.test(code) ? code.slice(-1).toLowerCase() : null;
}

function isEditableTarget(target: EventTarget | null): boolean {
    return (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
    );
}
