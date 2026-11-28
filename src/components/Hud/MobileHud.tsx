import { useState, type ReactElement } from 'react';
import { FixedConstructionCrosshair } from '#/components/Hud/FixedConstructionCrosshair';
import { HistoryPanel } from '#/components/Hud/HistoryPanel';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { MobileEditorControls } from '#/components/Hud/MobileEditorControls';
import { MobileStatusBar } from '#/components/Hud/MobileStatusBar';
import { OffsetConstructionPointer } from '#/components/Hud/OffsetConstructionPointer';
import { ToolCatalogue } from '#/components/Hud/ToolCatalogue';
import { ToolCategoryRail } from '#/components/Hud/ToolCategoryRail';
import { ToolSettings } from '#/components/Hud/ToolSettings';
import { TrafficWindow } from '#/components/Hud/TrafficWindow';
import type { HudToolDefinition } from '#/components/Hud/editorToolRegistry';
import { useEditorToolActions } from '#/components/Hud/useEditorToolActions';
import type { HudToolCategory } from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './EditorHud.module.css';
import mobileStyles from './MobileHud.module.css';

/**
 * Composes the mobile HUD as a compact status, map, and bottom dock layout.
 */
export function MobileHud(): ReactElement {
    const [isCatalogueVisible, setCatalogueVisible] = useState(true);
    const isRoadToolActive = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const {
        activeCategory,
        handleCloseCatalogue,
        handleSelectCategory,
        handleSelectTool,
        selectedTool,
    } = useEditorToolActions({
        closeCatalogueAfterToolSelection: false,
    });

    function selectCategory(category: HudToolCategory): void {
        setCatalogueVisible(true);
        handleSelectCategory(category);
    }

    function selectTool(tool: HudToolDefinition): void {
        setCatalogueVisible(false);
        handleSelectTool(tool);
    }

    function closeCatalogue(): void {
        setCatalogueVisible(false);
        handleCloseCatalogue();
    }

    return (
        <div
            className={mobileStyles.root}
            data-road-construction={isRoadToolActive}
        >
            <MobileStatusBar />
            <TrafficWindow />
            <div className={mobileStyles.bottomDock}>
                {activeCategory !== null && isCatalogueVisible ? (
                    <ToolCatalogue
                        category={activeCategory}
                        layout="mobile"
                        selectedTool={selectedTool}
                        onClose={closeCatalogue}
                        onSelectTool={selectTool}
                    />
                ) : null}
                <ToolSettings
                    category={activeCategory}
                    layout="mobile"
                    selectedTool={selectedTool}
                />
                <ManagedHudPanel
                    className={styles.mobileManagedTools}
                    defaultPosition={{ x: 105, y: 760 }}
                    title="Tools"
                    windowId="tools"
                >
                    <ToolCategoryRail
                        className={styles.mobileCategoryRail}
                        onSelectCategory={selectCategory}
                    />
                </ManagedHudPanel>
                <HistoryPanel layout="mobile" />
            </div>
            <FixedConstructionCrosshair />
            <OffsetConstructionPointer />
            <MobileEditorControls />
        </div>
    );
}
