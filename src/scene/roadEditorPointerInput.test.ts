import { describe, expect, it } from 'vitest';
import {
    hasExceededRightClickDragThreshold,
    isRightPointerPressed,
    preventContextMenu,
    shouldBeginConstructionOnLeftPointerDown,
    shouldHandleGroundClick,
    shouldCancelConstructionOnRightClick,
} from './roadEditorPointerInput';

describe('road editor pointer input', () => {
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
            preventDefault: () => {
                prevented = true;
            },
        });

        expect(prevented).toBe(true);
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
    });
});
