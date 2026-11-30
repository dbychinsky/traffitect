import {
    getHudTools,
    getRoadProfileForHudTool,
    isHudRoadTool,
    isHudTrafficControlMarkingTool,
    type HudToolDefinition,
} from '#/components/Hud/editorToolRegistry';
import type { RoadProfile } from '#/roads/model';
import {
    useRoadEditorStore,
    type RoadShape,
    type PavementWordEditorMode,
    type TrafficSignEditMode,
} from '#/state/roadEditorStore';
import {
    useHudStore,
    type HudToolCategory,
    type HudToolId,
} from '#/state/hudStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';

interface EditorToolActionsOptions {
    readonly closeCatalogueAfterToolSelection?: boolean;
}

interface EditorToolActions {
    readonly activeCategory: HudToolCategory | null;
    readonly selectedTool: HudToolId | undefined;
    readonly handleCloseCatalogue: () => void;
    readonly handleSelectCategory: (category: HudToolCategory) => void;
    readonly handleSelectTool: (tool: HudToolDefinition) => void;
}

/**
 * Shares editor tool selection semantics between desktop and mobile HUDs.
 */
export function useEditorToolActions(
    options: EditorToolActionsOptions = {},
): EditorToolActions {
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
    const selectPavementWordEditMode = useRoadEditorStore(
        (state) => state.selectPavementWordEditMode,
    );
    const selectedRoadProfile: RoadProfile = useRoadEditorStore(
        (state) => state.selectedRoadProfile,
    );
    const selectedRoadShape: RoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );

    function clearActiveEditor(): void {
        useLaneConnectorStore.getState().deactivate();
        useApproachPriorityStore.getState().deactivate();
        deactivateRoadTool();
        selectCrosswalkEditMode(null);
        selectTrafficSignMode(null);
        selectLaneMovementTool(false);
        selectPavementWordEditMode(null);
    }

    function handleSelectCategory(category: HudToolCategory): void {
        clearActiveEditor();
        selectCategory(category);

        const rememberedToolId: HudToolId | undefined =
            lastToolByCategory[category];
        const rememberedTool: HudToolDefinition | undefined = getHudTools(
            category,
        ).find((tool) => tool.id === rememberedToolId);

        if (
            activeCategory !== category &&
            category !== 'junctions' &&
            rememberedTool !== undefined
        ) {
            handleSelectTool(rememberedTool);
        }
    }

    function handleSelectTool(tool: HudToolDefinition): void {
        const hudSelection = useHudStore.getState().selectedObject;
        const selectedJunction =
            tool.category === 'junctions' && hudSelection?.kind === 'junction'
                ? hudSelection.id
                : null;
        clearActiveEditor();
        selectHudTool(tool.category, tool.id);

        if (isHudRoadTool(tool.id)) {
            selectRoadTool(
                getRoadProfileForHudTool(selectedRoadProfile, tool.id),
                selectedRoadShape,
            );
        } else if (tool.id === 'lane-lines') {
            useRoadEditorStore.getState().selectLongitudinalMarkingTool(true);
        } else if (tool.id === 'lane-connector') {
            selectLaneMovementTool(true);
            useLaneConnectorStore.getState().activate();
            useLaneConnectorStore.getState().selectNode(selectedJunction);
        } else if (tool.id === 'approach-priority') {
            useApproachPriorityStore.getState().activate();
            useApproachPriorityStore.getState().selectNode(selectedJunction);
        } else if (tool.id === 'traffic-lights') {
            useApproachPriorityStore.getState().deactivate();
        } else if (tool.id === 'lane-arrows') {
            selectLaneMovementTool(true);
        } else if (isHudPavementWordTool(tool.id)) {
            const mode: PavementWordEditorMode = {
                action: 'place',
                templateId: getPavementWordTemplateId(tool.id),
            };
            selectPavementWordEditMode(mode);
        } else if (isHudTrafficControlMarkingTool(tool.id)) {
            useRoadEditorStore.getState().selectTrafficControlMarkingEditMode({
                action: 'place',
                type: tool.id,
            });
        } else if (tool.id === 'crosswalk') {
            useRoadEditorStore
                .getState()
                .selectCrosswalkEditMode('place-crosswalk');
        } else if (tool.id === 'demolish-road') {
            selectRoadRemovalTool();
        } else {
            selectTrafficSignMode(tool.id === 'sign-stop' ? 'stop' : 'yield');
        }

        if (options.closeCatalogueAfterToolSelection === true) {
            closeCatalogue();
        }
    }

    function handleCloseCatalogue(): void {
        clearActiveEditor();
        closeCatalogue();
    }

    const selectedTool: HudToolId | undefined =
        activeCategory === null
            ? undefined
            : lastToolByCategory[activeCategory];

    return {
        activeCategory,
        handleCloseCatalogue,
        handleSelectCategory,
        handleSelectTool,
        selectedTool,
    };
}

function isHudPavementWordTool(
    tool: HudToolId,
): tool is
    | 'word-stop'
    | 'word-stop-ahead'
    | 'word-yield-ahead'
    | 'word-slow'
    | 'word-only' {
    return (
        tool === 'word-stop' ||
        tool === 'word-stop-ahead' ||
        tool === 'word-yield-ahead' ||
        tool === 'word-slow' ||
        tool === 'word-only'
    );
}

function getPavementWordTemplateId(
    tool: Extract<
        HudToolId,
        | 'word-stop'
        | 'word-stop-ahead'
        | 'word-yield-ahead'
        | 'word-slow'
        | 'word-only'
    >,
): PavementWordEditorMode['templateId'] {
    switch (tool) {
        case 'word-stop':
            return 'STOP';
        case 'word-stop-ahead':
            return 'STOP_AHEAD';
        case 'word-yield-ahead':
            return 'YIELD_AHEAD';
        case 'word-slow':
            return 'SLOW';
        case 'word-only':
            return 'ONLY';
    }
}
