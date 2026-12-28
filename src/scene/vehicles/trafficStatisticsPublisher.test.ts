import { beforeEach, describe, expect, it } from 'vitest';
import {
    TRAFFIC_STATISTICS_PUBLISH_INTERVAL_SECONDS,
    TrafficStatisticsPublisher,
    type TrafficStatisticsSource,
} from '#/scene/vehicles/trafficStatisticsPublisher';
import {
    useTrafficStatisticsStore,
    type TrafficStatisticsSnapshot,
} from '#/state/trafficStatisticsStore';
import {
    EMPTY_TRAFFIC_TOTALS,
    type TrafficHistorySample,
    type TrafficMetrics,
} from '#/traffic/analytics/trafficMetrics';

const FRAME_SECONDS: number = 1 / 60;

describe('TrafficStatisticsPublisher', () => {
    let publishCount: number;

    beforeEach(() => {
        useTrafficStatisticsStore.setState({ snapshot: null });
        publishCount = 0;
        return useTrafficStatisticsStore.subscribe(() => {
            publishCount += 1;
        });
    });

    it('publishes at most once per interval while frames advance', () => {
        const publisher = new TrafficStatisticsPublisher();
        const source = createSource();

        for (let frame = 0; frame < 150; frame += 1) {
            source.seconds += FRAME_SECONDS;
            publisher.update(source, FRAME_SECONDS);
        }

        expect(publishCount).toBe(3);
    });

    it('stays silent while the simulation clock stands still', () => {
        const publisher = new TrafficStatisticsPublisher();
        const source = createSource();
        source.seconds = 12;
        publisher.update(source, FRAME_SECONDS);
        for (let second = 0; second < 5; second += 1) {
            publisher.update(
                source,
                TRAFFIC_STATISTICS_PUBLISH_INTERVAL_SECONDS,
            );
        }

        expect(publishCount).toBe(1);
        expect(readSnapshot().simulationSeconds).toBe(12);
    });

    it('publishes a replaced simulation even while it is paused', () => {
        const publisher = new TrafficStatisticsPublisher();
        const source = createSource();
        source.seconds = 12;
        source.activeVehicles = 4;
        publisher.update(source, FRAME_SECONDS);

        const editedSource = createSource();
        editedSource.seconds = 12;
        editedSource.activeVehicles = 3;
        publisher.update(
            editedSource,
            TRAFFIC_STATISTICS_PUBLISH_INTERVAL_SECONDS,
        );

        expect(readSnapshot().network.activeVehicles).toBe(3);
    });

    it('publishes a reset at once and clears without a simulation', () => {
        const publisher = new TrafficStatisticsPublisher();
        const source = createSource();
        source.seconds = 12;
        source.history = [createSample(5, 0.5)];
        publisher.update(source, FRAME_SECONDS);

        source.seconds = 0;
        source.history = [];
        publisher.requestUpdate();
        publisher.update(source, FRAME_SECONDS);
        expect(readSnapshot()).toMatchObject({
            efficiencyHistory: [],
            simulationSeconds: 0,
        });

        publisher.update(null, FRAME_SECONDS);
        expect(useTrafficStatisticsStore.getState().snapshot).toBeNull();
    });

    it('derives the efficiency history and reuses it between intervals', () => {
        const publisher = new TrafficStatisticsPublisher();
        const source = createSource();
        source.history = [createSample(5, 0.5), createSample(10, null)];
        source.seconds = 11;
        publisher.update(source, FRAME_SECONDS);
        const { efficiencyHistory } = readSnapshot();

        expect(efficiencyHistory).toEqual([
            { efficiency: 0.5, endSeconds: 5 },
            { efficiency: null, endSeconds: 10 },
        ]);

        source.seconds = 12;
        publisher.update(source, TRAFFIC_STATISTICS_PUBLISH_INTERVAL_SECONDS);
        expect(readSnapshot().simulationSeconds).toBe(12);
        expect(readSnapshot().efficiencyHistory).toBe(efficiencyHistory);
        expect(readSnapshot().history).toHaveLength(2);

        source.seconds = 15;
        source.history = [...source.history, createSample(15, 1)];
        publisher.update(source, TRAFFIC_STATISTICS_PUBLISH_INTERVAL_SECONDS);
        expect(readSnapshot().efficiencyHistory).toHaveLength(3);
    });

    it('publishes the trips of the scenario demand', () => {
        const publisher = new TrafficStatisticsPublisher();
        const source = createSource();
        source.seconds = 1;
        publisher.update(source, FRAME_SECONDS);
        expect(readSnapshot().completedScenarioTrips).toBe(0);

        source.seconds = 2;
        publisher.update(source, TRAFFIC_STATISTICS_PUBLISH_INTERVAL_SECONDS, {
            getSnapshot: () => ({
                blockedSpawnAttempts: 0,
                completedTrips: 7,
                pendingLimitRejectedTrips: 0,
                pendingTrips: 0,
                relationships: [],
                requestedTrips: 9,
                spawnedTrips: 9,
            }),
        });
        expect(readSnapshot().completedScenarioTrips).toBe(7);
    });

    it('publishes direction and intersection efficiencies every time', () => {
        const publisher = new TrafficStatisticsPublisher();
        const source = createSource();
        source.seconds = 1;
        source.directions = new Map([['road:forward', createMetrics(0.3)]]);
        source.intersections = new Map([
            ['busy', createMetrics(0.4)],
            ['empty', createMetrics(null)],
        ]);
        publisher.update(source, FRAME_SECONDS);
        expect([...readSnapshot().directionEfficiencies]).toEqual([
            ['road:forward', 0.3],
        ]);
        expect([...readSnapshot().intersectionEfficiencies]).toEqual([
            ['busy', 0.4],
        ]);

        expect(readSnapshot().elements.intersections).toBe(
            source.intersections,
        );

        source.seconds = 2;
        source.directions = new Map([['road:forward', createMetrics(0.2)]]);
        publisher.update(source, TRAFFIC_STATISTICS_PUBLISH_INTERVAL_SECONDS);
        expect(readSnapshot().directionEfficiencies.get('road:forward')).toBe(
            0.2,
        );
    });
});

