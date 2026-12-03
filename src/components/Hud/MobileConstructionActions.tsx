import type { ReactElement } from 'react';
import { canAppendRoadPoint, type RoadPoint } from '#/roads/model';
import { CAMERA_INITIAL_TARGET } from '#/scene/camera/cameraConstants';
import {
    getTouchConstructionPoint,
    setTouchConstructionPoint,
} from '#/scene/input/fixedCrosshairPosition';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import { describeRoadPreviewRejection } from '#/state/roadEditMessages';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';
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
    const canConfirm: boolean = hasValidConstructionTarget(
        draft,
        selectedRoadShape,
    );
    const constructionAction: ConstructionAction = getConstructionAction(
        selectedRoadShape,
        draft?.points.length ?? 0,
    );
    const validationMessage: string | null = getValidationMessage(draft);

    if (!isRoadToolActive) {
        return null;
    }

    function confirmConstruction(): void {
        const point: RoadPoint = getConstructionPoint();

        editorConstructionController.confirm(point);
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
    shape: ReturnType<typeof useRoadEditorStore.getState>['selectedRoadShape'],
): boolean {
    if (draft === null) {
        return true;
    }

    if (shape === 'curved' && draft.points.length === 1) {
        return (
            draft.previewPoint !== null &&
            canAppendRoadPoint(draft.points[0], draft.previewPoint)
        );
    }

    return (
        draft.previewPoint !== null && draft.previewValidation?.isValid === true
    );
}

function getConstructionPoint(): RoadPoint {
    const existingPoint: RoadPoint | null = getTouchConstructionPoint();

    if (existingPoint !== null) {
        return existingPoint;
    }

    const initialPoint: RoadPoint = {
        x: CAMERA_INITIAL_TARGET[0],
        z: CAMERA_INITIAL_TARGET[2],
    };
    setTouchConstructionPoint(initialPoint);
    useTouchPointerPresentationStore.getState().setTargetPoint(initialPoint);
    return initialPoint;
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
        return describeRoadPreviewRejection(draft.previewValidation.reason);
    }

    return null;
}
