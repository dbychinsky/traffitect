import type { ReactElement } from 'react';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './RoadToolPanel.module.css';

/** Provides the minimal tool selection and live editor diagnostics. */
export function RoadToolPanel(): ReactElement {
    const activeTool = useRoadEditorStore((state) => state.activeTool);
    const constructionStart = useRoadEditorStore(
        (state) => state.constructionStart,
    );
    const network = useRoadEditorStore((state) => state.network);
    const compiledGeometry = useRoadEditorStore(
        (state) => state.compiledGeometry,
    );
    const lastAttempt = useRoadEditorStore((state) => state.lastAttempt);
    const selectTool = useRoadEditorStore((state) => state.selectTool);
    const cancelConstruction = useRoadEditorStore(
        (state) => state.cancelConstruction,
    );
    const status = constructionStart
        ? 'Click a second point to finish'
        : activeTool === 'road'
          ? 'Click the ground to start'
          : 'Select a tool to begin';
    const rejection =
        lastAttempt?.status === 'rejected'
            ? lastAttempt.diagnostics[0]
            : undefined;

    return (
        <aside className={styles.root} aria-label="Road editor">
            <div className={styles.eyebrow}>Build</div>
            <h2 className={styles.title}>Road tool</h2>
            <button
                className={`${styles.toolButton} ${activeTool === 'road' ? styles.selected : ''}`}
                type="button"
                aria-pressed={activeTool === 'road'}
                onClick={() => selectTool('road')}
            >
                <span className={styles.toolIcon} aria-hidden="true">
                    +
                </span>
                <span>
                    <strong>Road</strong>
                    <small>Local profile / 2.0 m</small>
                </span>
            </button>
            <p className={styles.status} role="status">
                {status}
            </p>
            {constructionStart !== undefined && (
                <button
                    className={styles.cancelButton}
                    type="button"
                    onClick={cancelConstruction}
                >
                    Cancel construction
                </button>
            )}
            <div className={styles.metrics}>
                <span>{Object.keys(network.segments).length} roads</span>
                <span>{compiledGeometry?.junctions.length ?? 0} junctions</span>
            </div>
            {rejection !== undefined && (
                <div className={styles.diagnostic} role="alert">
                    <strong>{rejection.code}</strong>
                    <span>{rejection.message}</span>
                </div>
            )}
        </aside>
    );
}
