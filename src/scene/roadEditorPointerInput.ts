import type { RoadEditorTool } from '#/state/roadEditorStore';

export const RIGHT_MOUSE_BUTTON = 2;
export const RIGHT_CLICK_DRAG_THRESHOLD = 4;

/** Returns whether the native pointer event currently holds the right button. */
export function isRightPointerPressed(buttons: number): boolean {
    return (buttons & (1 << (RIGHT_MOUSE_BUTTON - 1))) !== 0;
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
