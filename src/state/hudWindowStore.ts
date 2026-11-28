import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type {
    HudWindowId,
    HudWindowPosition,
} from '#/components/Hud/hudWindowLayout';

const HUD_WINDOW_STORAGE_KEY: string = 'traffitect.hud-windows.v1';

interface StoredHudWindowLayout {
    readonly collapsed: Readonly<Partial<Record<HudWindowId, boolean>>>;
    readonly positions: Readonly<
        Partial<Record<HudWindowId, HudWindowPosition>>
    >;
}

interface StoredHudWindows {
    readonly layouts: Readonly<Record<string, StoredHudWindowLayout>>;
    readonly version: 1;
}

/**
 * Holds presentation-only positions and visibility of movable HUD windows.
 */
export interface HudWindowState {
    readonly layouts: Readonly<Record<string, StoredHudWindowLayout>>;
    getWindowLayout: (bucket: string) => StoredHudWindowLayout;
    resetLayout: (bucket: string) => void;
    setCollapsed: (
        bucket: string,
        windowId: HudWindowId,
        isCollapsed: boolean,
    ) => void;
    setPosition: (
        bucket: string,
        windowId: HudWindowId,
        position: HudWindowPosition,
    ) => void;
}

/**
 * Persists independent window layouts without coupling them to editor state.
 */
export const useHudWindowStore: UseBoundStore<StoreApi<HudWindowState>> =
    create<HudWindowState>()((set, get) => ({
        layouts: readWindowLayouts(),
        getWindowLayout: (bucket: string) =>
            get().layouts[bucket] ?? { collapsed: {}, positions: {} },
        resetLayout: (bucket: string) => {
            const layouts = { ...get().layouts };
            delete layouts[bucket];
            persistWindowLayouts(layouts);
            set({ layouts });
        },
        setCollapsed: (
            bucket: string,
            windowId: HudWindowId,
            isCollapsed: boolean,
        ) =>
            updateWindowLayout(set, get, bucket, (layout) => ({
                ...layout,
                collapsed: { ...layout.collapsed, [windowId]: isCollapsed },
            })),
        setPosition: (
            bucket: string,
            windowId: HudWindowId,
            position: HudWindowPosition,
        ) =>
            updateWindowLayout(set, get, bucket, (layout) => ({
                ...layout,
                positions: { ...layout.positions, [windowId]: position },
            })),
    }));

function updateWindowLayout(
    set: (partial: Partial<HudWindowState>) => void,
    get: () => HudWindowState,
    bucket: string,
    update: (layout: StoredHudWindowLayout) => StoredHudWindowLayout,
): void {
    const layouts = {
        ...get().layouts,
        [bucket]: update(get().getWindowLayout(bucket)),
    };
    persistWindowLayouts(layouts);
    set({ layouts });
}

function readWindowLayouts(): Readonly<Record<string, StoredHudWindowLayout>> {
    try {
        const serialized: string | null = window.localStorage.getItem(
            HUD_WINDOW_STORAGE_KEY,
        );
        if (serialized === null) {
            return {};
        }
        const stored: StoredHudWindows = JSON.parse(
            serialized,
        ) as StoredHudWindows;
        return stored.version === 1 ? stored.layouts : {};
    } catch {
        return {};
    }
}

function persistWindowLayouts(
    layouts: Readonly<Record<string, StoredHudWindowLayout>>,
): void {
    try {
        const stored: StoredHudWindows = { layouts, version: 1 };
        window.localStorage.setItem(
            HUD_WINDOW_STORAGE_KEY,
            JSON.stringify(stored),
        );
    } catch {
        // Layout recovery remains available for the current session without storage.
    }
}
