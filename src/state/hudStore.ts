import { create, type StoreApi, type UseBoundStore } from 'zustand';

/**
 * Identifies one top-level editor tool family exposed by the HUD.
 */
export type HudToolCategory =
    'demolition' | 'markings' | 'roads' | 'signs' | 'traffic-management';

/**
 * Identifies the selected tool within one HUD category.
 */
export type HudToolId =
    | 'crosswalk'
    | 'lane-connector'
    | 'approach-priority'
    | 'lane-arrows'
    | 'lane-lines'
    | 'word-stop'
    | 'word-stop-ahead'
    | 'word-yield-ahead'
    | 'word-slow'
    | 'word-only'
    | 'demolish-road'
    | 'road-four-lane'
    | 'road-one-lane'
    | 'road-two-lane'
    | 'sign-stop'
    | 'sign-yield'
    | 'stop-line'
    | 'yield-line';

/**
 * Holds presentation-only HUD state.
 *
 * Domain editor, traffic, routing, and network state remain in their
 * respective stores.
 */
export interface HudState {
    readonly activeCategory: HudToolCategory | null;
    readonly isGlobalPanelCollapsed: boolean;
    readonly isTrafficPanelCollapsed: boolean;
    readonly lastToolByCategory: Readonly<
        Partial<Record<HudToolCategory, HudToolId>>
    >;
    closeCatalogue: () => void;
    selectCategory: (category: HudToolCategory) => void;
    selectTool: (category: HudToolCategory, tool: HudToolId) => void;
    toggleGlobalPanel: () => void;
    toggleTrafficPanel: () => void;
}

/**
 * Provides HUD navigation and panel visibility without duplicating domain state.
 */
export const useHudStore: UseBoundStore<StoreApi<HudState>> =
    create<HudState>()((set) => ({
        activeCategory: null,
        isGlobalPanelCollapsed: true,
        isTrafficPanelCollapsed: true,
        lastToolByCategory: {},
        closeCatalogue: () => set({ activeCategory: null }),
        selectCategory: (category) =>
            set((state) => ({
                activeCategory:
                    state.activeCategory === category ? null : category,
            })),
        selectTool: (category, tool) =>
            set((state) => ({
                activeCategory: category,
                lastToolByCategory: {
                    ...state.lastToolByCategory,
                    [category]: tool,
                },
            })),
        toggleGlobalPanel: () =>
            set((state) => ({
                isGlobalPanelCollapsed: !state.isGlobalPanelCollapsed,
            })),
        toggleTrafficPanel: () =>
            set((state) => ({
                isTrafficPanelCollapsed: !state.isTrafficPanelCollapsed,
            })),
    }));
