import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { TrafficSignType } from '#/roads/trafficSigns';
import type { TrafficControlMarkingType } from '#/roads/markings/roadMarkingConfiguration';
import type { SupportedPavementWordTemplateId } from '#/roads/markings/pavementMarkingCatalog';
import type { LongitudinalMarkingBoundaryId } from '#/roads/markings/longitudinalMarkingBoundaries';
import type { LaneMovementOwner } from '#/traffic/lanes/laneMovementConfiguration';
import type { RoadPoint } from '#/roads/model';
import type { TrafficElementReference } from '#/traffic/analytics/trafficMetrics';

/**
 * Identifies one top-level editor tool family exposed by the HUD.
 */
export type HudToolCategory =
    'demolition' | 'junctions' | 'markings' | 'roads' | 'service' | 'signs';

/**
 * Identifies a selectable scene object without duplicating its domain data.
 */
export type HudObjectSelection =
    | {
          readonly category: 'demolition' | 'roads';
          readonly id: string;
          readonly kind: 'road';
          readonly point: RoadPoint;
      }
    | {
          readonly category: 'junctions';
          readonly id: string;
          readonly kind: 'junction';
      }
    | {
          readonly category: 'signs';
          readonly id: string;
          readonly kind: 'manual-sign';
          readonly nodeId: string;
          readonly segmentId: string;
          readonly signType: TrafficSignType;
      }
    | {
          readonly category: 'signs';
          readonly id: string;
          readonly kind: 'lane-use-sign';
          readonly nodeId: string;
          readonly segmentId: string;
          readonly signType: 'r3-7-left' | 'r3-7-right' | 'r3-8';
      }
    | {
          readonly category: 'signs';
          readonly crosswalkId: string;
          readonly id: string;
          readonly kind: 'pedestrian-sign';
      }
    | {
          readonly category: 'markings';
          readonly id: string;
          readonly kind: 'crosswalk';
      }
    | {
          readonly category: 'markings';
          readonly id: string;
          readonly kind: 'lane-use-arrow';
          readonly owner: LaneMovementOwner;
      }
    | {
          readonly category: 'markings';
          readonly id: string;
          readonly kind: 'pavement-word';
          readonly templateId: SupportedPavementWordTemplateId;
      }
    | {
          readonly category: 'markings';
          readonly id: string;
          readonly kind: 'traffic-control-marking';
          readonly nodeId: string;
          readonly segmentId: string;
          readonly markingType: TrafficControlMarkingType;
      }
    | {
          readonly boundary: LongitudinalMarkingBoundaryId;
          readonly category: 'markings';
          readonly id: string;
          readonly kind: 'longitudinal-marking';
          readonly segmentId: string;
      };

/**
 * Identifies a selected object that has traffic statistics.
 */
export type TrafficObjectSelection = Extract<
    HudObjectSelection,
    { readonly kind: 'junction' | 'road' }
>;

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
    | 'demolish-depot'
    | 'demolish-road'
    | 'place-depot'
    | 'road-asymmetric-five-lane'
    | 'road-asymmetric-three-lane'
    | 'road-four-lane'
    | 'road-highway'
    | 'road-one-lane'
    | 'road-two-lane'
    | 'sign-speed-limit'
    | 'sign-stop'
    | 'sign-yield'
    | 'stop-line'
    | 'traffic-lights'
    | 'work-zone'
    | 'yield-line';

/**
 * Holds presentation-only HUD state.
 *
 * Domain editor, traffic, routing, and network state remain in their
 * respective stores.
 */
export interface HudState {
    readonly activeCategory: HudToolCategory | null;
    readonly hoveredObject: HudObjectSelection | null;
    readonly isGlobalPanelCollapsed: boolean;
    /** Whether roads are tinted by their flow efficiency. */
    readonly isTrafficFlowVisible: boolean;
    readonly lastToolByCategory: Readonly<
        Partial<Record<HudToolCategory, HudToolId>>
    >;
    readonly selectedObject: HudObjectSelection | null;
    /**
     * Part of the selected road whose statistics are shown, or null for the
     * complete object.
     */
    readonly selectedTrafficElement: TrafficElementReference | null;
    closeCatalogue: () => void;
    clearSelectedObject: () => void;
    selectObject: (selection: HudObjectSelection | null) => void;
    selectTrafficElement: (element: TrafficElementReference | null) => void;
    setHoveredObject: (selection: HudObjectSelection | null) => void;
    selectCategory: (category: HudToolCategory) => void;
    selectTool: (category: HudToolCategory, tool: HudToolId) => void;
    toggleGlobalPanel: () => void;
    toggleTrafficFlow: () => void;
}

/**
 * Provides HUD navigation and panel visibility without duplicating domain state.
 */
export const useHudStore: UseBoundStore<StoreApi<HudState>> =
    create<HudState>()((set) => ({
        activeCategory: null,
        hoveredObject: null,
        isGlobalPanelCollapsed: true,
        isTrafficFlowVisible: false,
        lastToolByCategory: {},
        selectedObject: null,
        selectedTrafficElement: null,
        closeCatalogue: () =>
            set({
                activeCategory: null,
                hoveredObject: null,
                selectedObject: null,
            }),
        clearSelectedObject: () =>
            set({ hoveredObject: null, selectedObject: null }),
        selectObject: (selectedObject) =>
            set({
                hoveredObject: null,
                selectedObject,
                selectedTrafficElement: null,
            }),
        selectTrafficElement: (selectedTrafficElement) =>
            set({ selectedTrafficElement }),
        setHoveredObject: (hoveredObject) => set({ hoveredObject }),
        selectCategory: (category) =>
            set((state) => {
                const isClosingCategory: boolean =
                    state.activeCategory === category;
                const lastToolByCategory = { ...state.lastToolByCategory };
                if (isClosingCategory && category === 'junctions') {
                    delete lastToolByCategory.junctions;
                }

                return {
                    activeCategory: isClosingCategory ? null : category,
                    hoveredObject: null,
                    lastToolByCategory,
                    selectedObject: isClosingCategory
                        ? null
                        : state.selectedObject?.category === category
                          ? state.selectedObject
                          : null,
                };
            }),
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
        toggleTrafficFlow: () =>
            set((state) => ({
                hoveredObject: null,
                isTrafficFlowVisible: !state.isTrafficFlowVisible,
                // Without an editor tool, a selection only serves statistics.
                selectedObject:
                    state.isTrafficFlowVisible && state.activeCategory === null
                        ? null
                        : state.selectedObject,
            })),
    }));

/**
 * Returns the selected object while its traffic statistics can be shown.
 */
export function getInspectedTrafficObject(
    state: HudState,
): TrafficObjectSelection | null {
    const { isTrafficFlowVisible, selectedObject } = state;

    return isTrafficFlowVisible &&
        (selectedObject?.kind === 'road' || selectedObject?.kind === 'junction')
        ? selectedObject
        : null;
}
