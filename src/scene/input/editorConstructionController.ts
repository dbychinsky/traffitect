import type { RoadPoint } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';

/**
 * Exposes semantic construction operations independently of physical input.
 *
 * Mouse, touch, and viewport-driven input use this boundary rather than
 * invoking road geometry or validation directly.
 */
export const editorConstructionController = Object.freeze({
    cancel(): void {
        useRoadEditorStore.getState().cancelRoad();
    },
    /** Places a point only while a road tool is selected. */
    confirm(point: RoadPoint): void {
        const editor = useRoadEditorStore.getState();
        if (editor.isRoadToolActive) {
            editor.placeRoadPoint(point);
        }
    },
    finish(): void {
        useRoadEditorStore.getState().finishRoadWithoutPreviewSection();
    },
    previous(): void {
        useRoadEditorStore.getState().returnToPreviousRoadPoint();
    },
    preview(point: RoadPoint, shouldValidate: boolean): void {
        useRoadEditorStore.getState().updateRoadPreview(point, shouldValidate);
    },
});
