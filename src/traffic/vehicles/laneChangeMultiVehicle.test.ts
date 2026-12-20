import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    createVehicleFootprint,
    isVehicleFootprintOverlapping,
} from '#/traffic/vehicles/vehicleFootprint';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

const STEP_SECONDS = 0.05;
const DISTANCE = 6;

describe('multi-vehicle lane change opt-in', () => {
    it('keeps the single-vehicle restriction by default', () => {
        const traffic = createTraffic({ multiVehicle: false });
        traffic.spawn('ego', 0, 20);
        traffic.spawn('other', 0, 40);
        expect(
            traffic.simulation.requestLaneChange('ego', 'left', DISTANCE),
        ).toEqual({
            success: false,
            reason: 'single-vehicle-required',
        });
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
    });

    it('requires the experimental lane-change layout', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane');
        expect(
            () =>
                new VehicleSimulation(fixture.graph, null, {
                    experimentalMultiVehicleLaneChanges: true,
                }),
        ).toThrow('require experimentalLaneChangeLayout');
    });

    it('does not enable lane changes without the layout', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane');
        const simulation = new VehicleSimulation(fixture.graph);
        simulation.spawn('ego', fixture.route);
        expect(simulation.requestLaneChange('ego', 'left', DISTANCE)).toEqual({
            success: false,
            reason: 'disabled',
        });
    });

    it('reports unknown vehicles', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        expect(
            traffic.simulation.requestLaneChange('missing', 'left', DISTANCE),
        ).toEqual({
            success: false,
            reason: 'unknown-vehicle',
        });
    });

    it('allows disjoint route spawns and rejects routes using reserved lanes', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        traffic.spawn('other', 2, 40);
        expect(request(traffic, 'ego')).toEqual({ success: true });
        const reservedLaneRoute = findRoute(traffic, 1, 60);
        const disjointLaneRoute = findRoute(traffic, 3, 60);
        expect(
            new AutomaticTrafficGenerator(traffic.graph).trySpawnRoute(
                'blocked-late',
                reservedLaneRoute,
                traffic.simulation,
            ).reason,
        ).toBe('spawn-blocked');
        expect(
            new AutomaticTrafficGenerator(traffic.graph).trySpawnRoute(
                'disjoint-late',
                disjointLaneRoute,
                traffic.simulation,
            ).reason,
        ).toBe('spawned');
        const reconciled: VehicleSimulation =
            traffic.simulation.reconcileLaneGraph(traffic.graph, {});
        expect(reconciled.getVehicle('ego')?.position).toEqual(
            traffic.simulation.getVehicle('ego')?.position,
        );
        expect(reconciled.getLaneChange('ego')).toBeNull();
        expect(reconciled.getLaneChangeReservations()).toEqual([]);
        expect(reconciled.getVehicleRoute('ego')?.destination).toEqual(
            traffic.simulation.getVehicleRoute('ego')?.destination,
        );
    });

    it('allows a previously blocked route after the maneuver is removed', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        expect(request(traffic, 'ego')).toEqual({ success: true });
        const reservedLaneRoute = findRoute(traffic, 1, 60);

        expect(
            traffic.simulation.spawn('blocked-late', reservedLaneRoute),
        ).toBeNull();

        traffic.simulation.reset('ego');

        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        expect(
            traffic.simulation.spawn('after-removal', reservedLaneRoute),
        ).not.toBeNull();
    });

    it('allows a previously blocked route after the maneuver completes', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        expect(request(traffic, 'ego')).toEqual({ success: true });
        const reservedLaneRoute = findRoute(traffic, 1, 60);

        expect(
            traffic.simulation.spawn('blocked-late', reservedLaneRoute),
        ).toBeNull();

        runUntilIdle(traffic, 'ego');

        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        expect(
            traffic.simulation.spawn('after-completion', reservedLaneRoute),
        ).not.toBeNull();
    });
});

