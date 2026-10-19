import type { RoadEditorTool } from '#/state/roadEditorStore';

export const RIGHT_MOUSE_BUTTON = 2;
export const RIGHT_CLICK_DRAG_THRESHOLD = 4;
export const LEFT_CLICK_DRAG_THRESHOLD = RIGHT_CLICK_DRAG_THRESHOLD;

export interface PointerScreenPosition {
    readonly x: number;
    readonly y: number;
}

/** Returns whether the native pointer event currently holds the right button. */
export function isRightPointerPressed(buttons: number): boolean {
    return (buttons & (1 << (RIGHT_MOUSE_BUTTON - 1))) !== 0;
}

/** Returns whether a right-button pointer moved beyond the camera-drag threshold. */
export function hasExceededRightClickDragThreshold(
    start: PointerScreenPosition,
    current: PointerScreenPosition,
): boolean {
    return (
        Math.hypot(current.x - start.x, current.y - start.y) >
        RIGHT_CLICK_DRAG_THRESHOLD
    );
}

/** Keeps a stationary LMB ground click available for the editor while ignoring camera drags. */
export function shouldHandleGroundClick(input: {
    readonly button: number;
    readonly delta: number;
}): boolean {
    return input.button === 0 && input.delta <= LEFT_CLICK_DRAG_THRESHOLD;
}

/** Starts road construction immediately on the first stationary LMB gesture. */
export function shouldBeginConstructionOnLeftPointerDown(input: {
    readonly activeTool: RoadEditorTool;
    readonly constructionStarted: boolean;
    readonly button: number;
}): boolean {
    return (
        input.activeTool === 'road' &&
        !input.constructionStarted &&
        input.button === 0
    );
}

/** Prevents the browser menu from replacing game-scene pointer behavior. */
export function preventContextMenu(event: {
    readonly preventDefault: () => void;
}): void {
    event.preventDefault();
}

/** Keeps right-button camera drags separate from construction cancellation. */
export function shouldCancelConstructionOnRightClick(input: {
    readonly activeTool: RoadEditorTool;
    readonly constructionStarted: boolean;
    readonly button: number;
    readonly delta: number;
    readonly dragged: boolean;
}): boolean {
    return (
        input.activeTool === 'road' &&
        input.constructionStarted &&
        input.button === RIGHT_MOUSE_BUTTON &&
        !input.dragged &&
        input.delta <= RIGHT_CLICK_DRAG_THRESHOLD
    );
}
