import type { RoadPoint } from '#/roads/model';

let currentPoint: RoadPoint | null = null;

/**
 * Stores the latest effective point of a touch construction interaction.
 */
export function setTouchConstructionPoint(point: RoadPoint | null): void {
    currentPoint = point === null ? null : Object.freeze({ ...point });
}

/**
 * Returns the latest effective point of a touch construction interaction.
 */
export function getTouchConstructionPoint(): RoadPoint | null {
    return currentPoint;
}
