import type { LaneId } from '#/traffic/lanes/laneGraph';

/** Identifies one travel direction of a road: `<segment id>:<direction>`. */
export type RoadDirectionId = string;

/** Names the road elements that have their own statistics. */
export type TrafficElementKind =
    'directions' | 'intersections' | 'lanes' | 'segments';

/**
 * Identifies one road element with its own statistics.
 */
export interface TrafficElementReference {
    readonly kind: TrafficElementKind;
    readonly id: string;
}

/**
 * Accumulates the movement of vehicles on one road element over a period.
 *
 * All fields except `vehiclesAtStart` add up across consecutive periods, so a
 * chart can combine stored samples into any longer period.
 */
export interface TrafficTotals {
    /** Vehicles present when the period started. */
    readonly vehiclesAtStart: number;
    /** Vehicles that appeared on the element during the period. */
    readonly entries: number;
    /** Vehicles that passed the element or ended their trip on it. */
    readonly departures: number;
    /** Summed simulated time that vehicles spent on the element. */
    readonly vehicleSeconds: number;
    readonly distance: number;
    /** Time the same distance takes at each driver's desired speed. */
    readonly freeFlowSeconds: number;
    readonly congestedVehicleSeconds: number;
}

/**
 * Describes traffic on one road element or on the complete network.
 *
 * A value is null when no vehicle was present, because it is then undefined.
 */
export interface TrafficMetrics {
    readonly activeVehicles: number;
    readonly congestedVehicles: number;
    /** Distance travelled divided by the time vehicles spent travelling it. */
    readonly averageSpeed: number | null;
    /** Mean delay of one vehicle within the period. */
    readonly averageDelaySeconds: number | null;
    /** Free-flow time divided by actual time, from 0 to 1. */
    readonly efficiency: number | null;
    readonly throughputPerMinute: number;
}

/**
 * Accumulates successfully completed trips.
 */
export interface TripTotals {
    readonly completedTrips: number;
    readonly tripSeconds: number;
    readonly tripDelaySeconds: number;
}

/**
 * Extends network metrics with every trip completed since the last reset.
 */
export interface NetworkTrafficMetrics extends TrafficMetrics {
    readonly completedTrips: number;
    readonly averageTripSeconds: number | null;
    readonly averageTripDelaySeconds: number | null;
}

/**
 * Reports current traffic for the network and each of its elements.
 */
export interface TrafficStatistics {
    readonly simulationSeconds: number;
    /** Length of the recent period behind the averages and throughput. */
    readonly windowSeconds: number;
    readonly network: NetworkTrafficMetrics;
    readonly segments: ReadonlyMap<string, TrafficMetrics>;
    readonly lanes: ReadonlyMap<LaneId, TrafficMetrics>;
    readonly directions: ReadonlyMap<RoadDirectionId, TrafficMetrics>;
    /** Metrics by road node, only for nodes that join three or more roads. */
    readonly intersections: ReadonlyMap<string, TrafficMetrics>;
}

/**
 * Stores the totals of one finished interval.
 *
 * Elements without vehicles during the interval are omitted.
 */
export interface TrafficHistorySample {
    readonly startSeconds: number;
    readonly endSeconds: number;
    /** Vehicle counts at the end of the interval. */
    readonly activeVehicles: number;
    readonly congestedVehicles: number;
    readonly network: TrafficTotals;
    readonly trips: TripTotals;
    readonly segments: ReadonlyMap<string, TrafficTotals>;
    readonly directions: ReadonlyMap<RoadDirectionId, TrafficTotals>;
    readonly lanes: ReadonlyMap<LaneId, TrafficTotals>;
    readonly intersections: ReadonlyMap<string, TrafficTotals>;
}

/**
 * Provides the totals of a period without vehicles.
 */
export const EMPTY_TRAFFIC_TOTALS: TrafficTotals = Object.freeze({
    congestedVehicleSeconds: 0,
    departures: 0,
    distance: 0,
    entries: 0,
    freeFlowSeconds: 0,
    vehicleSeconds: 0,
    vehiclesAtStart: 0,
});

const SECONDS_PER_MINUTE: number = 60;

/**
 * Combines the totals of two consecutive periods.
 */
export function combineTrafficTotals(
    earlier: TrafficTotals,
    later: TrafficTotals,
): TrafficTotals {
    return {
        congestedVehicleSeconds:
            earlier.congestedVehicleSeconds + later.congestedVehicleSeconds,
        departures: earlier.departures + later.departures,
        distance: earlier.distance + later.distance,
        entries: earlier.entries + later.entries,
        freeFlowSeconds: earlier.freeFlowSeconds + later.freeFlowSeconds,
        vehicleSeconds: earlier.vehicleSeconds + later.vehicleSeconds,
        vehiclesAtStart: earlier.vehiclesAtStart,
    };
}

/**
 * Derives the reported metrics from accumulated totals.
 */
export function calculateTrafficMetrics(
    totals: TrafficTotals,
    durationSeconds: number,
    activeVehicles: number,
    congestedVehicles: number,
): TrafficMetrics {
    const { vehicleSeconds, freeFlowSeconds } = totals;

    return {
        activeVehicles,
        congestedVehicles,
        averageDelaySeconds: divide(
            vehicleSeconds - freeFlowSeconds,
            totals.vehiclesAtStart + totals.entries,
        ),
        averageSpeed: divide(totals.distance, vehicleSeconds),
        efficiency: divide(freeFlowSeconds, vehicleSeconds),
        throughputPerMinute:
            divide(totals.departures * SECONDS_PER_MINUTE, durationSeconds) ??
            0,
    };
}

/**
 * Derives the network metrics of one finished history interval.
 */
export function calculateHistorySampleMetrics(
    sample: TrafficHistorySample,
): TrafficMetrics {
    return calculateTrafficMetrics(
        sample.network,
        sample.endSeconds - sample.startSeconds,
        sample.activeVehicles,
        sample.congestedVehicles,
    );
}

/**
 * Derives the flow efficiency of one element in a finished history interval.
 */
export function calculateElementEfficiency(
    sample: TrafficHistorySample,
    { id, kind }: TrafficElementReference,
): number | null {
    const totals: TrafficTotals | undefined = sample[kind].get(id);

    return totals === undefined
        ? null
        : divide(totals.freeFlowSeconds, totals.vehicleSeconds);
}

/**
 * Divides two values, or returns null when the quotient is undefined.
 */
export function divide(dividend: number, divisor: number): number | null {
    return divisor > 0 ? dividend / divisor : null;
}
