import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type {
    NetworkTrafficMetrics,
    RoadDirectionId,
    TrafficElementKind,
    TrafficHistorySample,
    TrafficStatistics,
} from '#/traffic/analytics/trafficMetrics';

/**
 * Holds the traffic flow efficiency of one finished history interval.
 */
export interface TrafficEfficiencyPoint {
    readonly endSeconds: number;
    /** Efficiency from 0 to 1, or null when no vehicle was present. */
    readonly efficiency: number | null;
}

/**
 * Holds the traffic statistics that the interface shows.
 */
export interface TrafficStatisticsSnapshot {
    readonly simulationSeconds: number;
    readonly windowSeconds: number;
    readonly network: NetworkTrafficMetrics;
    /** Trips that reached their assigned scenario location; 0 in Sandbox. */
    readonly completedScenarioTrips: number;
    /** Points from the oldest to the latest finished interval. */
    readonly efficiencyHistory: readonly TrafficEfficiencyPoint[];
    /** Finished intervals from the oldest to the latest. */
    readonly history: readonly TrafficHistorySample[];
    /** Metrics of every road, direction, lane, and intersection. */
    readonly elements: Pick<TrafficStatistics, TrafficElementKind>;
    /** Recent efficiency by road direction; without vehicles it is absent. */
    readonly directionEfficiencies: ReadonlyMap<RoadDirectionId, number>;
    /** Recent efficiency by intersection node; without vehicles it is absent. */
    readonly intersectionEfficiencies: ReadonlyMap<string, number>;
}

/** Keeps one reference for the state without data. */
export const EMPTY_EFFICIENCIES: ReadonlyMap<string, number> = new Map();

/**
 * Exposes the latest statistics snapshot to React.
 */
export interface TrafficStatisticsState {
    /** Null until a simulation exists. */
    readonly snapshot: TrafficStatisticsSnapshot | null;
    setSnapshot: (snapshot: TrafficStatisticsSnapshot | null) => void;
}

/**
 * Receives low-frequency snapshots, never per-frame vehicle state.
 */
export const useTrafficStatisticsStore: UseBoundStore<
    StoreApi<TrafficStatisticsState>
> = create<TrafficStatisticsState>()((set) => ({
    snapshot: null,
    setSnapshot: (snapshot) => set({ snapshot }),
}));
