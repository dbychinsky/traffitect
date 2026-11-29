import { useState, type ReactElement } from 'react';
import { FixedConstructionCrosshair } from '#/components/Hud/FixedConstructionCrosshair';
import { HistoryPanel } from '#/components/Hud/HistoryPanel';
import { MobileConstructionActions } from '#/components/Hud/MobileConstructionActions';
import { MobileEditorControls } from '#/components/Hud/MobileEditorControls';
import { MobileOptionsPanel } from '#/components/Hud/MobileOptionsPanel';
import { MobileToolActions } from '#/components/Hud/MobileToolActions';
import { MobileStatusBar } from '#/components/Hud/MobileStatusBar';
import { ToolCatalogue } from '#/components/Hud/ToolCatalogue';
import { ToolCategoryRail } from '#/components/Hud/ToolCategoryRail';
import { ToolSettings } from '#/components/Hud/ToolSettings';
import { TrafficWindow } from '#/components/Hud/TrafficWindow';
import type { HudToolDefinition } from '#/components/Hud/editorToolRegistry';
import { useEditorToolActions } from '#/components/Hud/useEditorToolActions';
import { useHudStore, type HudToolCategory } from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import mobileStyles from './MobileHud.module.css';

/**
 * Composes the mobile HUD as a compact status, map, and bottom dock layout.
 */
export function MobileHud(): ReactElement {
    const [isCatalogueVisible, setCatalogueVisible] = useState(false);
    const [isOptionsVisible, setOptionsVisible] = useState(false);
    const [isTrafficVisible, setTrafficVisible] = useState(false);
    const isRoadToolActive = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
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
            return;
        }
        setOptionsVisible(false);
        setCatalogueVisible(true);
        handleSelectCategory(category);
    }

    function selectTool(tool: HudToolDefinition): void {
        setCatalogueVisible(false);
        handleSelectTool(tool);
    }

    function hideCatalogue(): void {
        setCatalogueVisible(false);
    }

    function toggleOptions(): void {
        setOptionsVisible(!isOptionsVisible);
        setTrafficVisible(false);
        setCatalogueVisible(false);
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
    }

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
            <div className={mobileStyles.bottomDock} data-hud-window-obstacle>
                <MobileConstructionActions />
                <MobileToolActions />
                {(isRoadToolActive && isCatalogueVisible) ||
                (!isRoadToolActive && selectedTool !== undefined) ? (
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
                <ToolCategoryRail
                    className={mobileStyles.categoryToolbar}
                    isOptionsActive={isOptionsVisible}
                    onSelectCategory={selectCategory}
                    onSelectOptions={toggleOptions}
                />
            </div>
            {isOptionsVisible ? <MobileOptionsPanel /> : null}
            {!isTrafficVisible && !isOptionsVisible ? (
                <HistoryPanel layout="mobile" />
            ) : null}
            <FixedConstructionCrosshair />
            {!isTrafficVisible && !isOptionsVisible ? (
                <MobileEditorControls />
            ) : null}
        </div>
    );
}
