import type { ReactElement } from 'react';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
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
    readonly layout?: 'desktop' | 'mobile' | 'mobile-dock';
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
        <ManagedHudPanel
            className={styles.mobileManagedHistory}
            defaultPosition={{ x: 270, y: 720 }}
            title="History"
            windowId="history"
        >
            {content}
        </ManagedHudPanel>
    ) : layout === 'mobile-dock' ? (
        <section aria-label="History" className={styles.mobileDockHistory}>
            {content}
        </section>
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
