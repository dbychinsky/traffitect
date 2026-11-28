import { useEffect, type ReactElement } from 'react';
import {
    getHudTools,
    getRoadProfileForHudTool,
    isHudRoadTool,
    isHudTrafficControlMarkingTool,
    type HudToolDefinition,
} from '#/components/Hud/editorToolRegistry';
import { HistoryPanel } from '#/components/Hud/HistoryPanel';
import { ToolSettings } from '#/components/Hud/ToolSettings';
import { ToolCatalogue } from '#/components/Hud/ToolCatalogue';
import { ToolCategoryRail } from '#/components/Hud/ToolCategoryRail';
import { FixedConstructionCrosshair } from '#/components/Hud/FixedConstructionCrosshair';
import { MobileEditorControls } from '#/components/Hud/MobileEditorControls';
import { OffsetConstructionPointer } from '#/components/Hud/OffsetConstructionPointer';
import type { RoadProfile } from '#/roads/model';
import {
    useRoadEditorStore,
    type RoadShape,
    type TrafficSignEditMode,
} from '#/state/roadEditorStore';
import {
    useHudStore,
    type HudToolCategory,
    type HudToolId,
} from '#/state/hudStore';
import styles from './EditorHud.module.css';

/**
 * Composes the independent editor HUD panels around the map viewport.
 */
export function EditorHud(): ReactElement {
    const activeCategory: HudToolCategory | null = useHudStore(
        (state) => state.activeCategory,
    );
    const lastToolByCategory = useHudStore((state) => state.lastToolByCategory);
    const selectCategory = useHudStore((state) => state.selectCategory);
    const selectHudTool = useHudStore((state) => state.selectTool);
    const closeCatalogue = useHudStore((state) => state.closeCatalogue);
    const deactivateRoadTool: () => void = useRoadEditorStore(
        (state) => state.deactivateRoadTool,
    );
    const selectCrosswalkEditMode: (mode: null) => void = useRoadEditorStore(
        (state) => state.selectCrosswalkEditMode,
    );
    const selectTrafficSignMode: (mode: TrafficSignEditMode | null) => void =
        useRoadEditorStore((state) => state.selectTrafficSignMode);
    const selectRoadRemovalTool: () => void = useRoadEditorStore(
        (state) => state.selectRoadRemovalTool,
    );
    const selectRoadTool: (profile: RoadProfile, shape: RoadShape) => void =
        useRoadEditorStore((state) => state.selectRoadTool);
    const selectLaneMovementTool: (isActive: boolean) => void =
        useRoadEditorStore((state) => state.selectLaneMovementTool);
    const selectedRoadProfile: RoadProfile = useRoadEditorStore(
        (state) => state.selectedRoadProfile,
    );
    const selectedRoadShape: RoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );

    useEditorKeyboardShortcuts();

    function clearActiveEditor(): void {
        deactivateRoadTool();
        selectCrosswalkEditMode(null);
        selectTrafficSignMode(null);
        selectLaneMovementTool(false);
    }

    function handleSelectCategory(category: HudToolCategory): void {
        clearActiveEditor();
        selectCategory(category);

        const rememberedToolId: HudToolId | undefined =
            lastToolByCategory[category];
        const rememberedTool: HudToolDefinition | undefined = getHudTools(
            category,
        ).find((tool) => tool.id === rememberedToolId);

        if (activeCategory !== category && rememberedTool !== undefined) {
            handleSelectTool(rememberedTool);
        }
    }

    function handleSelectTool(tool: HudToolDefinition): void {
        selectHudTool(tool.category, tool.id);

        if (isHudRoadTool(tool.id)) {
            selectRoadTool(
                getRoadProfileForHudTool(selectedRoadProfile, tool.id),
                selectedRoadShape,
            );
            return;
        }
        if (tool.id === 'lane-lines') {
            useRoadEditorStore.getState().selectLongitudinalMarkingTool(true);
            return;
        }
        if (tool.id === 'lane-arrows') {
            selectLaneMovementTool(true);
            return;
        }
        if (isHudTrafficControlMarkingTool(tool.id)) {
            useRoadEditorStore.getState().selectTrafficControlMarkingEditMode({
                action: 'place',
                type: tool.id,
            });
            return;
        }
        if (tool.id === 'crosswalk') {
            useRoadEditorStore
                .getState()
                .selectCrosswalkEditMode('place-crosswalk');
            return;
        }
        if (tool.id === 'demolish-road') {
            selectRoadRemovalTool();
            return;
        }
        selectTrafficSignMode(tool.id === 'sign-stop' ? 'stop' : 'yield');
    }

    function handleCloseCatalogue(): void {
        clearActiveEditor();
        closeCatalogue();
    }

    const selectedTool: HudToolId | undefined =
        activeCategory === null
            ? undefined
            : lastToolByCategory[activeCategory];

    return (
        <div
            className={styles.editorHud}
            data-road-construction={isRoadToolActive}
        >
            <ToolCategoryRail onSelectCategory={handleSelectCategory} />
            {activeCategory === null ? null : (
                <ToolCatalogue
                    category={activeCategory}
                    selectedTool={selectedTool}
                    onClose={handleCloseCatalogue}
                    onSelectTool={handleSelectTool}
                />
            )}
            <ToolSettings
                category={activeCategory}
                selectedTool={selectedTool}
            />
            <HistoryPanel />
            <FixedConstructionCrosshair />
            <OffsetConstructionPointer />
            <MobileEditorControls />
        </div>
    );
}

function useEditorKeyboardShortcuts(): void {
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
            if (event.ctrlKey && event.key.toLowerCase() === 'z') {
                event.preventDefault();
                undo();
                return;
            }
            if (event.ctrlKey && event.key.toLowerCase() === 'y') {
                event.preventDefault();
                redo();
                return;
            }
            if (event.key.toLowerCase() === 'r') {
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
                isLongitudinalMarkingToolActive
            ) {
                deactivateRoadTool();
                return;
            }
            if (activeCategory !== null) {
                closeCatalogue();
            }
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
        selectedRoadShape,
        trafficControlMarkingEditMode,
        trafficSignEditMode,
        undo,
    ]);
}

function isEditableTarget(target: EventTarget | null): boolean {
    return (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
    );
}
