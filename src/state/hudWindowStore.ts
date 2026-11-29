import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type {
    HudWindowId,
    HudWindowPosition,
} from '#/components/Hud/hudWindowLayout';
import { APP_PREFERENCE_STORAGE_KEYS } from '#/state/appPreferences';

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
            APP_PREFERENCE_STORAGE_KEYS.hudWindows,
        );
        if (serialized === null) {
            return {};
        }
        const stored: unknown = JSON.parse(serialized);

        return isStoredHudWindows(stored) ? stored.layouts : {};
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
            APP_PREFERENCE_STORAGE_KEYS.hudWindows,
            JSON.stringify(stored),
        );
    } catch {
        // Layout recovery remains available for the current session without storage.
    }
}

function isStoredHudWindows(value: unknown): value is StoredHudWindows {
    return (
        isRecord(value) &&
        value.version === 1 &&
        isRecord(value.layouts) &&
        Object.values(value.layouts).every(isStoredHudWindowLayout)
    );
}

function isStoredHudWindowLayout(
    value: unknown,
): value is StoredHudWindowLayout {
    return (
        isRecord(value) &&
        isBooleanRecord(value.collapsed) &&
        isPositionRecord(value.positions)
    );
}

function isBooleanRecord(value: unknown): value is Record<string, boolean> {
    return (
        isRecord(value) &&
        Object.values(value).every(
            (candidate: unknown): boolean => typeof candidate === 'boolean',
        )
    );
}

function isPositionRecord(
    value: unknown,
): value is Record<string, HudWindowPosition> {
    return isRecord(value) && Object.values(value).every(isHudWindowPosition);
}

function isHudWindowPosition(value: unknown): value is HudWindowPosition {
    return (
        isRecord(value) &&
        typeof value.x === 'number' &&
        Number.isFinite(value.x) &&
        typeof value.y === 'number' &&
        Number.isFinite(value.y)
    );
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
