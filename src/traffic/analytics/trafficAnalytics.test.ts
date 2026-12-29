import { describe, expect, it } from 'vitest';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import { setLaneMovementEditorMovements } from '#/state/laneMovementEditing';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import {
    TRAFFIC_HISTORY_INTERVAL_SECONDS,
    TRAFFIC_HISTORY_MAXIMUM_SAMPLES,
    TrafficAnalytics,
    type AnalyticsVehicle,
} from '#/traffic/analytics/trafficAnalytics';
import {
    combineTrafficTotals,
    type TrafficHistorySample,
    type TrafficMetrics,
    type TrafficStatistics,
} from '#/traffic/analytics/trafficMetrics';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
import { ScenarioTrafficDemandSession } from '#/traffic/vehicles/scenarioTrafficDemandSession';
import type { Vehicle, VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const STEP_SECONDS: number = 0.1;
const SPEED: number = 2;
const WEST_LANE: string = 'west-road:forward:0';
const EAST_LANE: string = 'east-road:forward:0';

describe('traffic analytics', () => {
    it('reports free-flowing traffic without delay', () => {
        const simulation = createSimulation();
        spawnThrough(simulation, 'free');
        advance(simulation, 3);

        const statistics = simulation.getTrafficStatistics();
        expect(statistics.simulationSeconds).toBeCloseTo(3);
        expect(statistics.windowSeconds).toBeCloseTo(3);
        expect(statistics.network).toMatchObject({
            activeVehicles: 1,
            averageTripDelaySeconds: null,
            averageTripSeconds: null,
            completedTrips: 0,
            congestedVehicles: 0,
            throughputPerMinute: 0,
        });
        expect(statistics.network.averageSpeed).toBeCloseTo(SPEED);
        expect(statistics.network.efficiency).toBeCloseTo(1);
        expect(statistics.network.averageDelaySeconds).toBeCloseTo(0);
    });

    it('counts a trip and its passage through roads, lanes, and a junction', () => {
        const simulation = createSimulation();
        spawnThrough(simulation, 'trip');
        const seconds: number = advanceUntilCompleted(simulation, 1);
        const statistics = simulation.getTrafficStatistics();

        expect(statistics.network.completedTrips).toBe(1);
        expect(statistics.network.activeVehicles).toBe(0);
        expect(statistics.network.averageTripSeconds).toBeCloseTo(seconds);
        const perMinute: number = 60 / seconds;
        expect(statistics.network.throughputPerMinute).toBeCloseTo(perMinute);
        for (const metrics of [
            statistics.lanes.get(WEST_LANE),
            statistics.lanes.get(EAST_LANE),
            statistics.segments.get('west-road'),
            statistics.segments.get('east-road'),
            statistics.intersections.get('center'),
        ]) {
            expect(metrics?.throughputPerMinute).toBeCloseTo(perMinute);
            expect(metrics?.activeVehicles).toBe(0);
            expect(metrics?.averageSpeed).toBeGreaterThan(0);
        }
        expect(statistics.segments.get('north-road')).toEqual({
            activeVehicles: 0,
            averageDelaySeconds: null,
            averageSpeed: null,
            congestedVehicles: 0,
            efficiency: null,
            throughputPerMinute: 0,
        });
        expect([...statistics.intersections.keys()]).toEqual(['center']);
    });

    it('measures delay and congestion of a stopped vehicle', () => {
        const simulation = createSimulation();
        spawnThrough(simulation, 'stopped');
        simulation.stopLeadingVehicle();
        advance(simulation, 4);
        expect(
            simulation.getTrafficStatistics().network.congestedVehicles,
        ).toBe(0);
        advance(simulation, 16);

        const { network, lanes } = simulation.getTrafficStatistics();
        const position: number =
            simulation.getVehicle('stopped')?.progress ?? Number.NaN;
        expect(network.congestedVehicles).toBe(1);
        expect(lanes.get(WEST_LANE)?.congestedVehicles).toBe(1);
        expect(network.averageDelaySeconds).toBeCloseTo(20 - position / SPEED);
        expect(network.averageSpeed).toBeCloseTo(position / 20);
        expect(network.efficiency).toBeCloseTo(position / SPEED / 20);

        simulation.resumeLeadingVehicle();
        advance(simulation, 3);
        expect(
            simulation.getTrafficStatistics().network.congestedVehicles,
        ).toBe(0);
    });

    it('records nothing while the simulation is paused', () => {
        const simulation = createSimulation();
        spawnThrough(simulation, 'paused');
        advance(simulation, 2);
        const before = simulation.getTrafficStatistics();
        simulation.pause();
        advance(simulation, 30);

        expect(simulation.getTrafficStatistics()).toEqual(before);
        expect(simulation.getTrafficHistory()).toEqual([]);
        simulation.resume();
        advance(simulation, 1);
        expect(
            simulation.getTrafficStatistics().network.averageDelaySeconds,
        ).toBeCloseTo(0);
    });

    it('starts from zero after a reset', () => {
        const simulation = createSimulation();
        spawnThrough(simulation, 'first');
        advanceUntilCompleted(simulation, 1);
        simulation.reset();

        expect(simulation.getTrafficHistory()).toEqual([]);
        expect(simulation.getTrafficStatistics()).toEqual(
            createSimulation().getTrafficStatistics(),
        );
    });

    it('does not count a removed vehicle as a completed trip', () => {
        const simulation = createSimulation();
        spawnThrough(simulation, 'removed');
        advance(simulation, 1);
        simulation.reset('removed');

        expect(simulation.getTrafficStatistics().network).toMatchObject({
            activeVehicles: 0,
            completedTrips: 0,
            throughputPerMinute: 0,
        });
    });

    it('keeps trips over a road edit and drops data of removed roads', () => {
        const simulation = createSimulation();
        spawnThrough(simulation, 'trip');
        spawnThrough(
            simulation,
            'north',
            'north-road:backward:0',
            'south-road:backward:0',
        );
        advance(simulation, 7);
        const before = simulation.getTrafficStatistics();
        expect(
            simulation.getTrafficHistory()[0]?.segments.has('north-road'),
        ).toBe(true);

        const edited = simulation.reconcileLaneGraph(
            buildLaneGraph(createCrossing(['north-road'])),
            {},
        );
        const after = edited.getTrafficStatistics();
        expect(after.simulationSeconds).toBe(before.simulationSeconds);
        expect(after.network.averageSpeed).toBe(before.network.averageSpeed);
        expect(after.network.activeVehicles).toBe(2);
        expect(after.segments.has('north-road')).toBe(false);
        expect(edited.getTrafficHistory()[0]?.segments.has('north-road')).toBe(
            false,
        );
        expect(after.segments.get('west-road')?.averageSpeed).toBe(
            before.segments.get('west-road')?.averageSpeed,
        );

        advanceUntilCompleted(edited, 1);
        const finished = edited.getTrafficStatistics();
        expect(finished.network.completedTrips).toBe(1);
        expect(finished.network.averageTripSeconds).toBeGreaterThan(7);
    });

    it('counts the delay of a vehicle that waits for a prohibited movement', () => {
        const network = createCrossing();
        const restrictedNetwork = setLaneMovementEditorMovements(
            network,
            buildLaneGraph(network),
            {
                direction: 'forward',
                laneIndex: 0,
                nodeId: 'center',
                segmentId: 'west-road',
            },
            ['left'],
        );
        if (restrictedNetwork === null) {
            throw new Error('Expected a valid lane movement configuration.');
        }
        const simulation = createSimulation();
        spawnThrough(simulation, 'waiting');
        spawnThrough(
            simulation,
            'other',
            'south-road:forward:0',
            'north-road:forward:0',
        );
        advance(simulation, 1);
        const edited = simulation.reconcileLaneGraph(
            buildLaneGraph(restrictedNetwork),
            {},
        );
        advance(edited, 8);

        const statistics = edited.getTrafficStatistics().network;
        expect(edited.getVehicle('waiting')?.speed).toBe(0);
        expect(statistics.congestedVehicles).toBe(1);
        expect(statistics.averageDelaySeconds).toBeGreaterThan(3.9);
    });

    it('drops the trip of a vehicle that is removed with its road', () => {
        const simulation = createSimulation();
        spawnThrough(simulation, 'removed');
        advance(simulation, 1);
        const edited = simulation.reconcileLaneGraph(
            buildLaneGraph(createCrossing(['west-road'])),
            {},
        );
        advance(edited, 8);

        const { network } = edited.getTrafficStatistics();
        expect(edited.getVehicle('removed')).toBeNull();
        expect(edited.getCompletedVehicleCount()).toBe(0);
        expect(network.activeVehicles).toBe(0);
        expect(network.congestedVehicles).toBe(0);
    });

    it('does not count a lane change as a lane departure', () => {
        const graph: LaneGraph = buildLaneGraph(
            createCrossing([], 'four-lane'),
        );
        const analytics = new TrafficAnalytics(graph);
        const source: AnalyticsVehicle = createVehicleOnLane(graph, WEST_LANE);
        const target: AnalyticsVehicle = createVehicleOnLane(
            graph,
            'west-road:forward:1',
        );
        analytics.startTrip(source, 0);
        analytics.recordStep(target, 0.2, 0.1, source.routePaths, 0);
        analytics.finishStep(TRAFFIC_HISTORY_INTERVAL_SECONDS);

        const sample = analytics.getHistory()[0];
        expect(sample?.lanes.get(WEST_LANE)).toMatchObject({
            departures: 0,
            entries: 1,
        });
        expect(sample?.lanes.get('west-road:forward:1')).toMatchObject({
            departures: 0,
            entries: 1,
        });
        expect(sample?.segments.get('west-road')).toMatchObject({
            departures: 0,
            entries: 1,
        });
    });

    it('stores a bounded history of consecutive intervals', () => {
        const analytics = new TrafficAnalytics(
            buildLaneGraph(createCrossing()),
        );
        const sampleCount: number = TRAFFIC_HISTORY_MAXIMUM_SAMPLES + 5;
        for (let index: number = 1; index <= sampleCount; index += 1) {
            analytics.finishStep(index * TRAFFIC_HISTORY_INTERVAL_SECONDS);
        }

        const history = analytics.getHistory();
        expect(history).toHaveLength(TRAFFIC_HISTORY_MAXIMUM_SAMPLES);
        expect(history[0]?.startSeconds).toBe(
            5 * TRAFFIC_HISTORY_INTERVAL_SECONDS,
        );
        expect(history.at(-1)?.endSeconds).toBe(
            sampleCount * TRAFFIC_HISTORY_INTERVAL_SECONDS,
        );
    });

    it.each(['Sandbox', 'North Village'] as const)(
        'keeps consistent totals in %s traffic',
        (gameMode) => {
            const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
            const graph: LaneGraph = buildLaneGraph(network);
            const simulation = new VehicleSimulation(graph);
            const generator = new AutomaticTrafficGenerator(graph, {
                seed: 7,
                spawnIntervalSeconds: 1,
            });
            const session =
                gameMode === 'Sandbox'
                    ? null
                    : new ScenarioTrafficDemandSession(network, graph, {
                          locations: NORTH_VILLAGE.trafficLocations,
                          maximumPendingTrips: 64,
                          relationships: NORTH_VILLAGE.trafficRelationships,
                          seed: 7,
                      });
            for (let step: number = 0; step < 160; step += 1) {
                if (session === null) generator.advance(0.25, simulation);
                else session.advance(0.25, simulation, generator);
                simulation.advance(0.25);
            }

            const statistics = simulation.getTrafficStatistics();
            const history = simulation.getTrafficHistory();
            expect(statistics.network.completedTrips).toBeGreaterThan(0);
            expect(statistics.network.completedTrips).toBe(
                simulation.getCompletedVehicleCount(),
            );
            expect(statistics.network.activeVehicles).toBe(
                simulation.getVehicles().length,
            );
            expectConsistentLanes(statistics);
            expectConsistentHistory(history);
            for (const metrics of [
                statistics.network,
                ...statistics.lanes.values(),
                ...statistics.segments.values(),
                ...statistics.intersections.values(),
            ]) {
                expectValidMetrics(metrics);
            }
        },
        15_000,
    );
});

/**
 * Checks that the lanes of a road add up to the road.
 */
function expectConsistentLanes(statistics: TrafficStatistics): void {
    for (const [segmentId, segment] of statistics.segments) {
        const lanes: readonly TrafficMetrics[] = [...statistics.lanes]
            .filter(([laneId]) => laneId.startsWith(`${segmentId}:`))
            .map(([, metrics]) => metrics);
        const sum = (field: 'activeVehicles' | 'throughputPerMinute'): number =>
            lanes.reduce((total, lane) => total + lane[field], 0);
        expect(sum('activeVehicles')).toBe(segment.activeVehicles);
        expect(sum('throughputPerMinute')).toBeCloseTo(
            segment.throughputPerMinute,
        );
    }
}

/**
 * Checks that every sample continues with the vehicles of the previous one.
 */
function expectConsistentHistory(
    history: readonly TrafficHistorySample[],
): void {
    expect(history.length).toBeGreaterThanOrEqual(7);
    for (const [index, sample] of history.entries()) {
        const { departures, entries, vehiclesAtStart } = sample.network;
        expect(vehiclesAtStart + entries - departures).toBe(
            sample.activeVehicles,
        );
        expect(departures).toBe(sample.trips.completedTrips);
        const next: TrafficHistorySample | undefined = history[index + 1];
        if (next !== undefined) {
            expect(next.startSeconds).toBe(sample.endSeconds);
            expect(
                combineTrafficTotals(sample.network, next.network),
            ).toMatchObject({
                departures: departures + next.network.departures,
                vehiclesAtStart,
            });
        }
    }
}

function expectValidMetrics(metrics: TrafficMetrics): void {
    expect(metrics.congestedVehicles).toBeLessThanOrEqual(
        metrics.activeVehicles,
    );
    if (metrics.efficiency !== null) {
        expect(metrics.efficiency).toBeGreaterThanOrEqual(0);
        expect(metrics.efficiency).toBeLessThanOrEqual(1);
        expect(metrics.averageDelaySeconds).toBeGreaterThanOrEqual(-0.000001);
    }
}

function createSimulation(): VehicleSimulation {
    return new VehicleSimulation(buildLaneGraph(createCrossing()), null, {
        fixedStepSeconds: STEP_SECONDS,
        speed: SPEED,
    });
}

function spawnThrough(
    simulation: VehicleSimulation,
    vehicleId: string,
    startLaneId: string = WEST_LANE,
    destinationLaneId: string = EAST_LANE,
): void {
    const graph: LaneGraph = buildLaneGraph(createCrossing());
    const result = findShortestRoute(
        graph,
        { distance: 0, laneId: startLaneId },
        { distance: 6, laneId: destinationLaneId },
    );
    if (!result.success) throw new Error('Expected a route.');
    const route: VehicleRoute = result.route;
    expect(simulation.spawn(vehicleId, route)).not.toBeNull();
}

function advance(simulation: VehicleSimulation, seconds: number): void {
    const stepCount: number = Math.round(seconds / STEP_SECONDS);
    for (let step: number = 0; step < stepCount; step += 1) {
        simulation.advance(STEP_SECONDS);
    }
}

function advanceUntilCompleted(
    simulation: VehicleSimulation,
    count: number,
): number {
    for (let step: number = 0; step < 600; step += 1) {
        if (simulation.getCompletedVehicleCount() >= count) break;
        simulation.advance(STEP_SECONDS);
    }
    expect(simulation.getCompletedVehicleCount()).toBe(count);
    return simulation.getSimulationTimeSeconds();
}

function createVehicleOnLane(
    graph: LaneGraph,
    laneId: string,
): AnalyticsVehicle {
    const route: VehicleRoute = { steps: [{ id: laneId, kind: 'lane' }] };
    const vehicle: Vehicle | null = new VehicleSimulation(graph).spawn(
        'changing',
        route,
    );
    if (vehicle === null) throw new Error('Expected a vehicle.');
    return {
        currentVehicle: vehicle,
        dynamics: { normalDesiredSpeed: SPEED },
        routePaths: resolveVehicleRoutePaths(graph, route),
        routeStepIndex: 0,
    };
}

function createCrossing(
    removedIds: readonly string[] = [],
    profile: RoadProfile = 'two-lane',
): RoadNetwork {
    const segments: readonly RoadSegment[] = [
        createSegment('west-road', 'west', 'center', profile),
        createSegment('east-road', 'center', 'east', profile),
        createSegment('south-road', 'south', 'center', profile),
        createSegment('north-road', 'center', 'north', profile),
    ];
    return {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 0, z: -10 } },
        ],
        segments: segments.filter(({ id }) => !removedIds.includes(id)),
    };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile,
): RoadSegment {
    return { endNodeId, id, profile, startNodeId };
}
