import type {
    RoadEditorTool,
    RouteConstructionStatus,
    RouteInteractionMode,
} from '#/state/roadEditorStore';

export const RIGHT_MOUSE_BUTTON = 2;
export const RIGHT_CLICK_DRAG_THRESHOLD = 4;
export const LEFT_CLICK_DRAG_THRESHOLD = RIGHT_CLICK_DRAG_THRESHOLD;

export interface PointerScreenPosition {
    readonly x: number;
    readonly y: number;
}

/** A DOM event target used by the canvas and window cancellation boundary. */
export interface RightPointerCancellationTarget {
    addEventListener: Window['addEventListener'];
    removeEventListener: Window['removeEventListener'];
}

/** Describes the React Three Fiber context-menu wrapper used by the scene. */
export interface RoadEditorContextMenuEvent {
    readonly nativeEvent: {
        readonly preventDefault: () => void;
    };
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

/** Returns whether a selection-mode click away from any road finishes route construction. */
export function shouldFinishRouteOnGroundClick(input: {
    readonly activeTool: RoadEditorTool;
    readonly routeInteractionMode: RouteInteractionMode;
    readonly routeConstructionStatus: RouteConstructionStatus;
    readonly hasDestination: boolean;
    readonly hasSuccessfulRoute: boolean;
    readonly overRoad: boolean;
    readonly button: number;
    readonly delta: number;
}): boolean {
    return (
        input.activeTool === 'route' &&
        input.routeInteractionMode === 'select' &&
        input.routeConstructionStatus === 'selecting' &&
        input.hasDestination &&
        input.hasSuccessfulRoute &&
        !input.overRoad &&
        shouldHandleGroundClick({
            button: input.button,
            delta: input.delta,
        })
    );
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
export function preventContextMenu(event: RoadEditorContextMenuEvent): void {
    event.nativeEvent.preventDefault();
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

/** Registers one canvas-wide right-click cancellation boundary for road construction. */
export function registerRightClickConstructionCancellation(
    canvas: RightPointerCancellationTarget,
    windowTarget: RightPointerCancellationTarget,
    isConstructionActive: () => boolean,
    cancelConstruction: () => void,
): () => void {
    let pointerStart: PointerScreenPosition | undefined;
    let dragged = false;
    let handled = false;

    const reset = (): void => {
        pointerStart = undefined;
        dragged = false;
        handled = false;
    };
    const handlePointerDown = (event: Event): void => {
        const pointerEvent = event as PointerEvent;
        if (pointerEvent.button !== RIGHT_MOUSE_BUTTON) {
            return;
        }
        pointerStart = { x: pointerEvent.clientX, y: pointerEvent.clientY };
        dragged = false;
        handled = false;
    };
    const handlePointerMove = (event: Event): void => {
        const pointerEvent = event as PointerEvent;
        if (
            pointerStart === undefined ||
            !isRightPointerPressed(pointerEvent.buttons)
        ) {
            return;
        }
        dragged = hasExceededRightClickDragThreshold(pointerStart, {
            x: pointerEvent.clientX,
            y: pointerEvent.clientY,
        });
    };
    const handlePointerUp = (event: Event): void => {
        const pointerEvent = event as PointerEvent;
        if (pointerEvent.button !== RIGHT_MOUSE_BUTTON) {
            return;
        }
        if (
            !handled &&
            shouldCancelConstructionOnRightClick({
                activeTool: 'road',
                constructionStarted: isConstructionActive(),
                button: pointerEvent.button,
                delta:
                    pointerStart === undefined
                        ? 0
                        : Math.hypot(
                              pointerEvent.clientX - pointerStart.x,
                              pointerEvent.clientY - pointerStart.y,
                          ),
                dragged,
            })
        ) {
            cancelConstruction();
            handled = true;
        }
        reset();
    };
    const handleContextMenu = (event: Event): void => {
        event.preventDefault();
        if (!handled && !dragged && isConstructionActive()) {
            cancelConstruction();
            handled = true;
        }
        reset();
    };
    const handlePointerCancel = (): void => {
        if (!handled && isConstructionActive()) {
            cancelConstruction();
            handled = true;
        }
        reset();
    };

    canvas.addEventListener('pointerdown', handlePointerDown, true);
    canvas.addEventListener('pointermove', handlePointerMove, true);
    canvas.addEventListener('contextmenu', handleContextMenu, true);
    canvas.addEventListener('pointerup', handlePointerUp, true);
    canvas.addEventListener('pointercancel', handlePointerCancel, true);
    windowTarget.addEventListener('pointermove', handlePointerMove, true);
    windowTarget.addEventListener('pointerup', handlePointerUp, true);
    windowTarget.addEventListener('pointercancel', handlePointerCancel, true);
    windowTarget.addEventListener('blur', handlePointerCancel);
    return () => {
        canvas.removeEventListener('pointerdown', handlePointerDown, true);
        canvas.removeEventListener('pointermove', handlePointerMove, true);
        canvas.removeEventListener('contextmenu', handleContextMenu, true);
        canvas.removeEventListener('pointerup', handlePointerUp, true);
        canvas.removeEventListener('pointercancel', handlePointerCancel, true);
        windowTarget.removeEventListener(
            'pointermove',
            handlePointerMove,
            true,
        );
        windowTarget.removeEventListener('pointerup', handlePointerUp, true);
        windowTarget.removeEventListener(
            'pointercancel',
            handlePointerCancel,
            true,
        );
        windowTarget.removeEventListener('blur', handlePointerCancel);
        reset();
    };
}
