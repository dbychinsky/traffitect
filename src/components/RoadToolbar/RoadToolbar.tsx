import { useEffect, type ReactElement } from 'react';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './RoadToolbar.module.css';

export function RoadToolbar(): ReactElement {
    const activateRoadTool = useRoadEditorStore((state) => state.activateRoadTool);
    const cancelRoad = useRoadEditorStore((state) => state.cancelRoad);
    const deactivateRoadTool = useRoadEditorStore((state) => state.deactivateRoadTool);
    const draft = useRoadEditorStore((state) => state.draft);
    const finishRoad = useRoadEditorStore((state) => state.finishRoad);
    const isAngleSnapEnabled = useRoadEditorStore(
        (state) => state.isAngleSnapEnabled,
    );
    const isRoadToolActive = useRoadEditorStore((state) => state.isRoadToolActive);
    const setAngleSnapEnabled = useRoadEditorStore(
        (state) => state.setAngleSnapEnabled,
    );

    useRoadKeyboardControls(
        isRoadToolActive,
        activateRoadTool,
        finishRoad,
        cancelRoad,
    );

    const draftPointCount: number = draft?.points.length ?? 0;
    const canFinishRoad: boolean = draftPointCount >= 2;
    const toolStatus: string = getToolStatus(
        isRoadToolActive,
        draftPointCount,
        isAngleSnapEnabled,
    );

    return (
        <section
            aria-label="Road construction tools"
            className={`${styles.root} road-toolbar`}
        >
            <div className={styles.heading}>
                <h2 className={styles.title}>Road tools</h2>
                <p className={styles.status} role="status">
                    {toolStatus}
                </p>
            </div>
            <button
                aria-pressed={isRoadToolActive}
                className={styles.primaryButton}
                type="button"
                onClick={isRoadToolActive ? deactivateRoadTool : activateRoadTool}
            >
                {isRoadToolActive ? 'Stop road tool' : 'Build road'}
            </button>
            <label className={styles.snapControl}>
                <input
                    checked={isAngleSnapEnabled}
                    disabled={!isRoadToolActive}
                    type="checkbox"
                    onChange={(event) => setAngleSnapEnabled(event.target.checked)}
                />
                <span>90° angle snap</span>
            </label>
            <div className={styles.actions}>
                <button
                    className={styles.secondaryButton}
                    disabled={!canFinishRoad}
                    type="button"
                    onClick={finishRoad}
                >
                    Finish road
                </button>
                <button
                    className={styles.secondaryButton}
                    disabled={draft === null}
                    type="button"
                    onClick={cancelRoad}
                >
                    Cancel draft
                </button>
            </div>
            <p className={styles.help}>
                Left click starts and extends. Right click confirms placed
                sections and discards the preview. Enter finishes. Escape cancels.
            </p>
        </section>
    );
}

function useRoadKeyboardControls(
    isRoadToolActive: boolean,
    activateRoadTool: () => void,
    finishRoad: () => void,
    cancelRoad: () => void,
): void {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key.toLowerCase() === 'r') {
                activateRoadTool();
                return;
            }

            if (!isRoadToolActive) {
                return;
            }

            if (event.key === 'Enter') {
                finishRoad();
            }

            if (event.key === 'Escape') {
                cancelRoad();
            }
        };

        window.addEventListener('keydown', onKeyDown);

        return () => window.removeEventListener('keydown', onKeyDown);
    }, [activateRoadTool, cancelRoad, finishRoad, isRoadToolActive]);
}

function getToolStatus(
    isRoadToolActive: boolean,
    draftPointCount: number,
    isAngleSnapEnabled: boolean,
): string {
    if (!isRoadToolActive) {
        return 'Click the terrain or select Build road';
    }

    if (draftPointCount === 0) {
        return 'Click the terrain to place a road start';
    }

    if (draftPointCount === 1) {
        return isAngleSnapEnabled
            ? 'Place the next point. 90° snap is ready.'
            : 'Place the next point.';
    }

    return 'Add a point, or finish the road.';
}