describe('lane change scenarios with surrounding traffic', () => {
    it('completes a safe maneuver while every vehicle keeps moving apart', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        traffic.spawn('lead', 0, 40);
        traffic.spawn('back', 0, 5);
        traffic.spawn('ahead', 1, 50);
        traffic.spawn('behind', 1, 2);
        const start = traffic.positions();

        expect(request(traffic, 'ego')).toEqual({ success: true });
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([
            reservation('ego', traffic, 0, 1, 'signaling'),
        ]);
        runUntilIdle(traffic, 'ego');

        expect(traffic.simulation.getLaneChangeRejection('ego')).toBeNull();
        expect(traffic.simulation.getVehicle('ego')?.path?.id).toBe(
            traffic.lanes[1].id,
        );
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        traffic.expectAllMoved(start, 2);
    });

    it('rejects a request beside an occupied target lane position', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        traffic.spawn('beside', 1, 20);
        expect(request(traffic, 'ego')).toEqual({
            success: false,
            reason: 'unsafe-target-leader',
        });
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        expect(traffic.simulation.getLaneChange('ego')).toBeNull();
        expect(
            traffic.simulation.getVehicleSignals().get('ego')?.turnSignal,
        ).not.toBe('left');
    });

    it('rejects a request in front of a fast approaching target follower', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        traffic.spawn('fast', 1, 10, 4);
        expect(request(traffic, 'ego')).toEqual({
            success: false,
            reason: 'unsafe-target-follower',
        });
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
    });

    it('rejects a request close behind a slow leader and accepts it with room', () => {
        const close = createTraffic();
        close.spawn('ego', 0, 20);
        close.spawn('slow', 0, 24, 0.5);
        expect(request(close, 'ego')).toEqual({
            success: false,
            reason: 'unsafe-source-leader',
        });
        expect(close.simulation.getLaneChangeReservations()).toEqual([]);

        const roomy = createTraffic();
        roomy.spawn('ego', 0, 20);
        roomy.spawn('slow', 0, 30, 0.5);
        const start = roomy.positions();
        expect(request(roomy, 'ego')).toEqual({ success: true });
        runUntilIdle(roomy, 'ego');
        expect(roomy.simulation.getVehicle('ego')?.path?.id).toBe(
            roomy.lanes[1].id,
        );
        roomy.expectAllMoved(start, 1);
    });

    it('releases the reservation when the gap becomes unsafe during signaling', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        traffic.spawn('follower', 1, 12, 3);
        const start = traffic.positions();

        expect(request(traffic, 'ego')).toEqual({ success: true });
        expect(traffic.simulation.getLaneChange('ego')?.phase).toBe(
            'signaling',
        );
        expect(traffic.simulation.getLaneChangeReservations()).toHaveLength(1);
        runUntilIdle(traffic, 'ego');
        for (let step = 0; step < 20; step += 1) traffic.step();

        expect(traffic.simulation.getLaneChangeRejection('ego')).toBe(
            'unsafe-target-follower',
        );
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        expect(traffic.simulation.getVehicle('ego')?.path?.id).toBe(
            traffic.lanes[0].id,
        );
        expect(
            traffic.simulation.getVehicleSignals().get('ego')?.turnSignal,
        ).not.toBe('left');
        traffic.expectAllMoved(start, 1);
    });

    it('keeps the reservation through execution until the maneuver completes', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        traffic.spawn('other', 2, 40);
        expect(request(traffic, 'ego')).toEqual({ success: true });

        let sawExecuting = false;
        for (let step = 0; step < 400; step += 1) {
            if (traffic.simulation.getLaneChange('ego') === null) break;
            traffic.step();
            const maneuver = traffic.simulation.getLaneChange('ego');
            if (maneuver === null) break;
            if (maneuver.phase === 'executing') sawExecuting = true;
            expect(traffic.simulation.getLaneChangeReservations()).toEqual([
                reservation('ego', traffic, 0, 1, maneuver.phase),
            ]);
        }
        expect(sawExecuting).toBe(true);
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
    });
});

