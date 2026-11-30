import type { ReactElement } from 'react';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './EditorHud.module.css';

/**
 * Keeps editor history controls available independently of active tools.
 */
export function HistoryPanel({
    className,
    layout = 'desktop',
}: {
    readonly className?: string;
    readonly layout?: 'desktop' | 'mobile';
}): ReactElement {
    const canRedo: boolean = useRoadEditorStore(
        (state) => state.redoStack.length > 0,
    );
    const canUndo: boolean = useRoadEditorStore(
        (state) => state.undoStack.length > 0,
    );
    const redo: () => void = useRoadEditorStore((state) => state.redo);
    const undo: () => void = useRoadEditorStore((state) => state.undo);

    const content = (
        <div className={styles.iconRow}>
            <HudIconButton
                ariaLabel="Undo last road action"
                icon="undo"
                isDisabled={!canUndo}
                onClick={undo}
            />
            <HudIconButton
                ariaLabel="Redo last road action"
                icon="redo"
                isDisabled={!canRedo}
                onClick={redo}
            />
        </div>
    );

    return layout === 'mobile' ? (
        <div aria-label="History controls" className={className} role="group">
            {content}
        </div>
    ) : (
        <HudPanel
            className={
                className === undefined
                    ? styles.history
                    : `${styles.history} ${className}`
            }
            isHeaderHidden
            title="History"
        >
            {content}
        </HudPanel>
    );
}
