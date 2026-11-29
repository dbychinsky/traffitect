import type { RoadPoint } from '#/roads/model';
import {
    getTouchConstructionPoint,
    setTouchConstructionPoint,
} from '#/scene/input/fixedCrosshairPosition';

let targetBeforeGesture: RoadPoint | null | undefined;

/**
 * Captures the offset target before a physical touch sequence can change it.
 */
export function captureOffsetPointerTarget(): void {
    targetBeforeGesture = getTouchConstructionPoint();
}

/**
 * Restores the target that existed before the current touch sequence.
 */
export function restoreOffsetPointerTarget(): RoadPoint | null {
    if (targetBeforeGesture === undefined) {
        return getTouchConstructionPoint();
    }

    const target: RoadPoint | null = targetBeforeGesture;
    setTouchConstructionPoint(target);
    return target;
}

/**
 * Discards the current physical gesture snapshot.
 */
export function clearOffsetPointerTargetSnapshot(): void {
    targetBeforeGesture = undefined;
}