describe('competing and independent maneuvers', () => {
    it('rejects a conflicting request that shares a lane', () => {
        const traffic = createTraffic();
        traffic.spawn('first', 0, 20);
        traffic.spawn('second', 1, 40);
        expect(request(traffic, 'first')).toEqual({ success: true });

        expect(request(traffic, 'second')).toEqual({
            success: false,
            reason: 'lane-reserved',
        });
        expect(request(traffic, 'second', 'right')).toEqual({
            success: false,
            reason: 'lane-reserved',
        });
        expect(traffic.simulation.getLaneChange('second')).toBeNull();
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([
            reservation('first', traffic, 0, 1, 'signaling'),
        ]);
        runUntilIdle(traffic, 'first');
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
    });

    it('lets the first request win regardless of vehicle insertion order', () => {
        const outcomes: string[] = [];
        for (const insertion of [
            ['a', 'b'],
            ['b', 'a'],
        ] as const) {
            for (const requestOrder of [
                ['a', 'b'],
                ['b', 'a'],
            ] as const) {
                const traffic = createTraffic();
                const lanes = { a: 0, b: 1 } as const;
                const distances = { a: 20, b: 40 } as const;
                for (const id of insertion) {
                    traffic.spawn(id, lanes[id], distances[id]);
                }
                const results = requestOrder.map((id) => [
                    id,
                    request(traffic, id),
                ]);
                outcomes.push(
                    JSON.stringify([
                        requestOrder.join(''),
                        results,
                        traffic.simulation.getLaneChangeReservations(),
                    ]),
                );
            }
        }
        // Each request order has one winner; insertion order does not matter.
        expect(outcomes[0]).toBe(outcomes[2]);
        expect(outcomes[1]).toBe(outcomes[3]);
        expect(outcomes[0]).not.toBe(outcomes[1]);
        expect(outcomes[0]).toContain('"lane-reserved"');
        expect(outcomes[1]).toContain('"lane-reserved"');
    });

    it('accepts and executes non-conflicting maneuvers together', () => {
        const traffic = createTraffic();
        traffic.spawn('first', 0, 20);
        traffic.spawn('second', 2, 22);
        const start = traffic.positions();

        expect(request(traffic, 'first')).toEqual({ success: true });
        expect(request(traffic, 'second')).toEqual({ success: true });
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([
            reservation('first', traffic, 0, 1, 'signaling'),
            reservation('second', traffic, 2, 3, 'signaling'),
        ]);
        let simultaneous = false;
        for (let step = 0; step < 400; step += 1) {
            if (
                traffic.simulation.getLaneChange('first') === null &&
                traffic.simulation.getLaneChange('second') === null
            ) {
                break;
            }
            traffic.step();
            simultaneous ||=
                traffic.simulation.getLaneChange('first')?.phase ===
                    'executing' &&
                traffic.simulation.getLaneChange('second')?.phase ===
                    'executing';
        }

        expect(simultaneous).toBe(true);
        expect(traffic.simulation.getVehicle('first')?.path?.id).toBe(
            traffic.lanes[1].id,
        );
        expect(traffic.simulation.getVehicle('second')?.path?.id).toBe(
            traffic.lanes[3].id,
        );
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        traffic.expectAllMoved(start, 2);
    });

    it('allows repeated maneuvers after each reservation is released', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        traffic.spawn('other', 2, 50);
        for (const [direction, laneIndex] of [
            ['left', 1],
            ['left', 2],
            ['right', 1],
        ] as const) {
            expect(request(traffic, 'ego', direction)).toEqual({
                success: true,
            });
            runUntilIdle(traffic, 'ego');
            expect(traffic.simulation.getLaneChangeRejection('ego')).toBeNull();
            expect(traffic.simulation.getVehicle('ego')?.path?.id).toBe(
                traffic.lanes[laneIndex].id,
            );
            expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        }
    });

    it('lets a competing request proceed after the first maneuver completes', () => {
        const traffic = createTraffic();
        traffic.spawn('first', 0, 20);
        traffic.spawn('second', 1, 40);
        expect(request(traffic, 'first')).toEqual({ success: true });
        expect(request(traffic, 'second').success).toBe(false);
        runUntilIdle(traffic, 'first');
        expect(request(traffic, 'second')).toEqual({ success: true });
        runUntilIdle(traffic, 'second');
        expect(traffic.simulation.getVehicle('second')?.path?.id).toBe(
            traffic.lanes[2].id,
        );
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
    });
});

