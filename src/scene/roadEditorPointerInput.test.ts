import { describe, expect, it } from 'vitest';
import {
    isRightPointerPressed,
    preventContextMenu,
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

    it('prevents the browser context menu for scene events', () => {
        let prevented = false;

        preventContextMenu({
            preventDefault: () => {
                prevented = true;
            },
        });

        expect(prevented).toBe(true);
    });
});
