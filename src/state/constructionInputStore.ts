import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type {
    ConstructionInputMode,
    ConstructionInputState,
} from '#/scene/input/constructionInputMode';

/**
 * Persists player-selected touch construction presentation preferences.
 */
export const useConstructionInputStore: UseBoundStore<
    StoreApi<ConstructionInputState>
> = create<ConstructionInputState>()((set) => ({
    ...readConstructionPreferences(),
    selectMode: (mode: ConstructionInputMode) =>
        updateConstructionPreferences(set, { mode }),
    setOffsetDistance: (offsetDistance: number) =>
        updateConstructionPreferences(set, { offsetDistance }),
    setPointerVisible: (isPointerVisible: boolean) =>
        updateConstructionPreferences(set, { isPointerVisible }),
}));

const CONSTRUCTION_PREFERENCES_STORAGE_KEY: string =
    'traffitect.construction-input.v1';

interface ConstructionPreferences {
    readonly isPointerVisible: boolean;
    readonly mode: ConstructionInputMode;
    readonly offsetDistance: number;
}

function readConstructionPreferences(): ConstructionPreferences {
    const defaults: ConstructionPreferences = {
        isPointerVisible: true,
        mode: 'fixed-crosshair',
        offsetDistance: 72,
    };

    try {
        const serialized: string | null = window.localStorage.getItem(
            CONSTRUCTION_PREFERENCES_STORAGE_KEY,
        );

        if (serialized === null) {
            return defaults;
        }
        const parsed: Partial<ConstructionPreferences> = JSON.parse(
            serialized,
        ) as Partial<ConstructionPreferences>;

        return {
            isPointerVisible:
                typeof parsed.isPointerVisible === 'boolean'
                    ? parsed.isPointerVisible
                    : defaults.isPointerVisible,
            mode:
                parsed.mode === 'fixed-crosshair' ||
                parsed.mode === 'offset-pointer'
                    ? parsed.mode
                    : defaults.mode,
            offsetDistance:
                typeof parsed.offsetDistance === 'number' &&
                parsed.offsetDistance >= 48 &&
                parsed.offsetDistance <= 120
                    ? parsed.offsetDistance
                    : defaults.offsetDistance,
        };
    } catch {
        return defaults;
    }
}

function updateConstructionPreferences(
    set: (partial: Partial<ConstructionInputState>) => void,
    partial: Partial<ConstructionPreferences>,
): void {
    set(partial);

    try {
        const current: ConstructionInputState =
            useConstructionInputStore.getState();
        const preferences: ConstructionPreferences = {
            isPointerVisible: current.isPointerVisible,
            mode: current.mode,
            offsetDistance: current.offsetDistance,
            ...partial,
        };
        window.localStorage.setItem(
            CONSTRUCTION_PREFERENCES_STORAGE_KEY,
            JSON.stringify(preferences),
        );
    } catch {
        // Construction remains usable when browser storage is unavailable.
    }
}
