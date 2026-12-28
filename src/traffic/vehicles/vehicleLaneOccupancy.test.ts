import { describe, expect, it } from 'vitest';
import { distanceToPathPoint } from '#/roads/markings/roadMarkingResolution';
import {
    createLaneChangeFixture,
    FIXTURE_VEHICLE_ID,
    requestFixtureLaneChange,
} from '#/scene/dev/laneChangeFixture';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';
import { resolveVehicleLaneOccupancy } from '#/traffic/vehicles/vehicleLaneOccupancy';
import {
    createPathSection,
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';
import {
    createVehicleRuntime,
    type VehicleDynamics,
    type VehicleRuntime,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

describe('lane occupancy snapshots', () => {
    it.each(['straight', 'curved'] as const)(
        'tracks signaling, execution and handoff on a %s road',
        (scenario) => {
            const fixture = createLaneChangeFixture(scenario);
            const simulation = fixture.simulation;
            const initial = simulation.getLaneOccupancySnapshot();
            const initialVehicle = simulation.getVehicle(FIXTURE_VEHICLE_ID);
            expect(simulation.getLaneOccupancySnapshot()).toEqual(initial);
            expect(simulation.getVehicle(FIXTURE_VEHICLE_ID)).toEqual(
                initialVehicle,
            );
            expect(initial).toHaveLength(1);
            expect(initial[0].success).toBe(true);
            if (!initial[0].success) return;
            expect(initial[0].occupancies).toHaveLength(1);
            const sourceId: string = initial[0].occupancies[0].laneId;
            expect(requestFixtureLaneChange(fixture, 'left').success).toBe(
                true,
            );
            simulation.advance(0.2);
            const signaling = simulation.getLaneOccupancySnapshot()[0];
            expect(signaling.success).toBe(true);
            if (!signaling.success) return;
            expect(signaling.occupancies.map((item) => item.laneId)).toEqual([
                sourceId,
            ]);

            simulation.advance(0.3);
            expect(simulation.getLaneChange(FIXTURE_VEHICLE_ID)?.phase).toBe(
                'executing',
            );
            assertDualOccupancy(
                fixture.graph,
                simulation.getLaneOccupancySnapshot()[0],
                simulation.getVehicle(FIXTURE_VEHICLE_ID)!.position!,
            );
            simulation.advance(0.8);
            assertDualOccupancy(
                fixture.graph,
                simulation.getLaneOccupancySnapshot()[0],
                simulation.getVehicle(FIXTURE_VEHICLE_ID)!.position!,
            );
            if (scenario === 'curved') {
                const curved = simulation.getLaneOccupancySnapshot()[0];
                expect(curved.success).toBe(true);
                if (curved.success) {
                    expect(
                        Math.abs(
                            curved.occupancies[0].centerDistance -
                                curved.occupancies[1].centerDistance,
                        ),
                    ).toBeGreaterThan(0.001);
                }
            }
            const maneuver = simulation.getLaneChange(FIXTURE_VEHICLE_ID);
            expect(maneuver).not.toBeNull();
            for (
                let step = 0;
                step < 200 &&
                simulation.getLaneChange(FIXTURE_VEHICLE_ID) !== null;
                step += 1
            ) {
                simulation.advance(0.02);
                const active = simulation.getLaneChange(FIXTURE_VEHICLE_ID);
                if (active !== null) {
                    assertDualOccupancy(
                        fixture.graph,
                        simulation.getLaneOccupancySnapshot()[0],
                        simulation.getVehicle(FIXTURE_VEHICLE_ID)!.position!,
                    );
                }
            }
            expect(simulation.getLaneChange(FIXTURE_VEHICLE_ID)).toBeNull();
            const completed = simulation.getLaneOccupancySnapshot()[0];
            expect(completed.success).toBe(true);
            if (!completed.success || maneuver === null) return;
            expect(completed.occupancies.map((item) => item.laneId)).toEqual([
                maneuver.targetLaneId,
            ]);
        },
    );

    it('clears target intention on cancellation and all occupancy on reset', () => {
        const fixture = createLaneChangeFixture('straight');
        expect(requestFixtureLaneChange(fixture, 'left').success).toBe(true);
        fixture.simulation.advance(0.2);
        expect(fixture.simulation.cancelLaneChange(FIXTURE_VEHICLE_ID)).toBe(
            true,
        );
        const snapshot = fixture.simulation.getLaneOccupancySnapshot();
        expect(snapshot[0].success && snapshot[0].occupancies).toHaveLength(1);
        fixture.simulation.reset();
        expect(fixture.simulation.getLaneOccupancySnapshot()).toEqual([]);
    });

    it('returns normal vehicle occupancy in stable order', () => {
        const fixture = createLaneChangeFixture('straight');
        expect(
            fixture.simulation.spawn('another', fixture.route, 5),
        ).not.toBeNull();
        const snapshot = fixture.simulation.getLaneOccupancySnapshot();
        expect(snapshot.map((item) => item.vehicleId)).toEqual([
            'another',
            FIXTURE_VEHICLE_ID,
        ]);
        for (const result of snapshot) {
            expect(result.success).toBe(true);
            if (result.success) expect(result.occupancies).toHaveLength(1);
        }
        expect(Object.isFrozen(snapshot)).toBe(true);
    });

    it.each(['forward', 'backward'] as const)(
        'uses absolute lane coordinates for a trimmed %s route',
        (direction) => {
            const fixture = createLaneChangeFixture('curved');
            const segmentId: string = fixture.graph.lanes[0].segmentId;
            const lane = fixture.graph.lanes.find(
                (item) =>
                    item.segmentId === segmentId &&
                    item.direction === direction,
            );
            if (lane === undefined) throw new Error('Expected directed lane.');
            const runtime = createRuntime(lane, 8, 3);
            const result = resolveVehicleLaneOccupancy(fixture.graph, runtime);
            expect(result.success).toBe(true);
            if (!result.success) return;
            expect(result.occupancies[0].centerDistance).toBeCloseTo(11, 5);
            expect(result.occupancies[0].startDistance).toBeLessThan(11);
            expect(result.occupancies[0].endDistance).toBeGreaterThan(11);
        },
    );

    it('projects an executing backward maneuver independently on curved lanes', () => {
        const fixture = createLaneChangeFixture('curved');
        const segmentId: string = fixture.graph.lanes[0].segmentId;
        const lanes = fixture.graph.lanes
            .filter(
                (lane) =>
                    lane.segmentId === segmentId &&
                    lane.direction === 'backward',
            )
            .sort((first, second) => first.index - second.index);
        const source = lanes[0];
        const target = lanes[1];
        const sourceMetrics = createVehiclePathMetrics(source.centerline)!;
        const targetMetrics = createVehiclePathMetrics(target.centerline)!;
        const first = sampleVehiclePath(sourceMetrics, 15).position;
        const second = sampleVehiclePath(targetMetrics, 15).position;
        const runtime = createRuntime(source, 8, 3);
        const metrics = createVehiclePathMetrics([first, second])!;
        runtime.currentVehicle = {
            ...runtime.currentVehicle,
            position: {
                x: (first.x + second.x) / 2,
                z: (first.z + second.z) / 2,
            },
            progress: 0,
        };
        runtime.laneChange = {
            sourceLaneId: source.id,
            targetLaneId: target.id,
            direction: 'left',
            phase: 'executing',
            metrics,
            progress: metrics.length / 2,
            signalRemainingSeconds: 0,
            sourceStartProgress: 3,
            sourceDistance: 1,
            continuation: { steps: [] },
            continuationPaths: [],
        };
        const result = resolveVehicleLaneOccupancy(fixture.graph, runtime);
        assertDualOccupancy(
            fixture.graph,
            result,
            runtime.currentVehicle.position!,
        );
        expect(result.success).toBe(true);
        if (!result.success) return;
        expect(result.occupancies[0].centerDistance).toBeGreaterThan(14);
        expect(
            Math.abs(
                result.occupancies[0].centerDistance -
                    result.occupancies[1].centerDistance,
            ),
        ).toBeGreaterThan(0.001);
    });

    it('accounts for body dimensions and heading', () => {
        const fixture = createLaneChangeFixture('straight');
        const lane = fixture.graph.lanes.find(
            (item) =>
                item.segmentId === fixture.graph.lanes[0].segmentId &&
                item.direction === 'forward',
        )!;
        const runtime = createRuntime(lane, 0, 10);
        const long = resolveVehicleLaneOccupancy(fixture.graph, runtime);
        runtime.currentVehicle = {
            ...runtime.currentVehicle,
            headingRadians: runtime.currentVehicle.headingRadians + Math.PI / 2,
        };
        const sideways = resolveVehicleLaneOccupancy(fixture.graph, runtime);
        expect(long.success && sideways.success).toBe(true);
        if (!long.success || !sideways.success) return;
        const longSpan =
            long.occupancies[0].endDistance - long.occupancies[0].startDistance;
        const sidewaysSpan =
            sideways.occupancies[0].endDistance -
            sideways.occupancies[0].startDistance;
        expect(longSpan).toBeGreaterThan(sidewaysSpan);
        expect(sidewaysSpan).toBeCloseTo(runtime.currentVehicle.width, 5);
        runtime.currentVehicle = {
            ...runtime.currentVehicle,
            headingRadians: runtime.currentVehicle.headingRadians - Math.PI / 2,
            length: runtime.currentVehicle.length * 2,
        };
        const longer = resolveVehicleLaneOccupancy(fixture.graph, runtime);
        expect(longer.success).toBe(true);
        if (!longer.success) return;
        expect(
            longer.occupancies[0].endDistance -
                longer.occupancies[0].startDistance,
        ).toBeGreaterThan(longSpan);
    });

    it('clears occupancy when an executing maneuver is reset', () => {
        const fixture = createLaneChangeFixture('straight');
        expect(requestFixtureLaneChange(fixture, 'left').success).toBe(true);
        fixture.simulation.advance(0.8);
        const executing = fixture.simulation.getLaneOccupancySnapshot()[0];
        expect(executing.success && executing.occupancies).toHaveLength(2);
        fixture.simulation.reset(FIXTURE_VEHICLE_ID);
        expect(fixture.simulation.getLaneOccupancySnapshot()).toEqual([]);
    });

    it('reports invalid and ambiguous geometry and stays deterministic', () => {
        const fixture = createLaneChangeFixture('straight');
        const lane = fixture.graph.lanes.find(
            (item) =>
                item.segmentId === fixture.graph.lanes[0].segmentId &&
                item.direction === 'forward',
        )!;
        const runtime = createRuntime(lane, 0, 10);
        const valid = resolveVehicleLaneOccupancy(fixture.graph, runtime);
        expect(Object.isFrozen(valid)).toBe(true);
        if (valid.success) {
            expect(Object.isFrozen(valid.occupancies)).toBe(true);
            expect(Object.isFrozen(valid.occupancies[0])).toBe(true);
        }
        const invalid = withLane(fixture.graph, { ...lane, centerline: [] });
        expect(resolveVehicleLaneOccupancy(invalid, runtime)).toMatchObject({
            success: false,
            reason: 'invalid-lane-geometry',
        });
        const crossing = withLane(fixture.graph, {
            ...lane,
            centerline: [
                { x: -2, z: -2 },
                { x: 2, z: 2 },
                { x: -2, z: 2 },
                { x: 2, z: -2 },
            ],
        });
        runtime.currentVehicle = {
            ...runtime.currentVehicle,
            position: { x: 0, z: 0 },
        };
        const ambiguous = resolveVehicleLaneOccupancy(crossing, runtime);
        expect(ambiguous).toMatchObject({
            success: false,
            reason: 'ambiguous-lane-projection',
        });
        expect(resolveVehicleLaneOccupancy(crossing, runtime)).toEqual(
            ambiguous,
        );
    });

    it('reports a missing lane or invalid vehicle footprint', () => {
        const fixture = createLaneChangeFixture('straight');
        const lane = fixture.graph.lanes.find(
            (item) =>
                item.segmentId === fixture.graph.lanes[0].segmentId &&
                item.direction === 'forward',
        )!;
        const runtime = createRuntime(lane, 0, 10);
        expect(
            resolveVehicleLaneOccupancy(
                {
                    ...fixture.graph,
                    lanes: fixture.graph.lanes.filter(
                        (item) => item.id !== lane.id,
                    ),
                },
                runtime,
            ),
        ).toMatchObject({
            success: false,
            reason: 'missing-lane',
            laneId: lane.id,
        });
        runtime.currentVehicle = {
            ...runtime.currentVehicle,
            width: Number.NaN,
        };
        expect(
            resolveVehicleLaneOccupancy(fixture.graph, runtime),
        ).toMatchObject({
            success: false,
            reason: 'invalid-vehicle-footprint',
        });
    });
});

function assertDualOccupancy(
    graph: LaneGraph,
    result: ReturnType<typeof resolveVehicleLaneOccupancy>,
    position: { readonly x: number; readonly z: number },
): void {
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.occupancies).toHaveLength(2);
    for (const occupancy of result.occupancies) {
        const lane = graph.lanes.find((item) => item.id === occupancy.laneId)!;
        expect(occupancy.centerDistance).toBeCloseTo(
            distanceToPathPoint(lane.centerline, position),
            5,
        );
        expect(occupancy.startDistance).toBeLessThanOrEqual(
            occupancy.centerDistance,
        );
        expect(occupancy.endDistance).toBeGreaterThanOrEqual(
            occupancy.centerDistance,
        );
    }
}

function withLane(graph: LaneGraph, lane: Lane): LaneGraph {
    return {
        ...graph,
        lanes: graph.lanes.map((item) => (item.id === lane.id ? lane : item)),
    };
}

function createRuntime(
    lane: Lane,
    start: number,
    progress: number,
): VehicleRuntime {
    const full = createVehiclePathMetrics(lane.centerline);
    if (full === null) throw new Error('Expected lane.');
    const section = createPathSection(lane.centerline, start, full.length);
    const metrics = section === null ? null : createVehiclePathMetrics(section);
    if (metrics === null) throw new Error('Expected trimmed path.');
    const path: VehicleRoutePath = {
        metrics,
        step: { id: lane.id, kind: 'lane' },
    };
    const route: VehicleRoute = {
        start: { laneId: lane.id, distance: start },
        steps: [{ id: lane.id, kind: 'lane' }],
    };
    const dynamics: VehicleDynamics = {
        comfortableBrakingDeceleration: 3.5,
        desiredSpeed: 1.2,
        length: 0.82,
        maximumAcceleration: 1.2,
        minimumFollowingGap: 0.2,
        normalDesiredSpeed: 1.2,
        reactionDelaySeconds: 0,
        width: 0.31,
    };
    return createVehicleRuntime(
        'car',
        route,
        [path],
        dynamics,
        progress,
        1.2,
        'sedan',
    );
}
