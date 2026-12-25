import type { PointerEvent, ReactElement, WheelEvent } from 'react';
import {
    getHudCategoryLabel,
    HUD_TOOL_CATEGORIES,
} from '#/components/Hud/editorToolRegistry';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import { useHudStore, type HudToolCategory } from '#/state/hudStore';
import styles from './EditorHud.module.css';

interface ToolCategoryRailProps {
    readonly className?: string;
    readonly onSelectCategory: (category: HudToolCategory) => void;
    readonly onSelectOptions?: () => void;
    readonly isOptionsActive?: boolean;
}

/**
 * Renders the permanent compact entry points for editor tool catalogues.
 */
export function ToolCategoryRail({
    className,
    onSelectCategory,
    onSelectOptions,
    isOptionsActive = false,
}: ToolCategoryRailProps): ReactElement {
    const activeCategory: HudToolCategory | null = useHudStore(
        (state) => state.activeCategory,
    );

    function isolatePointer(
        event: PointerEvent<HTMLElement> | WheelEvent<HTMLElement>,
    ): void {
        event.stopPropagation();
    }

    return (
        <nav
            aria-label="Editor tool categories"
            className={
                className === undefined
                    ? styles.categoryRail
                    : `${styles.categoryRail} ${className}`
            }
            onPointerDown={isolatePointer}
            onPointerMove={isolatePointer}
            onWheel={isolatePointer}
        >
            {HUD_TOOL_CATEGORIES.map((category, index) => {
                const label: string = getHudCategoryLabel(category.id);

                return (
                    <button
                        key={category.id}
                        aria-label={label}
                        aria-pressed={activeCategory === category.id}
                        className={styles.railButton}
                        title={`${label} (${index + 1})`}
                        type="button"
                        onClick={() => onSelectCategory(category.id)}
                    >
                        <RoadIcon kind={category.icon} />
                        <span aria-hidden="true">{label}</span>
                    </button>
                );
            })}
            {onSelectOptions === undefined ? null : (
                <button
                    aria-label="Options"
                    aria-pressed={isOptionsActive}
                    className={styles.railButton}
                    title="Options"
                    type="button"
                    onClick={onSelectOptions}
                >
                    <RoadIcon kind="settings" />
                    <span aria-hidden="true">Options</span>
                </button>
            )}
        </nav>
    );
}
