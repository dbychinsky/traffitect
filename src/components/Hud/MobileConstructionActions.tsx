import type { ReactElement } from 'react';
import type { RoadPoint } from '#/roads/model';
import { getTouchConstructionPoint } from '#/scene/input/fixedCrosshairPosition';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './MobileConstructionActions.module.css';

/**
 * Renders compact contextual controls for the current road construction draft.
 */
export function MobileConstructionActions(): ReactElement | null {
    const draft = useRoadEditorStore((state) => state.draft);
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const canConfirm: boolean = hasValidConstructionTarget(draft);

    if (!isRoadToolActive) {
        return null;
    }

    function confirmConstruction(): void {
        const point: RoadPoint | null = getTouchConstructionPoint();

        if (point !== null) {
            editorConstructionController.confirm(point);
        }
    }

    return (
        <section aria-label="Road construction actions" className={styles.root}>
            <p className={styles.instruction}>
                {draft === null ? 'Select start point' : 'Select next point'}
            </p>
            <div className={styles.actions}>
                <button
                    aria-label="Cancel construction"
                    disabled={draft === null}
                    type="button"
                    onClick={editorConstructionController.cancel}
                >
                    Cancel
                </button>
                <button
                    className={styles.confirm}
                    disabled={!canConfirm}
                    type="button"
                    onClick={confirmConstruction}
                >
                    Confirm
                </button>
                <button
                    aria-label="Finish construction"
                    type="button"
                    onClick={editorConstructionController.finish}
                >
                    Finish
                </button>
            </div>
        </section>
    );
}

function hasValidConstructionTarget(
    draft: ReturnType<typeof useRoadEditorStore.getState>['draft'],
): boolean {
    if (draft === null) {
        return getTouchConstructionPoint() !== null;
    }
    return (
        draft.previewPoint !== null && draft.previewValidation?.isValid === true
    );
}