describe('reservation release', () => {
    it('releases on cancellation', () => {
        const traffic = createTraffic();
        traffic.spawn('first', 0, 20);
        traffic.spawn('second', 1, 40);
        expect(request(traffic, 'first')).toEqual({ success: true });
        traffic.step();
        expect(traffic.simulation.cancelLaneChange('first')).toBe(true);
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        expect(request(traffic, 'second')).toEqual({ success: true });
    });

    it('does not cancel an executing maneuver and keeps its reservation', () => {
        const traffic = createTraffic();
        traffic.spawn('first', 0, 20);
        expect(request(traffic, 'first')).toEqual({ success: true });
        while (
            traffic.simulation.getLaneChange('first')?.phase !== 'executing'
        ) {
            traffic.step();
        }
        expect(traffic.simulation.cancelLaneChange('first')).toBe(false);
        expect(traffic.simulation.getLaneChangeReservations()).toHaveLength(1);
        runUntilIdle(traffic, 'first');
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
    });

    it('releases when an automatic detour replaces the route during signaling', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        expect(request(traffic, 'ego')).toEqual({ success: true });
        const method = Reflect.get(
            traffic.simulation,
            'tryRerouteWaitingVehicle',
        );
        (method as (runtime: VehicleRuntime) => void).call(
            traffic.simulation,
            traffic.runtime('ego'),
        );
        expect(traffic.simulation.getLaneChangeRejection('ego')).toBe(
            'route-changed',
        );
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
    });

    it('releases when the vehicle is removed', () => {
        const traffic = createTraffic();
        traffic.spawn('first', 0, 20);
        traffic.spawn('second', 1, 40);
        expect(request(traffic, 'first')).toEqual({ success: true });
        traffic.simulation.reset('first');
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        expect(request(traffic, 'second')).toEqual({ success: true });
    });

    it('leaves no reservation when the vehicle later completes its route', () => {
        const traffic = createTraffic();
        traffic.spawn('ego', 0, 20);
        expect(request(traffic, 'ego')).toEqual({ success: true });
        runUntilIdle(traffic, 'ego');
        for (
            let step = 0;
            step < 6000 && traffic.simulation.getCompletedVehicleCount() === 0;
            step += 1
        ) {
            traffic.step();
        }
        expect(traffic.simulation.getCompletedVehicleCount()).toBe(1);
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
    });

    it('releases everything on reset and allows new maneuvers', () => {
        const traffic = createTraffic();
        traffic.spawn('first', 0, 20);
        traffic.spawn('second', 2, 22);
        expect(request(traffic, 'first')).toEqual({ success: true });
        expect(request(traffic, 'second')).toEqual({ success: true });
        traffic.simulation.reset();
        expect(traffic.simulation.getLaneChangeReservations()).toEqual([]);
        expect(traffic.simulation.getLaneChange('first')).toBeNull();

        traffic.spawn('first', 0, 20);
        traffic.spawn('second', 1, 40);
        expect(request(traffic, 'first')).toEqual({ success: true });
        expect(request(traffic, 'second')).toEqual({
            success: false,
            reason: 'lane-reserved',
        });
    });

    it('does not carry reservations between identical runs', () => {
        const states: string[] = [];
        for (let run = 0; run < 2; run += 1) {
            const traffic = createTraffic();
            traffic.spawn('first', 0, 20);
            traffic.spawn('second', 2, 22);
            request(traffic, 'first');
            request(traffic, 'second');
            for (let step = 0; step < 30; step += 1) traffic.step();
            states.push(
                JSON.stringify([
                    traffic.simulation.getVehicles(),
                    traffic.simulation.getLaneChangeReservations(),
                ]),
            );
        }
        expect(states[0]).toBe(states[1]);
    });
});

interface Traffic {
    readonly simulation: VehicleSimulation;
    readonly graph: ReturnType<typeof createLaneChangeFixture>['graph'];
    readonly lanes: ReturnType<
        typeof createLaneChangeFixture
    >['graph']['lanes'];
    readonly destination: RoutingLanePosition;
    spawn(
        id: string,
        laneIndex: number,
        distance: number,
        speed?: number,
    ): void;
    step(): void;
    runtime(id: string): VehicleRuntime;
    positions(): ReadonlyMap<string, { x: number; z: number }>;
    expectAllMoved(
        start: ReadonlyMap<string, { x: number; z: number }>,
        minimumDistance: number,
    ): void;
}

