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
    confirm(point: RoadPoint): void {
        useRoadEditorStore.getState().placeRoadPoint(point);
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
