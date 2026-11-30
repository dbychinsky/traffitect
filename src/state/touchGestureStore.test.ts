import { beforeEach, describe, expect, it } from 'vitest';
import { useTouchGestureStore } from '#/state/touchGestureStore';

describe('touch gesture store', () => {
    beforeEach(() => {
        useTouchGestureStore.setState({
            isActive: false,
            isEditorClickSuppressed: false,
            owner: 'idle',
        });
    });

    it('suppresses only the editor click following a camera drag', () => {
        const store = useTouchGestureStore.getState();

        store.markEditorClickSuppressed();

        expect(store.consumeEditorClickSuppression()).toBe(true);
        expect(
            useTouchGestureStore.getState().consumeEditorClickSuppression(),
        ).toBe(false);
    });

    it('clears stale click suppression when a new pointer sequence begins', () => {
        const store = useTouchGestureStore.getState();

        store.markEditorClickSuppressed();
        store.clearEditorClickSuppression();

        expect(useTouchGestureStore.getState().isEditorClickSuppressed).toBe(
            false,
        );
    });
});
