import { useEffect, useState, type ReactElement } from 'react';
import { FixedConstructionCrosshair } from '#/components/Hud/FixedConstructionCrosshair';
import { HistoryPanel } from '#/components/Hud/HistoryPanel';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { MobileConstructionActions } from '#/components/Hud/MobileConstructionActions';
import { ObjectStatisticsPanel } from '#/components/Hud/ObjectStatisticsPanel';
import { RoadEditNotice } from '#/components/Hud/RoadEditNotice';
import { MobileEditorControls } from '#/components/Hud/MobileEditorControls';
import { MobileOptionsPanel } from '#/components/Hud/MobileOptionsPanel';
import { MobileToolActions } from '#/components/Hud/MobileToolActions';
import {
    MobileStatusBar,
    type MobileOverlay,
} from '#/components/Hud/MobileStatusBar';
import {
    getHudTools,
    type HudToolDefinition,
} from '#/components/Hud/editorToolRegistry';
import { ScenarioGoalsPanel } from '#/components/Hud/ScenarioGoalsPanel';
import { ToolCatalogue } from '#/components/Hud/ToolCatalogue';
import { ToolCategoryRail } from '#/components/Hud/ToolCategoryRail';
import { ToolSettings } from '#/components/Hud/ToolSettings';
import { TrafficDemandPanel } from '#/components/Hud/TrafficDemandPanel';
import { TrafficFlowLegend } from '#/components/Hud/TrafficFlowLegend';
import { TrafficStatisticsPanel } from '#/components/Hud/TrafficStatisticsPanel';
import { TrafficWindow } from '#/components/Hud/TrafficWindow';
import {
    getHudLayoutBucket,
    type HudWindowId,
} from '#/components/Hud/hudWindowLayout';
import { useEditorToolActions } from '#/components/Hud/useEditorToolActions';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import {
    getInspectedTrafficObject,
    useHudStore,
    type HudToolCategory,
} from '#/state/hudStore';
import { useScenarioGoalStore } from '#/gameplay/scenarioGoalStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';
import mobileStyles from './MobileHud.module.css';

const OVERLAY_WINDOW_IDS: Readonly<Record<MobileOverlay, HudWindowId | null>> =
    Object.freeze({
        'game-mode': null,
        goals: 'scenario-goals',
        options: 'touch-settings',
        traffic: 'traffic',
        'traffic-demand': 'traffic-demand',
        'traffic-statistics': 'traffic-statistics',
    });

/**
 * Composes the mobile HUD as a compact status, map, and bottom dock layout.
 */
