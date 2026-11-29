import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { InterfaceMode } from '#/components/Hud/interfaceLayout';
import { APP_PREFERENCE_STORAGE_KEYS } from '#/state/appPreferences';

interface StoredInterfaceLayout {
    readonly preference: InterfaceMode;
    readonly version: 1;
}

/**
 * Holds the player-selected HUD preference independently from the effective layout.
 */
export interface InterfaceLayoutState {
    readonly preference: InterfaceMode;
    setPreference: (preference: InterfaceMode) => void;
}

/**
 * Persists only the stable player HUD preference.
 */
export const useInterfaceLayoutStore: UseBoundStore<
    StoreApi<InterfaceLayoutState>
> = create<InterfaceLayoutState>()((set) => ({
    preference: readInterfaceLayoutPreference(),
    setPreference: (preference: InterfaceMode) => {
        writeInterfaceLayoutPreference(preference);
        set({ preference });
    },
}));

function readInterfaceLayoutPreference(): InterfaceMode {
    try {
        const stored: string | null = window.localStorage.getItem(
            APP_PREFERENCE_STORAGE_KEYS.interfaceLayout,
        );

        if (stored === null) {
            return 'auto';
        }
        const parsed: StoredInterfaceLayout = JSON.parse(
            stored,
        ) as StoredInterfaceLayout;

        return parsed.version === 1 && isInterfaceMode(parsed.preference)
            ? parsed.preference
            : 'auto';
    } catch {
        return 'auto';
    }
}

function writeInterfaceLayoutPreference(preference: InterfaceMode): void {
    const stored: StoredInterfaceLayout = { preference, version: 1 };

    try {
        window.localStorage.setItem(
            APP_PREFERENCE_STORAGE_KEYS.interfaceLayout,
            JSON.stringify(stored),
        );
    } catch {
        // Preference persistence is optional when browser storage is unavailable.
    }
}

function isInterfaceMode(value: string): value is InterfaceMode {
    return value === 'auto' || value === 'desktop' || value === 'mobile';
}
