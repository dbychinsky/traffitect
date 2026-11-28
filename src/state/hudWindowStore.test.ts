import { beforeEach, describe, expect, it, vi } from 'vitest';

const HUD_WINDOW_STORAGE_KEY: string = 'traffitect.hud-windows.v1';

describe('hudWindowStore', () => {
    beforeEach(() => {
        window.localStorage.clear();
        vi.resetModules();
    });

    it('discards a malformed persisted layout', async () => {
        window.localStorage.setItem(
            HUD_WINDOW_STORAGE_KEY,
            JSON.stringify({
                layouts: {
                    desktop: {
                        collapsed: { camera: 'false' },
                        positions: { camera: { x: 8, y: 8 } },
                    },
                },
                version: 1,
            }),
        );

        const { useHudWindowStore } = await import('./hudWindowStore');

        expect(useHudWindowStore.getState().layouts).toEqual({});
    });

    it('restores a valid persisted layout', async () => {
        window.localStorage.setItem(
            HUD_WINDOW_STORAGE_KEY,
            JSON.stringify({
                layouts: {
                    desktop: {
                        collapsed: { camera: true },
                        positions: { camera: { x: 8, y: 16 } },
                    },
                },
                version: 1,
            }),
        );

        const { useHudWindowStore } = await import('./hudWindowStore');

        expect(useHudWindowStore.getState().getWindowLayout('desktop')).toEqual(
            {
                collapsed: { camera: true },
                positions: { camera: { x: 8, y: 16 } },
            },
        );
    });
});
