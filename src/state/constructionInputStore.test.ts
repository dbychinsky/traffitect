import { afterEach, describe, expect, it, vi } from 'vitest';

describe('construction input preferences', () => {
    afterEach(() => {
        window.localStorage.clear();
        vi.resetModules();
    });

    it('migrates a saved offset-pointer preference to fixed crosshair', async () => {
        window.localStorage.setItem(
            'traffitect.construction-input.v1',
            JSON.stringify({
                isPointerVisible: true,
                mode: 'offset-pointer',
                offsetDistance: 96,
            }),
        );
        vi.resetModules();

        const { useConstructionInputStore } =
            await import('#/state/constructionInputStore');

        expect(useConstructionInputStore.getState().mode).toBe(
            'fixed-crosshair',
        );
    });
});
