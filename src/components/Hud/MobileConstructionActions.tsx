import type { ReactElement } from 'react';
import type { RoadPoint } from '#/roads/model';
import { getTouchConstructionPoint } from '#/scene/input/fixedCrosshairPosition';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './MobileConstructionActions.module.css';

interface ConstructionAction {
    readonly instruction: string;
    readonly label: string;
}

/**
 * Renders compact contextual controls for the current road construction draft.
 */
export function MobileConstructionActions(): ReactElement | null {
    const draft = useRoadEditorStore((state) => state.draft);
    const selectedRoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const canConfirm: boolean = hasValidConstructionTarget(draft);
    const constructionAction: ConstructionAction = getConstructionAction(
        selectedRoadShape,
        draft?.points.length ?? 0,
    );
    const validationMessage: string | null = getValidationMessage(draft);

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
                {validationMessage ?? constructionAction.instruction}
            </p>
            <div className={styles.actions}>
                <button
                    aria-label="Cancel construction"
                    disabled={draft === null}
                    type="button"
                    onClick={editorConstructionController.cancel}
                >
                    <RoadIcon kind="close" />
                </button>
                <button
                    aria-label="Previous construction step"
                    disabled={draft === null}
                    type="button"
                    onClick={editorConstructionController.previous}
                >
                    <RoadIcon kind="undo" />
                </button>
                <button
                    className={styles.confirm}
                    disabled={!canConfirm}
                    type="button"
                    onClick={confirmConstruction}
                >
                    {constructionAction.label}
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

function getConstructionAction(
    shape: ReturnType<typeof useRoadEditorStore.getState>['selectedRoadShape'],
    confirmedPointCount: number,
): ConstructionAction {
    if (confirmedPointCount === 0) {
        return { instruction: 'Select start point', label: 'Set start' };
    }

    if (shape === 'straight') {
        return { instruction: 'Select endpoint', label: 'Build road' };
    }

    if (confirmedPointCount === 1) {
        return {
            instruction: 'Select curve direction',
            label: 'Set direction',
        };
    }

    return { instruction: 'Select endpoint', label: 'Build road' };
}

function getValidationMessage(
    draft: ReturnType<typeof useRoadEditorStore.getState>['draft'],
): string | null {
    if (draft?.previewValidation?.isValid === false) {
        return draft.previewValidation.reason ?? 'Invalid placement';
    }

    return null;
}
