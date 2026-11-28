import type { ReactElement } from 'react';
import {
    getHudCategoryLabel,
    getHudTools,
    type HudToolDefinition,
} from '#/components/Hud/editorToolRegistry';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import type { HudToolCategory, HudToolId } from '#/state/hudStore';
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
    const tools: readonly HudToolDefinition[] = getHudTools(category);
    const title: string = getHudCategoryLabel(category);

    const content = (
        <div className={styles.catalogueGrid}>
            {tools.map((tool) => (
                <button
                    key={tool.id}
                    aria-label={tool.label}
                    aria-pressed={selectedTool === tool.id}
                    className={styles.toolCard}
                    title={tool.label}
                    type="button"
                    onClick={() => onSelectTool(tool)}
                >
                    <RoadIcon kind={tool.icon} />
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
        <ManagedHudPanel
            className={styles.mobileManagedCatalogue}
            defaultPosition={{ x: 12, y: 170 }}
            headerAction={closeAction}
            title={title}
            windowId="catalogue"
        >
            {content}
        </ManagedHudPanel>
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
