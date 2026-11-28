import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { InterfaceMode } from '#/components/Hud/interfaceLayout';

const INTERFACE_LAYOUT_STORAGE_KEY: string = 'traffitect.interface-layout.v1';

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
            INTERFACE_LAYOUT_STORAGE_KEY,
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
            INTERFACE_LAYOUT_STORAGE_KEY,
            JSON.stringify(stored),
        );
    } catch {
        // Preference persistence is optional when browser storage is unavailable.
    }
}

function isInterfaceMode(value: string): value is InterfaceMode {
    return value === 'auto' || value === 'desktop' || value === 'mobile';
}