export function MobileHud(): ReactElement {
    const [isCatalogueVisible, setCatalogueVisible] = useState(false);
    const [overlay, setOverlay] = useState<MobileOverlay | null>(null);
    const [areSettingsVisible, setSettingsVisible] = useState(false);
    const isRoadToolActive = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const isRoadConstructionActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive && !state.isRoadUpgradeMode,
    );
    const isRouteSelectionActive: boolean = useVehicleRoutingStore(
        (state) => state.selectionMode !== 'none',
    );
    const approachPriorityNodeId = useApproachPriorityStore(
        (state) => state.nodeId,
    );
    const isToolSelected = useHudStore((state) => {
        const category: HudToolCategory | null = state.activeCategory;
        return (
            category !== null &&
            state.lastToolByCategory[category] !== undefined
        );
    });
    const isObjectInspected: boolean = useHudStore(
        (state) =>
            state.activeCategory === null &&
            getInspectedTrafficObject(state) !== null,
    );
    const isMapClear: boolean = overlay === null && !isObjectInspected;
    const isScenario: boolean = useGameModeStore(
        (state) => state.mode === 'scenario',
    );
    const hasGoals: boolean = useScenarioGoalStore(
        (state) => state.scenario !== null,
    );
    const setWindowCollapsed = useHudWindowStore((state) => state.setCollapsed);
    const {
        activeCategory,
        handleSelectCategory,
        handleSelectTool,
        selectedTool,
    } = useEditorToolActions({
        closeCatalogueAfterToolSelection: false,
    });

    // Reached goals must not stay hidden behind the closed window.
    useEffect(
        () =>
            useScenarioGoalStore.subscribe(({ areReached }, previous) => {
                if (areReached && !previous.areReached) {
                    setOverlay('goals');
                }
            }),
        [],
    );

    function selectCategory(category: HudToolCategory): void {
        if (activeCategory === category) {
            setCatalogueVisible(!isCatalogueVisible);
            setSettingsVisible(false);
            return;
        }
        setOverlay(null);
        setSettingsVisible(false);
        setCatalogueVisible(true);
        handleSelectCategory(category);
    }

    function selectTool(tool: HudToolDefinition): void {
        setCatalogueVisible(false);
        setSettingsVisible(
            tool.id === 'traffic-lights' ||
                tool.id === 'place-depot' ||
                tool.id === 'work-zone',
        );
        handleSelectTool(tool);
    }

    function hideCatalogue(): void {
        setCatalogueVisible(false);
        setSettingsVisible(false);
    }

    function toggleOverlay(nextOverlay: MobileOverlay): void {
        if (overlay === nextOverlay) {
            setOverlay(null);
            return;
        }
        // A window that was collapsed earlier must open with its content.
        const windowId: HudWindowId | null = OVERLAY_WINDOW_IDS[nextOverlay];
        if (windowId !== null) {
            setWindowCollapsed(
                getHudLayoutBucket(
                    'mobile',
                    window.innerWidth,
                    window.innerHeight,
                ),
                windowId,
                false,
            );
        }
        setOverlay(nextOverlay);
        setCatalogueVisible(false);
        setSettingsVisible(false);
    }

    const activeToolLabel: string | undefined = getHudTools(
        activeCategory ?? 'roads',
    ).find((tool) => tool.id === selectedTool)?.label;

    return (
        <div
            className={mobileStyles.root}
            data-road-construction={isRoadToolActive}
        >
            <MobileStatusBar
                overlay={overlay}
                onToggleOverlay={toggleOverlay}
            />
            {overlay === 'traffic' ? <TrafficWindow /> : null}
            {overlay === 'goals' ? (
                <ScenarioGoalsPanel onClose={() => setOverlay(null)} />
            ) : null}
            {overlay === 'traffic-demand' ? <TrafficDemandPanel /> : null}
            {overlay === 'traffic-statistics' ? (
                <TrafficStatisticsPanel />
            ) : null}
            {overlay === null && isObjectInspected ? (
                <ObjectStatisticsPanel />
            ) : null}
            {overlay === 'options' ? <MobileOptionsPanel /> : null}
            <div
                className={mobileStyles.bottomDock}
                data-hud-window-obstacle
                data-presentation={
                    isCatalogueVisible
                        ? 'tool-selection'
                        : isToolSelected
                          ? 'active-tool'
                          : 'idle'
                }
            >
                {isToolSelected && !isCatalogueVisible ? (
                    <div
                        className={mobileStyles.activeToolRow}
                        data-priority-tool={
                            selectedTool === 'approach-priority'
                        }
                    >
                        <span className={mobileStyles.activeToolLabel}>
                            {activeToolLabel ?? 'Editor tool'}
                        </span>
                        <button
                            aria-label="Return to tool selection"
                            className={mobileStyles.iconButton}
                            type="button"
                            onClick={() => {
                                setCatalogueVisible(true);
                                setSettingsVisible(false);
                            }}
                        >
                            <span aria-hidden="true">‹</span>
                        </button>
                        {selectedTool === 'approach-priority' ? null : (
                            <button
                                aria-expanded={areSettingsVisible}
                                aria-label={
                                    areSettingsVisible
                                        ? 'Collapse tool settings'
                                        : 'Expand tool settings'
                                }
                                className={mobileStyles.iconButton}
                                type="button"
                                onClick={() =>
                                    setSettingsVisible(!areSettingsVisible)
                                }
                            >
                                <span aria-hidden="true">⚙</span>
                            </button>
                        )}
                    </div>
                ) : null}
                {isToolSelected && !isCatalogueVisible ? (
                    <RoadEditNotice layout="mobile" />
                ) : null}
                {isRoadConstructionActive &&
                !isRouteSelectionActive &&
                !isCatalogueVisible ? (
                    <MobileConstructionActions />
                ) : null}
                {isRouteSelectionActive ||
                (!isRoadConstructionActive &&
                    isToolSelected &&
                    !isCatalogueVisible) ? (
                    <MobileToolActions />
                ) : null}
                {(areSettingsVisible && isToolSelected) ||
                (selectedTool === 'approach-priority' &&
                    approachPriorityNodeId !== null) ? (
                    <div className={mobileStyles.contextRow}>
                        <ToolSettings
                            category={activeCategory}
                            layout="mobile"
                            selectedTool={selectedTool}
                        />
                    </div>
                ) : null}
                {activeCategory !== null && isCatalogueVisible ? (
                    <ToolCatalogue
                        category={activeCategory}
                        layout="mobile"
                        selectedTool={selectedTool}
                        onClose={hideCatalogue}
                        onSelectTool={selectTool}
                    />
                ) : null}
                {isToolSelected && !isCatalogueVisible ? null : (
                    <ToolCategoryRail
                        className={mobileStyles.categoryToolbar}
                        isOptionsActive={overlay === 'options'}
                        onSelectCategory={selectCategory}
                        onSelectOptions={() => toggleOverlay('options')}
                    />
                )}
            </div>
            {isMapClear ? (
                <TrafficFlowLegend className={mobileStyles.flowLegend} />
            ) : null}
            {isMapClear ? (
                <div className={mobileStyles.mapControls}>
                    <HistoryPanel layout="mobile" />
                    {hasGoals ? (
                        <HudIconButton
                            ariaLabel="Open goals"
                            icon="goal"
                            isExpanded={false}
                            onClick={() => toggleOverlay('goals')}
                        />
                    ) : null}
                    {isScenario ? (
                        <HudIconButton
                            ariaLabel="Open traffic demand"
                            icon="demand"
                            isExpanded={false}
                            onClick={() => toggleOverlay('traffic-demand')}
                        />
                    ) : null}
                </div>
            ) : null}
            <FixedConstructionCrosshair />
            {isMapClear ? <MobileEditorControls /> : null}
        </div>
    );
}
