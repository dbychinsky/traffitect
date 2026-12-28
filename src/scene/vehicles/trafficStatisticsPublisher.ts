import {
    useTrafficStatisticsStore,
    type TrafficEfficiencyPoint,
} from '#/state/trafficStatisticsStore';
import {
    calculateHistorySampleMetrics,
    type TrafficHistorySample,
    type TrafficMetrics,
} from '#/traffic/analytics/trafficMetrics';
import type { ScenarioTrafficDemandSession } from '#/traffic/vehicles/scenarioTrafficDemandSession';
import type { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

/** Shortest real time between two statistics updates of the interface. */
export const TRAFFIC_STATISTICS_PUBLISH_INTERVAL_SECONDS: number = 1;

/**
 * Lists the simulation reads that the statistics interface needs.
 */
export type TrafficStatisticsSource = Pick<
    VehicleSimulation,
    'getSimulationTimeSeconds' | 'getTrafficHistory' | 'getTrafficStatistics'
>;

/**
 * Reads the trips that arrived at their assigned scenario location.
 */
export type ScenarioDemandSource = Pick<
    ScenarioTrafficDemandSession,
    'getSnapshot'
>;

/**
 * Copies traffic statistics from the frame loop to the interface store.
 *
 * It publishes at most once per interval, and only when the simulation clock
 * moved or a road edit replaced the simulation. A paused simulation therefore
 * causes no React updates.
 */
export class TrafficStatisticsPublisher {
    private source: TrafficStatisticsSource | null = null;
    private publishedSimulationSeconds: number | null = null;
    private secondsSinceUpdate: number = Infinity;
    private latestSample: TrafficHistorySample | undefined = undefined;
    private history: readonly TrafficHistorySample[] = [];
    private efficiencyHistory: readonly TrafficEfficiencyPoint[] = [];

    /**
     * Makes the next update publish at once, for example after a reset.
     */
    requestUpdate(): void {
        this.publishedSimulationSeconds = null;
        this.secondsSinceUpdate = Infinity;
    }

    /**
     * Publishes a new snapshot when one is due.
     */
    update(
        source: TrafficStatisticsSource | null,
        deltaSeconds: number,
        scenarioDemand: ScenarioDemandSource | null = null,
    ): void {
        if (source === null) {
            if (useTrafficStatisticsStore.getState().snapshot !== null) {
                useTrafficStatisticsStore.getState().setSnapshot(null);
            }
            this.source = null;
            this.requestUpdate();
            return;
        }

        this.secondsSinceUpdate += deltaSeconds;
        if (
            this.secondsSinceUpdate <
            TRAFFIC_STATISTICS_PUBLISH_INTERVAL_SECONDS
        ) {
            return;
        }

        const simulationSeconds: number = source.getSimulationTimeSeconds();
        if (
            source === this.source &&
            simulationSeconds === this.publishedSimulationSeconds
        ) {
            return;
        }

        this.source = source;
        this.publishedSimulationSeconds = simulationSeconds;
        this.secondsSinceUpdate = 0;
        const {
            directions,
            intersections,
            lanes,
            network,
            segments,
            windowSeconds,
        } = source.getTrafficStatistics();
        this.readHistory(source);
        useTrafficStatisticsStore.getState().setSnapshot({
            completedScenarioTrips:
                scenarioDemand?.getSnapshot().completedTrips ?? 0,
            directionEfficiencies: readEfficiencies(directions),
            efficiencyHistory: this.efficiencyHistory,
            elements: { directions, intersections, lanes, segments },
            history: this.history,
            intersectionEfficiencies: readEfficiencies(intersections),
            network,
            simulationSeconds,
            windowSeconds,
        });
    }

    /**
     * Keeps the history while no interval finished, so charts can skip work.
     */
    private readHistory(source: TrafficStatisticsSource): void {
        const history: readonly TrafficHistorySample[] =
            source.getTrafficHistory();
        const latestSample: TrafficHistorySample | undefined = history.at(-1);
        if (latestSample !== this.latestSample) {
            this.latestSample = latestSample;
            this.history = history;
            this.efficiencyHistory = history.map((sample) => ({
                efficiency: calculateHistorySampleMetrics(sample).efficiency,
                endSeconds: sample.endSeconds,
            }));
        }
    }
}

/**
 * Keeps the efficiency of every element that had vehicles.
 */
function readEfficiencies(
    metrics: ReadonlyMap<string, TrafficMetrics>,
): ReadonlyMap<string, number> {
    return new Map(
        [...metrics].flatMap(([id, { efficiency }]) =>
            efficiency === null ? [] : [[id, efficiency] as const],
        ),
    );
}
