import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    hasExceededRightClickDragThreshold,
    isRightPointerPressed,
    preventContextMenu,
    registerRightClickConstructionCancellation,
    shouldBeginConstructionOnLeftPointerDown,
    shouldFinishRouteOnGroundClick,
    shouldHandleGroundClick,
    shouldCancelConstructionOnRightClick,
} from './roadEditorPointerInput';

describe('road editor pointer input', () => {
    beforeEach(() => {
        useRoadEditorStore.getState().reset();
    });

    it('cancels a stationary right click only during road construction', () => {
        expect(
            shouldCancelConstructionOnRightClick({
                activeTool: 'road',
                constructionStarted: true,
                button: 2,
                delta: 0,
                dragged: false,
            }),
        ).toBe(true);
        expect(
            shouldCancelConstructionOnRightClick({
                activeTool: 'select',
                constructionStarted: true,
                button: 2,
                delta: 0,
                dragged: false,
            }),
        ).toBe(false);
        expect(
            shouldCancelConstructionOnRightClick({
                activeTool: 'upgrade',
                constructionStarted: true,
                button: 2,
                delta: 0,
                dragged: false,
            }),
        ).toBe(false);
    });

    it('does not turn a right-button camera drag into cancellation', () => {
        expect(
            shouldCancelConstructionOnRightClick({
                activeTool: 'road',
                constructionStarted: true,
                button: 2,
                delta: 5,
                dragged: false,
            }),
        ).toBe(false);
        expect(
            shouldCancelConstructionOnRightClick({
                activeTool: 'road',
                constructionStarted: true,
                button: 2,
                delta: 0,
                dragged: true,
            }),
        ).toBe(false);
    });

    it('recognizes the right-button bit in native pointer buttons', () => {
        expect(isRightPointerPressed(2)).toBe(true);
        expect(isRightPointerPressed(3)).toBe(true);
        expect(isRightPointerPressed(1)).toBe(false);
        expect(isRightPointerPressed(0)).toBe(false);
    });

    it('ignores pointer jitter but recognizes a real camera drag', () => {
        expect(
            hasExceededRightClickDragThreshold(
                { x: 100, y: 100 },
                { x: 102, y: 102 },
            ),
        ).toBe(false);
        expect(
            hasExceededRightClickDragThreshold(
                { x: 100, y: 100 },
                { x: 104, y: 104 },
            ),
        ).toBe(true);
    });

    it('prevents the browser context menu for scene events', () => {
        let prevented = false;

        preventContextMenu({
            nativeEvent: {
                preventDefault: () => {
                    prevented = true;
                },
            },
        });

        expect(prevented).toBe(true);
    });

    it('suppresses the native event when called with an R3F contextmenu wrapper', () => {
        const nativeEvent = { preventDefault: vi.fn() };
        const r3fEvent = { nativeEvent };

        expect(() =>
            Reflect.apply(preventContextMenu, undefined, [r3fEvent]),
        ).not.toThrow();
        expect(nativeEvent.preventDefault).toHaveBeenCalledTimes(1);
    });

    it('delivers a stationary first LMB click but ignores a camera drag', () => {
        expect(shouldHandleGroundClick({ button: 0, delta: 0 })).toBe(true);
        expect(shouldHandleGroundClick({ button: 0, delta: 4 })).toBe(true);
        expect(shouldHandleGroundClick({ button: 0, delta: 5 })).toBe(false);
        expect(shouldHandleGroundClick({ button: 2, delta: 0 })).toBe(false);
    });

    it('starts road construction only for the first LMB gesture', () => {
        expect(
            shouldBeginConstructionOnLeftPointerDown({
                activeTool: 'road',
                constructionStarted: false,
                button: 0,
            }),
        ).toBe(true);
        expect(
            shouldBeginConstructionOnLeftPointerDown({
                activeTool: 'road',
                constructionStarted: true,
                button: 0,
            }),
        ).toBe(false);
        expect(
            shouldBeginConstructionOnLeftPointerDown({
                activeTool: 'select',
                constructionStarted: false,
                button: 0,
            }),
        ).toBe(false);
        expect(
            shouldBeginConstructionOnLeftPointerDown({
                activeTool: 'route',
                constructionStarted: false,
                button: 0,
            }),
        ).toBe(false);
    });

    it('finishes progressive route construction only on a stationary click away from any road', () => {
        expect(
            shouldFinishRouteOnGroundClick({
                activeTool: 'route',
                routeInteractionMode: 'select',
                routeConstructionStatus: 'selecting',
                hasDestination: true,
                hasSuccessfulRoute: true,
                overRoad: false,
                button: 0,
                delta: 0,
            }),
        ).toBe(true);
        expect(
            shouldFinishRouteOnGroundClick({
                activeTool: 'route',
                routeInteractionMode: 'select',
                routeConstructionStatus: 'selecting',
                hasDestination: true,
                hasSuccessfulRoute: true,
                overRoad: true,
                button: 0,
                delta: 0,
            }),
        ).toBe(false);
        expect(
            shouldFinishRouteOnGroundClick({
                activeTool: 'route',
                routeInteractionMode: 'close',
                routeConstructionStatus: 'selecting',
                hasDestination: true,
                hasSuccessfulRoute: true,
                overRoad: false,
                button: 0,
                delta: 0,
            }),
        ).toBe(false);
        expect(
            shouldFinishRouteOnGroundClick({
                activeTool: 'route',
                routeInteractionMode: 'select',
                routeConstructionStatus: 'completed',
                hasDestination: true,
                hasSuccessfulRoute: true,
                overRoad: false,
                button: 0,
                delta: 0,
            }),
        ).toBe(false);

        expect(
            shouldFinishRouteOnGroundClick({
                activeTool: 'route',
                routeInteractionMode: 'select',
                routeConstructionStatus: 'selecting',
                hasDestination: false,
                hasSuccessfulRoute: false,
                overRoad: false,
                button: 0,
                delta: 0,
            }),
        ).toBe(false);
    });

    it('cancels once at the canvas boundary and ignores right-button drags', () => {
        const canvas = document.createElement('canvas');
        let constructionActive = true;
        let cancellationCount = 0;
        const unregister = registerRightClickConstructionCancellation(
            canvas,
            window,
            () => constructionActive,
            () => {
                constructionActive = false;
                cancellationCount += 1;
            },
        );

        try {
            canvas.dispatchEvent(
                createPointerEvent('pointerdown', 10, 10, 2, 2),
            );
            canvas.dispatchEvent(createPointerEvent('pointerup', 10, 10, 2, 0));
            canvas.dispatchEvent(
                new Event('contextmenu', { cancelable: true }),
            );
            expect(cancellationCount).toBe(1);

            constructionActive = true;
            canvas.dispatchEvent(
                createPointerEvent('pointerdown', 10, 10, 2, 2),
            );
            canvas.dispatchEvent(
                createPointerEvent('pointermove', 20, 20, 2, 2),
            );
            canvas.dispatchEvent(createPointerEvent('pointerup', 20, 20, 2, 0));
            expect(cancellationCount).toBe(1);
        } finally {
            unregister();
        }
    });

    it('cancels construction on pointer cancellation and window blur', () => {
        const canvas = document.createElement('canvas');
        let constructionActive = true;
        let cancellationCount = 0;
        const unregister = registerRightClickConstructionCancellation(
            canvas,
            window,
            () => constructionActive,
            () => {
                constructionActive = false;
                cancellationCount += 1;
            },
        );

        try {
            canvas.dispatchEvent(
                new Event('pointercancel', { bubbles: true, cancelable: true }),
            );
            expect(cancellationCount).toBe(1);

            constructionActive = true;
            window.dispatchEvent(new Event('blur'));
            expect(cancellationCount).toBe(2);
        } finally {
            unregister();
        }
    });

    it('prevents the native canvas context menu but does not affect an unrelated panel', () => {
        const canvas = document.createElement('canvas');
        const panel = document.createElement('div');
        const unregister = registerRightClickConstructionCancellation(
            canvas,
            window,
            () => false,
            vi.fn(),
        );

        try {
            const canvasMenu = new Event('contextmenu', {
                bubbles: true,
                cancelable: true,
            });
            canvas.dispatchEvent(canvasMenu);
            expect(canvasMenu.defaultPrevented).toBe(true);

            const panelMenu = new Event('contextmenu', {
                bubbles: true,
                cancelable: true,
            });
            panel.dispatchEvent(panelMenu);
            expect(panelMenu.defaultPrevented).toBe(false);
        } finally {
            unregister();
        }
    });

    it.each([
        ['straight after the start point', false, false],
        ['curve after the start point', true, false],
        ['curve after the bend point', true, true],
    ])(
        'cancels %s exactly once without changing accepted editor state',
        (_label, isCurve, hasBend) => {
            const editor = useRoadEditorStore.getState();
            if (isCurve) {
                editor.selectSourceGeometry('cubic-bezier');
            }
            editor.beginConstruction({ x: 0, z: 0 });
            if (hasBend) {
                editor.commitConstruction({ x: 4, z: 6 });
            }
            const before = useRoadEditorStore.getState();
            const cancelConstruction = vi.fn(() =>
                useRoadEditorStore.getState().cancelConstruction(),
            );
            const canvas = document.createElement('canvas');
            const unregister = registerRightClickConstructionCancellation(
                canvas,
                window,
                () =>
                    useRoadEditorStore.getState().constructionStart !==
                    undefined,
                cancelConstruction,
            );

            try {
                canvas.dispatchEvent(
                    createPointerEvent('pointerdown', 10, 10, 2, 2),
                );
                canvas.dispatchEvent(
                    createPointerEvent('pointerup', 10, 10, 2, 0),
                );
                canvas.dispatchEvent(
                    new Event('contextmenu', { cancelable: true }),
                );
            } finally {
                unregister();
            }

            const after = useRoadEditorStore.getState();
            expect(cancelConstruction).toHaveBeenCalledTimes(1);
            expect(after.network).toBe(before.network);
            expect(after.compiledGeometry).toBe(before.compiledGeometry);
            expect(after.past).toBe(before.past);
            expect(after.constructionStart).toBeUndefined();
            expect(after.previewEnd).toBeUndefined();
        },
    );
});

function createPointerEvent(
    type: string,
    clientX: number,
    clientY: number,
    button: number,
    buttons: number,
): PointerEvent {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
        button: { value: button },
        buttons: { value: buttons },
        clientX: { value: clientX },
        clientY: { value: clientY },
    });
    return event as PointerEvent;
}
