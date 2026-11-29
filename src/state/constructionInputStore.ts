import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type {
    ConstructionInputMode,
    ConstructionInputState,
} from '#/scene/input/constructionInputMode';
import { APP_PREFERENCE_STORAGE_KEYS } from '#/state/appPreferences';

/**
 * Stores the fixed-crosshair touch construction presentation.
 */
export const useConstructionInputStore: UseBoundStore<
    StoreApi<ConstructionInputState>
> = create<ConstructionInputState>()((set) => ({
    ...readConstructionPreferences(),
    setPointerVisible: (isPointerVisible: boolean) =>
        updateConstructionPreferences(set, { isPointerVisible }),
}));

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
            APP_PREFERENCE_STORAGE_KEYS.constructionInput,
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
            mode: defaults.mode,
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
            APP_PREFERENCE_STORAGE_KEYS.constructionInput,
            JSON.stringify(preferences),
        );
    } catch {
        // Construction remains usable when browser storage is unavailable.
    }
}
