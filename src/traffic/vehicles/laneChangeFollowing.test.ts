import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createLaneChangeFollowingContext,
    getLaneChangeFollowingTargetSpeed,
    type LaneChangeFollowingContext,
} from '#/traffic/vehicles/laneChangeFollowing';
import { getPreferredFollowingGap } from '#/traffic/vehicles/vehicleMotionPlanning';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';
import {
    createPathSection,
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';
import {
    createVehicleRuntime,
    type VehicleDynamics,
    type VehicleRuntime,
    type VehicleStepPlan,
} from '#/traffic/vehicles/vehicleSimulationRuntime';
import { calculateVehicleStepPlan } from '#/traffic/vehicles/vehicleStepPlanning';
import { createVehiclePathIndex } from '#/traffic/vehicles/vehiclePathIndex';

describe('lane-change-aware following', () => {
    it.each(['source', 'target'] as const)(
        'slows a follower on the %s lane',
        (side) => {
            const fixture = createFixture();
            const lane = fixture[side];
            const follower = createRuntime(lane, 'follower', 8.8, 2);
            const vehicles = createVehicles(fixture.changing, follower);
            const context = requireContext(fixture.graph, vehicles);
            expect(
                getLaneChangeFollowingTargetSpeed(follower, context),
            ).toBeLessThan(2);
            expect(plan(follower, vehicles, context).nextSpeed).toBeLessThan(2);
        },
    );

    it('applies the most restrictive leader from either lane', () => {
        const fixture = createFixture();
        const sourceLeader = createRuntime(
            fixture.source,
            'source-leader',
            12,
            0,
        );
        const targetLeader = createRuntime(
            fixture.target,
            'target-leader',
            11.5,
            0,
        );
        const sourceVehicles = createVehicles(fixture.changing, sourceLeader);
        const targetVehicles = createVehicles(fixture.changing, targetLeader);
        const bothVehicles = createVehicles(
            fixture.changing,
            sourceLeader,
            targetLeader,
        );
        const sourceSpeed = getLaneChangeFollowingTargetSpeed(
            fixture.changing,
            requireContext(fixture.graph, sourceVehicles),
        );
        const targetSpeed = getLaneChangeFollowingTargetSpeed(
            fixture.changing,
            requireContext(fixture.graph, targetVehicles),
        );
        const bothContext = requireContext(fixture.graph, bothVehicles);
        expect(
            getLaneChangeFollowingTargetSpeed(fixture.changing, bothContext),
        ).toBe(Math.min(sourceSpeed, targetSpeed));
        expect(
            plan(fixture.changing, bothVehicles, bothContext).nextSpeed,
        ).toBeLessThan(2);
    });

    it('prevents advancement into a stationary leader', () => {
        const fixture = createFixture();
        const leader = createRuntime(fixture.target, 'leader', 10.7, 0);
        const vehicles = createVehicles(fixture.changing, leader);
        const context = requireContext(fixture.graph, vehicles);
        expect(plan(fixture.changing, vehicles, context).travelDistance).toBe(
            0,
        );
    });

    it('does not brake a follower when the involved lane has ample clearance', () => {
        const fixture = createFixture();
        const follower = createRuntime(fixture.target, 'follower', 2, 2);
        const vehicles = createVehicles(fixture.changing, follower);
        const context = requireContext(fixture.graph, vehicles);
        expect(plan(follower, vehicles, context).nextSpeed).toBe(2);
        expect(plan(follower, vehicles, context).travelDistance).toBeCloseTo(
            0.04,
        );
    });

    it('uses footprint clearance without adding vehicle lengths a second time', () => {
        const fixture = createFixture();
        const follower = createRuntime(fixture.target, 'follower', 8.8, 2);
        const vehicles = createVehicles(fixture.changing, follower);
        const context = requireContext(fixture.graph, vehicles);
        const followerOccupancy =
            context.occupanciesByVehicle.get('follower')![0];
        const leader = context.occupantsByLane
            .get(fixture.target.id)!
            .find((item) => item.runtime.currentVehicle.id === 'changing')!;
        const remainingGap: number = Math.max(
            leader.sweptStartDistance -
                followerOccupancy.endDistance -
                getPreferredFollowingGap(follower.currentVehicle),
            0,
        );
        expect(
            getLaneChangeFollowingTargetSpeed(follower, context),
        ).toBeCloseTo(
            Math.min(
                follower.currentVehicle.desiredSpeed,
                Math.sqrt(
                    2 *
                        follower.currentVehicle.comfortableBrakingDeceleration *
                        remainingGap,
                ),
            ),
            10,
        );
        expect(leader.sweptStartDistance).toBeLessThan(
            leader.occupancy.startDistance,
        );
    });

    it('leaves unrelated lanes unchanged and ignores signaling as occupancy', () => {
        const fixture = createFixture('one-way-four-lane');
        const unrelated = createRuntime(fixture.other!, 'unrelated', 8, 2);
        const vehicles = createVehicles(fixture.changing, unrelated);
        const context = requireContext(fixture.graph, vehicles);
        expect(plan(unrelated, vehicles, context)).toEqual(
            plan(unrelated, vehicles, null),
        );
        fixture.changing.laneChange!.phase = 'signaling';
        expect(
            createLaneChangeFollowingContext(fixture.graph, vehicles, 0.02),
        ).toBeNull();
    });

    it('preserves ordinary source-lane following during signaling', () => {
        const fixture = createFixture();
        const follower = createRuntime(fixture.source, 'follower', 8.8, 2);
        fixture.changing.laneChange!.phase = 'signaling';
        fixture.changing.currentVehicle = {
            ...fixture.changing.currentVehicle,
            speed: 0,
        };
        const vehicles = createVehicles(fixture.changing, follower);
        expect(
            createLaneChangeFollowingContext(fixture.graph, vehicles, 0.02),
        ).toBeNull();
        const signaling = plan(follower, vehicles, null);
        fixture.changing.laneChange = null;
        expect(plan(follower, vehicles, null)).toEqual(signaling);
        expect(signaling.nextSpeed).toBeLessThan(2);
    });

    it.each([
        ['curved', 'forward'],
        ['curved', 'backward'],
    ] as const)(
        'uses projected intervals for a %s %s trimmed route',
        (scenario, direction) => {
            const fixture = createFixture(scenario, direction);
            const follower = createRuntime(
                fixture.target,
                'follower',
                8.8,
                2,
                5,
            );
            const vehicles = createVehicles(fixture.changing, follower);
            const context = requireContext(fixture.graph, vehicles);
            expect(
                context.occupanciesByVehicle.get(
                    follower.currentVehicle.id,
                )?.[0].centerDistance,
            ).toBeCloseTo(8.8, 5);
            expect(plan(follower, vehicles, context).nextSpeed).toBeLessThan(2);
        },
    );

    it('releases the source constraint after a completed maneuver', () => {
        const fixture = createFixture();
        const follower = createRuntime(fixture.source, 'follower', 8.8, 2);
        const vehicles = createVehicles(fixture.changing, follower);
        expect(
            getLaneChangeFollowingTargetSpeed(
                follower,
                requireContext(fixture.graph, vehicles),
            ),
        ).toBeLessThan(2);
        const completed = createRuntime(fixture.target, 'changing', 10, 2);
        const after = createVehicles(completed, follower);
        expect(
            createLaneChangeFollowingContext(fixture.graph, after, 0.02),
        ).toBeNull();
        expect(plan(follower, after, null).nextSpeed).toBe(2);
    });

    it('produces the same plans regardless of vehicle insertion order', () => {
        const fixture = createFixture();
        const source = createRuntime(fixture.source, 'source', 8, 2);
        const target = createRuntime(fixture.target, 'target', 8, 2);
        const first = createVehicles(fixture.changing, source, target);
        const second = createVehicles(target, source, fixture.changing);
        const firstContext = requireContext(fixture.graph, first);
        const secondContext = requireContext(fixture.graph, second);
        for (const runtime of [fixture.changing, source, target]) {
            expect(plan(runtime, first, firstContext)).toEqual(
                plan(runtime, second, secondContext),
            );
        }
        expect(planAll(first, firstContext)).toEqual(
            planAll(second, secondContext),
        );
    });

    it('does not recursively plan mutually overlapping lane changes', () => {
        const fixture = createFixture();
        const other: VehicleRuntime = {
            ...fixture.changing,
            currentVehicle: {
                ...fixture.changing.currentVehicle,
                id: 'other',
            },
            laneChange: {
                ...fixture.changing.laneChange!,
                sourceLaneId: fixture.target.id,
                targetLaneId: fixture.source.id,
                direction: 'right',
            },
        };
        const vehicles = createVehicles(fixture.changing, other);
        const context = requireContext(fixture.graph, vehicles);
        const plans = planAll(vehicles, context);
        expect(plans).toHaveLength(2);
        for (const [, result] of plans) {
            expect(result.travelDistance).toBe(0);
        }
    });

    it('blocks involved lanes when an occupancy projection is invalid', () => {
        const fixture = createFixture();
        const follower = createRuntime(fixture.source, 'follower', 8, 2);
        const invalidGraph: LaneGraph = {
            ...fixture.graph,
            lanes: fixture.graph.lanes.map((lane) =>
                lane.id === fixture.target.id
                    ? { ...lane, centerline: [] }
                    : lane,
            ),
        };
        const vehicles = createVehicles(fixture.changing, follower);
        const context = requireContext(invalidGraph, vehicles);
        expect(context.invalidVehicleIds.has('changing')).toBe(true);
        expect(plan(follower, vehicles, context)).toEqual({
            nextSpeed: 0,
            travelDistance: 0,
        });
    });

    it('does not treat an invalid ordinary target-lane occupant as an empty lane', () => {
        const fixture = createFixture('one-way-four-lane');
        const invalid = createRuntime(fixture.target, 'invalid', 12, 0);
        invalid.currentVehicle = {
            ...invalid.currentVehicle,
            width: Number.NaN,
        };
        const unrelated = createRuntime(fixture.other!, 'unrelated', 8, 2);
        const vehicles = createVehicles(fixture.changing, invalid, unrelated);
        const context = requireContext(fixture.graph, vehicles);
        expect(context.invalidVehicleIds.has('invalid')).toBe(true);
        expect(plan(fixture.changing, vehicles, context)).toEqual({
            nextSpeed: 0,
            travelDistance: 0,
        });
        expect(plan(unrelated, vehicles, context)).toEqual(
            plan(unrelated, vehicles, null),
        );
    });

    it('blocks the involved lanes when motion bounds cannot be established', () => {
        const fixture = createFixture();
        const leader = createRuntime(fixture.target, 'leader', 12, 1);
        leader.currentVehicle = {
            ...leader.currentVehicle,
            maximumAcceleration: Number.NaN,
        };
        const vehicles = createVehicles(fixture.changing, leader);
        const context = requireContext(fixture.graph, vehicles);
        expect(context.invalidVehicleIds.has('leader')).toBe(true);
        expect(plan(fixture.changing, vehicles, context)).toEqual({
            nextSpeed: 0,
            travelDistance: 0,
        });
    });
});

interface Fixture {
    readonly graph: LaneGraph;
    readonly source: Lane;
    readonly target: Lane;
    readonly other: Lane | undefined;
    readonly changing: VehicleRuntime;
}

function createFixture(
    scenario: 'straight' | 'curved' | 'one-way-four-lane' = 'straight',
    direction: 'forward' | 'backward' = 'forward',
): Fixture {
    const fixture = createLaneChangeFixture(scenario);
    const segmentId: string = fixture.graph.lanes[0].segmentId;
    const lanes = fixture.graph.lanes
        .filter(
            (lane) =>
                lane.segmentId === segmentId && lane.direction === direction,
        )
        .sort((first, second) => first.index - second.index);
    const source = lanes[0];
    const target = lanes[1];
    const sourceMetrics = createVehiclePathMetrics(source.centerline)!;
    const targetMetrics = createVehiclePathMetrics(target.centerline)!;
    const start = sampleVehiclePath(sourceMetrics, 9.5).position;
    const end = sampleVehiclePath(targetMetrics, 10.5).position;
    const metrics = createVehiclePathMetrics([start, end])!;
    const sample = sampleVehiclePath(metrics, metrics.length / 2);
    const changing = createRuntime(source, 'changing', 10, 2, 5);
    changing.currentVehicle = {
        ...changing.currentVehicle,
        position: sample.position,
        headingRadians: sample.headingRadians,
    };
    changing.laneChange = {
        sourceLaneId: source.id,
        targetLaneId: target.id,
        direction: 'left',
        phase: 'executing',
        metrics,
        progress: metrics.length / 2,
        signalRemainingSeconds: 0,
        sourceStartProgress: 5,
        sourceDistance: 1,
        continuation: { steps: [] },
        continuationPaths: [],
    };
    return { graph: fixture.graph, source, target, other: lanes[2], changing };
}

function createRuntime(
    lane: Lane,
    id: string,
    distance: number,
    speed: number,
    start: number = 0,
): VehicleRuntime {
    const full = createVehiclePathMetrics(lane.centerline)!;
    const points = createPathSection(lane.centerline, start, full.length)!;
    const metrics = createVehiclePathMetrics(points)!;
    const path: VehicleRoutePath = {
        metrics,
        step: { id: lane.id, kind: 'lane' },
    };
    const route: VehicleRoute = {
        start: { laneId: lane.id, distance: start },
        steps: [path.step],
    };
    const dynamics: VehicleDynamics = {
        comfortableBrakingDeceleration: 3.5,
        desiredSpeed: 2,
        length: 0.7,
        maximumAcceleration: 1.2,
        minimumFollowingGap: 0.2,
        normalDesiredSpeed: 2,
        reactionDelaySeconds: 0,
        width: 0.31,
    };
    return createVehicleRuntime(
        id,
        route,
        [path],
        dynamics,
        distance - start,
        speed,
        'hatchback',
    );
}

function createVehicles(
    ...runtimes: VehicleRuntime[]
): Map<string, VehicleRuntime> {
    return new Map(
        runtimes.map((runtime) => [runtime.currentVehicle.id, runtime]),
    );
}

function requireContext(
    graph: LaneGraph,
    vehicles: ReadonlyMap<string, VehicleRuntime>,
): LaneChangeFollowingContext {
    const context = createLaneChangeFollowingContext(graph, vehicles, 0.02);
    if (context === null) throw new Error('Expected an executing lane change.');
    return context;
}

function plan(
    runtime: VehicleRuntime,
    vehicles: ReadonlyMap<string, VehicleRuntime>,
    context: LaneChangeFollowingContext | null,
): VehicleStepPlan {
    return calculateVehicleStepPlan(
        runtime,
        createVehiclePathIndex(vehicles),
        0.02,
        new Map(),
        new Set(),
        new Map(),
        context,
    );
}

function planAll(
    vehicles: ReadonlyMap<string, VehicleRuntime>,
    context: LaneChangeFollowingContext,
): readonly [string, VehicleStepPlan][] {
    const plans = new Map<string, VehicleStepPlan>();
    for (const runtime of vehicles.values()) {
        calculateVehicleStepPlan(
            runtime,
            createVehiclePathIndex(vehicles),
            0.02,
            plans,
            new Set(),
            new Map(),
            context,
        );
    }
    return [...plans].sort(([first], [second]) => first.localeCompare(second));
}
