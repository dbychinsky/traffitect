import { useState, type ReactElement } from 'react';
import { FixedConstructionCrosshair } from '#/components/Hud/FixedConstructionCrosshair';
import { HistoryPanel } from '#/components/Hud/HistoryPanel';
import { MobileConstructionActions } from '#/components/Hud/MobileConstructionActions';
import { RoadEditNotice } from '#/components/Hud/RoadEditNotice';
import { MobileEditorControls } from '#/components/Hud/MobileEditorControls';
import { MobileOptionsPanel } from '#/components/Hud/MobileOptionsPanel';
import { MobileToolActions } from '#/components/Hud/MobileToolActions';
import { MobileStatusBar } from '#/components/Hud/MobileStatusBar';
import {
    getHudTools,
    type HudToolDefinition,
} from '#/components/Hud/editorToolRegistry';
import { ToolCatalogue } from '#/components/Hud/ToolCatalogue';
import { ToolCategoryRail } from '#/components/Hud/ToolCategoryRail';
import { ToolSettings } from '#/components/Hud/ToolSettings';
import { TrafficWindow } from '#/components/Hud/TrafficWindow';
import { useEditorToolActions } from '#/components/Hud/useEditorToolActions';
import { useHudStore, type HudToolCategory } from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import mobileStyles from './MobileHud.module.css';

/**
 * Composes the mobile HUD as a compact status, map, and bottom dock layout.
 */
export function MobileHud(): ReactElement {
    const [isCatalogueVisible, setCatalogueVisible] = useState(false);
    const [isOptionsVisible, setOptionsVisible] = useState(false);
    const [isTrafficVisible, setTrafficVisible] = useState(false);
    const [areSettingsVisible, setSettingsVisible] = useState(false);
    const isRoadToolActive = useRoadEditorStore(
        (state) => state.isRoadToolActive,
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
    const isTrafficPanelCollapsed: boolean = useHudStore(
        (state) => state.isTrafficPanelCollapsed,
    );
    const toggleTrafficPanel: () => void = useHudStore(
        (state) => state.toggleTrafficPanel,
    );
    const {
        activeCategory,
        handleSelectCategory,
        handleSelectTool,
        selectedTool,
    } = useEditorToolActions({
        closeCatalogueAfterToolSelection: false,
    });

    function selectCategory(category: HudToolCategory): void {
        if (activeCategory === category) {
            setCatalogueVisible(!isCatalogueVisible);
            setSettingsVisible(false);
            return;
        }
        setOptionsVisible(false);
        setSettingsVisible(false);
        setCatalogueVisible(true);
        handleSelectCategory(category);
    }

    function selectTool(tool: HudToolDefinition): void {
        setCatalogueVisible(false);
        setSettingsVisible(tool.id === 'traffic-lights');
        handleSelectTool(tool);
    }

    function hideCatalogue(): void {
        setCatalogueVisible(false);
        setSettingsVisible(false);
    }

    function toggleOptions(): void {
        setOptionsVisible(!isOptionsVisible);
        setTrafficVisible(false);
        setCatalogueVisible(false);
        setSettingsVisible(false);
    }

    function toggleTraffic(): void {
        if (isTrafficVisible) {
            setTrafficVisible(false);
            return;
        }
        if (isTrafficPanelCollapsed) {
            toggleTrafficPanel();
        }
        setTrafficVisible(true);
        setOptionsVisible(false);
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
                isTrafficVisible={isTrafficVisible}
                onOpenTraffic={toggleTraffic}
            />
            {isTrafficVisible ? <TrafficWindow /> : null}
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
                {isRoadToolActive && !isCatalogueVisible ? (
                    <MobileConstructionActions />
                ) : null}
                {!isRoadToolActive && isToolSelected && !isCatalogueVisible ? (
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
                        isOptionsActive={isOptionsVisible}
                        onSelectCategory={selectCategory}
                        onSelectOptions={toggleOptions}
                    />
                )}
            </div>
            {isOptionsVisible ? <MobileOptionsPanel /> : null}
            {!isTrafficVisible && !isOptionsVisible ? (
                <HistoryPanel
                    className={mobileStyles.historyControls}
                    layout="mobile"
                />
            ) : null}
            <FixedConstructionCrosshair />
            {!isTrafficVisible && !isOptionsVisible ? (
                <MobileEditorControls />
            ) : null}
        </div>
    );
}