function createTraffic(
    options: { readonly multiVehicle?: boolean } = {},
): Traffic {
    const fixture = createLaneChangeFixture('one-way-four-lane');
    const segmentId = fixture.graph.lanes[0].segmentId;
    const lanes = fixture.graph.lanes
        .filter(
            (lane) =>
                lane.segmentId === segmentId && lane.direction === 'forward',
        )
        .sort((first, second) => first.index - second.index);
    const destination = fixture.route.destination;
    if (destination === undefined) {
        throw new Error('The fixture requires a destination.');
    }
    const simulation = new VehicleSimulation(fixture.graph, null, {
        experimentalLaneChangeLayout: fixture.layout,
        experimentalLaneChangeMarkings: fixture.markingSnapshot,
        experimentalMultiVehicleLaneChanges: options.multiVehicle ?? true,
        fixedStepSeconds: STEP_SECONDS,
        speed: 2,
    });
    const traffic: Traffic = {
        simulation,
        graph: fixture.graph,
        lanes,
        destination,
        spawn(id, laneIndex, distance, speed = 2) {
            const route = findRoute(traffic, laneIndex, distance);
            expect(simulation.spawn(id, route, 0, speed, speed)).not.toBeNull();
        },
        step() {
            simulation.advance(STEP_SECONDS);
            expectNoFootprintOverlap(simulation);
        },
        runtime(id) {
            const vehicles = Reflect.get(simulation, 'vehicles') as Map<
                string,
                VehicleRuntime
            >;
            const runtime = vehicles.get(id);
            if (runtime === undefined) throw new Error(`Unknown vehicle ${id}`);
            return runtime;
        },
        positions() {
            return new Map(
                simulation
                    .getVehicles()
                    .map((vehicle) => [vehicle.id, { ...vehicle.position! }]),
            );
        },
        expectAllMoved(start, minimumDistance) {
            for (const vehicle of simulation.getVehicles()) {
                const origin = start.get(vehicle.id)!;
                expect(
                    Math.hypot(
                        vehicle.position!.x - origin.x,
                        vehicle.position!.z - origin.z,
                    ),
                ).toBeGreaterThan(minimumDistance);
                expect(vehicle.movementState).toBe('running');
            }
        },
    };
    return traffic;
}

function findRoute(traffic: Traffic, laneIndex: number, distance: number) {
    const found = findShortestRoute(
        traffic.graph,
        { laneId: traffic.lanes[laneIndex].id, distance },
        traffic.destination,
    );
    if (!found.success) throw new Error('The fixture has no route.');
    return found.route;
}

function request(
    traffic: Traffic,
    vehicleId: string,
    direction: 'left' | 'right' = 'left',
) {
    return traffic.simulation.requestLaneChange(vehicleId, direction, DISTANCE);
}

function reservation(
    vehicleId: string,
    traffic: Traffic,
    sourceIndex: number,
    targetIndex: number,
    phase: 'signaling' | 'executing',
) {
    return {
        vehicleId,
        laneIds: [traffic.lanes[sourceIndex].id, traffic.lanes[targetIndex].id],
        phase,
    };
}

function runUntilIdle(traffic: Traffic, vehicleId: string): void {
    for (let step = 0; step < 400; step += 1) {
        if (traffic.simulation.getLaneChange(vehicleId) === null) return;
        traffic.step();
    }
    throw new Error('The maneuver did not finish.');
}

function expectNoFootprintOverlap(simulation: VehicleSimulation): void {
    const vehicles = simulation.getVehicles();
    for (let first = 0; first < vehicles.length; first += 1) {
        for (let second = first + 1; second < vehicles.length; second += 1) {
            const firstFootprint = createVehicleFootprint(vehicles[first]);
            const secondFootprint = createVehicleFootprint(vehicles[second]);
            if (firstFootprint === null || secondFootprint === null) continue;
            expect(
                isVehicleFootprintOverlapping(firstFootprint, secondFootprint),
                `${vehicles[first].id} overlaps ${vehicles[second].id}`,
            ).toBe(false);
        }
    }
}