interface TestSource extends TrafficStatisticsSource {
    activeVehicles: number;
    directions: ReadonlyMap<string, TrafficMetrics>;
    intersections: ReadonlyMap<string, TrafficMetrics>;
    history: readonly TrafficHistorySample[];
    seconds: number;
}

function createSource(): TestSource {
    return {
        activeVehicles: 0,
        directions: new Map(),
        history: [],
        intersections: new Map(),
        seconds: 0,
        getSimulationTimeSeconds() {
            return this.seconds;
        },
        getTrafficHistory() {
            return this.history;
        },
        getTrafficStatistics() {
            return {
                directions: this.directions,
                intersections: this.intersections,
                lanes: new Map(),
                network: {
                    activeVehicles: this.activeVehicles,
                    averageDelaySeconds: null,
                    averageSpeed: null,
                    averageTripDelaySeconds: null,
                    averageTripSeconds: null,
                    completedTrips: 0,
                    congestedVehicles: 0,
                    efficiency: null,
                    throughputPerMinute: 0,
                },
                segments: new Map(),
                simulationSeconds: this.seconds,
                windowSeconds: this.seconds,
            };
        },
    };
}

function createMetrics(efficiency: number | null): TrafficMetrics {
    return {
        activeVehicles: 0,
        averageDelaySeconds: null,
        averageSpeed: null,
        congestedVehicles: 0,
        efficiency,
        throughputPerMinute: 0,
    };
}

function createSample(
    endSeconds: number,
    efficiency: number | null,
): TrafficHistorySample {
    return {
        activeVehicles: 0,
        congestedVehicles: 0,
        directions: new Map(),
        endSeconds,
        intersections: new Map(),
        lanes: new Map(),
        network:
            efficiency === null
                ? EMPTY_TRAFFIC_TOTALS
                : {
                      ...EMPTY_TRAFFIC_TOTALS,
                      freeFlowSeconds: efficiency * 10,
                      vehicleSeconds: 10,
                  },
        segments: new Map(),
        startSeconds: endSeconds - 5,
        trips: { completedTrips: 0, tripDelaySeconds: 0, tripSeconds: 0 },
    };
}

function readSnapshot(): TrafficStatisticsSnapshot {
    const { snapshot } = useTrafficStatisticsStore.getState();
    if (snapshot === null) throw new Error('Expected published statistics.');
    return snapshot;
}
