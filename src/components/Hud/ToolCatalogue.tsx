import type { ReactElement } from 'react';
import {
    getHudCategoryLabel,
    getHudToolIcon,
    getHudTools,
    type HudToolDefinition,
} from '#/components/Hud/editorToolRegistry';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useHudStore,
    type HudToolCategory,
    type HudToolId,
} from '#/state/hudStore';
import styles from './EditorHud.module.css';

interface ToolCatalogueProps {
    readonly category: HudToolCategory;
    readonly className?: string;
    readonly layout?: 'desktop' | 'mobile';
    readonly selectedTool: HudToolId | undefined;
    readonly onClose: () => void;
    readonly onSelectTool: (tool: HudToolDefinition) => void;
}

/**
 * Shows the direct tool choices for the selected category without nesting.
 */
export function ToolCatalogue({
    category,
    className,
    layout = 'desktop',
    selectedTool,
    onClose,
    onSelectTool,
}: ToolCatalogueProps): ReactElement {
    const selectedObject = useHudStore((state) => state.selectedObject);
    const selectedRoadProfile = useRoadEditorStore(
        (state) => state.selectedRoadProfile,
    );
    const isJunctionSelected: boolean =
        selectedObject?.kind === 'junction' &&
        selectedObject.category === 'junctions';
    const tools: readonly HudToolDefinition[] = getHudTools(category);
    const title: string = getHudCategoryLabel(category);

    const content = (
        <div className={styles.catalogueGrid}>
            {category === 'junctions' && !isJunctionSelected ? (
                <p className={styles.catalogueHint}>
                    Tap or click an intersection on the map to select it.
                </p>
            ) : null}
            {tools.map((tool) => (
                <button
                    key={tool.id}
                    aria-label={tool.label}
                    aria-pressed={selectedTool === tool.id}
                    className={styles.toolCard}
                    disabled={category === 'junctions' && !isJunctionSelected}
                    title={tool.label}
                    type="button"
                    onClick={() => onSelectTool(tool)}
                >
                    <RoadIcon
                        kind={getHudToolIcon(tool, selectedRoadProfile)}
                    />
                    <span aria-hidden="true">{tool.shortLabel}</span>
                </button>
            ))}
        </div>
    );
    const closeAction = (
        <HudIconButton
            ariaLabel={`Close ${title} catalogue`}
            icon="close"
            isSmall
            onClick={onClose}
        />
    );

    return layout === 'mobile' ? (
        <div
            aria-label={`${title} catalogue`}
            className={styles.mobileContextualCatalogue}
        >
            {content}
        </div>
    ) : (
        <HudPanel
            className={
                className === undefined
                    ? styles.catalogue
                    : `${styles.catalogue} ${className}`
            }
            title={title}
            trailingAction={closeAction}
        >
            {content}
        </HudPanel>
    );
}
