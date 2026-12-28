import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    createRoadNetwork,
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
} from '#/roads/network';
import {
    getDepotParkingSpaces,
    type RoadServiceDepot,
} from '#/roadService/depot';
import {
    createDepotEntrance,
    createDepotExit,
} from '#/roadService/depotAccess';
import { proposeDepotPlacement } from '#/roadService/depotPlacement';
import {
    ServiceDispatch,
    type ServiceDispatchMap,
} from '#/roadService/serviceDispatch';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findClosestLanePosition } from '#/traffic/lanes/laneInspection';
import { generateAutomaticSignalProgram } from '#/traffic/signals/trafficSignalProgram';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    createVehicleFootprint,
    isVehicleFootprintOverlapping,
} from '#/traffic/vehicles/vehicleFootprint';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';

const STEP: number = 1 / 30;
const CAR_ID: string = 'depot-1-service-car';

/** A ring of roads, so that the depot can be reached again. */
const RING: RoadNetwork = build([
    [
        { x: -12, z: 0 },
        { x: 12, z: 0 },
    ],
    [
        { x: 12, z: 0 },
        { x: 12, z: 16 },
    ],
    [
        { x: 12, z: 16 },
        { x: -12, z: 16 },
    ],
    [
        { x: -12, z: 16 },
        { x: -12, z: 0 },
    ],
]);

describe('depot access', () => {
    it.each([
        ['two-lane', 0],
        ['two-lane', 0.7],
        ['four-lane', 0],
    ] as const)(
        'connects a %s road rotated by %s with smooth paths',
        (profile, angle) => {
            const map = createMap(
                build(
                    [
                        [
                            {
                                x: -15 * Math.cos(angle),
                                z: -15 * Math.sin(angle),
                            },
                            {
                                x: 15 * Math.cos(angle),
                                z: 15 * Math.sin(angle),
                            },
                        ],
                    ],
                    profile,
                ),
                { x: -5 * Math.sin(angle), z: 5 * Math.cos(angle) },
            );
            const [depot] = map.depots;
            const exit = createDepotExit(
                map.network,
                map.graph,
                depot,
                'space-1',
            );
            const entrance = createDepotEntrance(
                map.network,
                map.graph,
                depot,
                'space-1',
            );
            const space = getDepotParkingSpaces(depot)[0].center;

            expect(exit?.turn).toBe('right');
            expect(entrance?.turn).toBe('right');
            expect(exit?.lane.laneId).toBe(entrance?.lane.laneId);
            // The outermost lane is on the side of the depot.
            expect(exit?.lane.laneId).toMatch(/:0$/);
            expect(distance(exit!.paths[0].points[0], space)).toBeCloseTo(0);
            expect(
                distance(entrance!.paths[1].points.at(-1)!, space),
            ).toBeCloseTo(0);
            for (const path of [...exit!.paths, ...entrance!.paths]) {
                expect(getLargestTurn(path.points)).toBeLessThan(0.45);
            }
        },
    );

    it('has no access without a road', () => {
        const map = createMap(RING);

        expect(
            createDepotExit(
                createRoadNetwork(),
                buildLaneGraph(createRoadNetwork()),
                map.depots[0],
                'space-1',
            ),
        ).toBeNull();
    });
});

describe('ServiceDispatch', () => {
    it('drives to a road point, stops there, and parks again', () => {
        const { dispatch, map, simulation } = start();
        const target: RoadPoint = { x: 0, z: 15.7 };
        const [space] = getDepotParkingSpaces(map.depots[0]);

        expect(dispatch.send(simulation, map, target)).toBe('accepted');
        const initial: Vehicle = getCar(simulation);
        expect(distance(initial.position!, space.center)).toBeCloseTo(0);
        expect(
            getAngle(initial.headingRadians, space.headingRadians),
        ).toBeCloseTo(0);

        runUntil(simulation, dispatch, 'arrived');
        expect(distance(getCar(simulation).position!, target)).toBeLessThan(
            0.4,
        );
        expect(simulation.getVehicleSignals().get(CAR_ID)?.hazardLights).toBe(
            true,
        );
        run(simulation, 10);
        expect(dispatch.update(simulation)?.status).toBe('arrived');

        expect(dispatch.recall(simulation, map)).toBe('accepted');
        runUntil(simulation, dispatch, 'parked');
        const parked: Vehicle = getCar(simulation);
        expect(distance(parked.position!, space.center)).toBeLessThan(0.03);
        expect(
            Math.abs(getAngle(parked.headingRadians, space.headingRadians)),
        ).toBeLessThan(0.05);

        run(simulation, 1);
        expect(simulation.getVehicle(CAR_ID)).toBeNull();
        expect(dispatch.update(simulation)).toBeNull();
        // Service trips are not ordinary traffic.
        expect(simulation.getCompletedVehicleCount()).toBe(0);
        expect(dispatch.send(simulation, map, target)).toBe('accepted');
    });

    it('moves without jumps and never overlaps the parked vehicles', () => {
        const { dispatch, map, simulation } = start();
        const neighbours = getDepotParkingSpaces(map.depots[0])
            .slice(1)
            .map(({ center, headingRadians }) => ({
                headingRadians,
                length: 1,
                position: center,
                width: 0.36,
            }));
        dispatch.send(simulation, map, { x: 0, z: 15.7 });
        let previous: Vehicle = getCar(simulation);
        let hasReturned: boolean = false;

        for (let step = 0; step < 200 / STEP; step += 1) {
            simulation.advance(STEP);
            const status = dispatch.update(simulation)?.status;
            if (status === undefined) break;
            if (status === 'arrived' && !hasReturned) {
                hasReturned = true;
                dispatch.recall(simulation, map);
            }
            const car: Vehicle = getCar(simulation);
            expect(distance(car.position!, previous.position!)).toBeLessThan(
                0.09,
            );
            expect(
                Math.abs(getAngle(car.headingRadians, previous.headingRadians)),
            ).toBeLessThan(0.25);
            const footprint = createVehicleFootprint(car)!;
            for (const neighbour of neighbours) {
                expect(
                    isVehicleFootprintOverlapping(footprint, neighbour),
                ).toBe(false);
            }
            previous = car;
        }
        expect(simulation.getVehicle(CAR_ID)).toBeNull();
    });

    it('gives way to traffic at the exit', () => {
        const { dispatch, map, simulation } = start();
        const exit = createDepotExit(
            map.network,
            map.graph,
            map.depots[0],
            'space-1',
        )!;
        dispatch.send(simulation, map, { x: 0, z: 15.7 });
        let waited: boolean = false;
        let nextId: number = 0;

        // A dense platoon passes the exit for 12 seconds.
        for (let step = 0; step < 60 / STEP; step += 1) {
            if (step * STEP < 12 && step % 24 === 0) {
                spawnOnLane(
                    simulation,
                    map.graph,
                    `car-${nextId}`,
                    exit.lane.laneId,
                );
                nextId += 1;
            }
            const speeds = getOthers(simulation).map(({ speed }) => speed);
            simulation.advance(STEP);
            const status = dispatch.update(simulation)?.status;
            waited ||= status === 'waiting-for-gap';
            expectNoOverlap(simulation);
            // Nobody has to brake hard for the merging car.
            getOthers(simulation).forEach(({ speed }, index) => {
                expect((speeds[index] ?? 0) - speed).toBeLessThan(3.6 * STEP);
            });
        }

        expect(waited).toBe(true);
        expect(['driving', 'arrived']).toContain(
            dispatch.update(simulation)?.status,
        );
    });

    it('enters a signalled junction only on green', () => {
        const map = createMap(
            build(
                [
                    [
                        { x: 12, z: 0 },
                        { x: 28, z: 0 },
                    ],
                ],
                'two-lane',
                RING,
            ),
        );
        const junction = map.network.nodes.find(
            ({ point }) => distance(point, { x: 12, z: 0 }) < 0.01,
        )!;
        const program = generateAutomaticSignalProgram(map.graph, junction.id);
        if (!program.success) throw new Error('Expected signals.');
        const dispatch = new ServiceDispatch();
        const simulation = new VehicleSimulation(map.graph, null, {
            trafficSignalControllers: [program.controller],
        });
        const phases = new Map(
            program.controller.phases.map((phase) => [phase.id, phase]),
        );
        let entries: number = 0;
        let hasWaited: boolean = false;
        let previousPathId: string | undefined;

        dispatch.send(simulation, map, { x: 11.7, z: 10 });
        for (let step = 0; step < 90 / STEP; step += 1) {
            const signal = simulation.getTrafficSignalSnapshot(junction.id)!;
            simulation.advance(STEP);
            const car: Vehicle = getCar(simulation);
            hasWaited ||= car.path?.kind === 'lane' && car.speed < 0.01;
            if (
                car.path?.kind === 'connection' &&
                car.path.id !== previousPathId
            ) {
                entries += 1;
                expect(signal.interval).toBe('green');
                expect(
                    phases.get(signal.phaseId)?.movementConnectionIds,
                ).toContain(car.path.id);
            }
            previousPathId = car.path?.id;
            if (dispatch.update(simulation)?.status === 'arrived') break;
        }

        expect(entries).toBe(1);
        expect(hasWaited).toBe(true);
        expect(dispatch.update(simulation)?.status).toBe('arrived');
    });

    it('keeps traffic behind it when it turns into the entrance', () => {
        const { dispatch, map, simulation } = start();
        dispatch.send(simulation, map, { x: 0, z: 15.7 });
        runUntil(simulation, dispatch, 'arrived');
        dispatch.recall(simulation, map);
        let hasFollower: boolean = false;

        for (let step = 0; step < 120 / STEP; step += 1) {
            const car: Vehicle | null = simulation.getVehicle(CAR_ID);
            if (car === null) break;
            const entrance = createDepotEntrance(
                map.network,
                map.graph,
                map.depots[0],
                'space-1',
            )!;
            if (
                !hasFollower &&
                car.path?.id === entrance.lane.laneId &&
                car.progress > 4
            ) {
                hasFollower = spawnOnLane(
                    simulation,
                    map.graph,
                    'follower',
                    entrance.lane.laneId,
                );
            }
            simulation.advance(STEP);
            expectNoOverlap(simulation);
        }

        expect(hasFollower).toBe(true);
        expect(simulation.getVehicle(CAR_ID)).toBeNull();
    });

    it('stops with the simulation and continues after a pause', () => {
        const { dispatch, map, simulation } = start();
        dispatch.send(simulation, map, { x: 0, z: 15.7 });
        run(simulation, 1.5);
        simulation.pause();
        const paused: Vehicle = getCar(simulation);
        run(simulation, 5);
        expect(getCar(simulation).position).toEqual(paused.position);

        simulation.resume();
        run(simulation, 1);
        expect(
            distance(getCar(simulation).position!, paused.position!),
        ).toBeGreaterThan(0.3);
    });

    it('stays parked without a road or a route', () => {
        const separate: RoadNetwork = build(
            [
                [
                    { x: -40, z: -30 },
                    { x: -20, z: -30 },
                ],
            ],
            'two-lane',
            RING,
        );
        const { dispatch, map, simulation } = start(separate);

        expect(dispatch.send(simulation, map, { x: 0, z: 8 })).toBe('no-road');
        expect(dispatch.send(simulation, map, { x: -30, z: -30 })).toBe(
            'no-route',
        );
        expect(simulation.getVehicles()).toHaveLength(0);
        expect(dispatch.update(simulation)).toBeNull();
        expect(dispatch.recall(simulation, map)).toBe('no-route');
    });

    it('waits on the road until a way back exists', () => {
        const open: RoadNetwork = build([
            [
                { x: -12, z: 0 },
                { x: 12, z: 0 },
            ],
            [
                { x: 12, z: 0 },
                { x: 12, z: 16 },
            ],
        ]);
        const { dispatch, map, simulation } = start(open);
        dispatch.send(simulation, map, { x: 11.7, z: 10 });
        runUntil(simulation, dispatch, 'arrived');
        const position = getCar(simulation).position;

        expect(dispatch.recall(simulation, map)).toBe('no-route');
        run(simulation, 5);
        expect(dispatch.update(simulation)?.status).toBe('waiting-for-route');
        expect(getCar(simulation).position).toEqual(position);

        const closed: RoadNetwork = build(
            [
                [
                    { x: 12, z: 16 },
                    { x: -12, z: 16 },
                ],
                [
                    { x: -12, z: 16 },
                    { x: -12, z: 0 },
                ],
            ],
            'two-lane',
            open,
        );
        const nextMap: ServiceDispatchMap = {
            ...map,
            graph: buildLaneGraph(closed),
            network: closed,
        };
        const next = simulation.reconcileLaneGraph(nextMap.graph, {});
        dispatch.updateMap(next, nextMap);
        runUntil(next, dispatch, 'parked');
    });

    it('waits beside a removed road and backs up to its space', () => {
        const { dispatch, map, simulation } = start();
        dispatch.send(simulation, map, { x: 0, z: 15.7 });
        run(simulation, 1);
        const segment = map.network.segments[0];
        const exit = createDepotExit(
            map.network,
            map.graph,
            map.depots[0],
            'space-1',
        )!;
        const removal = removeRoadSection(
            map.network,
            segment.id,
            exit.paths[0].points.at(-1)!,
        );
        if (!removal.success) throw new Error('Expected a removal.');
        const { network } = removal;
        const nextMap = { ...map, graph: buildLaneGraph(network), network };
        const next = simulation.reconcileLaneGraph(nextMap.graph, {});
        dispatch.updateMap(next, nextMap);

        runUntil(next, dispatch, 'waiting-for-route');
        const waiting: Vehicle = getCar(next);
        run(next, 5);
        expect(getCar(next).position).toEqual(waiting.position);

        expect(dispatch.recall(next, nextMap)).toBe('accepted');
        runUntil(next, dispatch, 'parked');
        expect(
            distance(
                getCar(next).position!,
                getDepotParkingSpaces(map.depots[0])[0].center,
            ),
        ).toBeLessThan(0.03);
    });

    it('removes the car together with its depot', () => {
        const { dispatch, map, simulation } = start();
        dispatch.send(simulation, map, { x: 0, z: 15.7 });
        run(simulation, 5);
        dispatch.updateMap(simulation, { ...map, depots: [] });

        expect(simulation.getVehicle(CAR_ID)).toBeNull();
        expect(dispatch.update(simulation)).toBeNull();
    });
});

function start(network: RoadNetwork = RING): {
    readonly dispatch: ServiceDispatch;
    readonly map: ServiceDispatchMap;
    readonly simulation: VehicleSimulation;
} {
    const map: ServiceDispatchMap = createMap(network);

    return {
        dispatch: new ServiceDispatch(),
        map,
        simulation: new VehicleSimulation(map.graph),
    };
}

function createMap(
    network: RoadNetwork,
    point: RoadPoint = { x: 0, z: 5 },
): ServiceDispatchMap {
    const { depot, error } = proposeDepotPlacement(
        network,
        [],
        point,
        0,
        50,
        'depot-1',
    );
    expect(error).toBeNull();
    const depots: readonly RoadServiceDepot[] = [depot];

    return { depots, graph: buildLaneGraph(network), network };
}

function build(
    roads: readonly (readonly [RoadPoint, RoadPoint])[],
    profile: RoadProfile = 'two-lane',
    initial: RoadNetwork = createRoadNetwork(),
): RoadNetwork {
    let network: RoadNetwork = initial;
    for (const [from, to] of roads) {
        const [startId, endId] = [from, to].map(
            (end) =>
                network.nodes.find(({ point }) => distance(point, end) < 0.01)
                    ?.id ?? null,
        );
        const result = insertRoadSegment(
            network,
            startId,
            from,
            endId,
            to,
            profile,
        );
        if (!result.success) throw new Error('Expected a road.');
        network = result.network;
    }

    return network;
}

function run(simulation: VehicleSimulation, seconds: number): void {
    for (let step = 0; step < seconds / STEP; step += 1) {
        simulation.advance(STEP);
    }
}

function runUntil(
    simulation: VehicleSimulation,
    dispatch: ServiceDispatch,
    status: string,
): void {
    for (let step = 0; step < 150 / STEP; step += 1) {
        if (dispatch.update(simulation)?.status === status) return;
        simulation.advance(STEP);
    }
    throw new Error(
        `Expected ${status}, got ${dispatch.update(simulation)?.status}.`,
    );
}

function spawnOnLane(
    simulation: VehicleSimulation,
    graph: LaneGraph,
    id: string,
    laneId: string,
): boolean {
    const target = findClosestLanePosition(graph.lanes, { x: 0, z: 15.7 })!;
    const result = findShortestRoute(graph, { distance: 0, laneId }, target);
    if (!result.success) throw new Error('Expected a route.');

    return (
        simulation.spawn(
            id,
            createVehicleRouteSnapshot(result.route),
            0.6,
            2,
        ) !== null
    );
}

function getCar(simulation: VehicleSimulation): Vehicle {
    return simulation.getVehicle(CAR_ID)!;
}

function getOthers(simulation: VehicleSimulation): readonly Vehicle[] {
    return simulation.getVehicles().filter(({ id }) => id !== CAR_ID);
}

function expectNoOverlap(simulation: VehicleSimulation): void {
    const footprints = simulation
        .getVehicles()
        .map((vehicle) => createVehicleFootprint(vehicle)!);
    footprints.forEach((first, index) => {
        for (const second of footprints.slice(index + 1)) {
            expect(isVehicleFootprintOverlapping(first, second)).toBe(false);
        }
    });
}

function distance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}

function getAngle(first: number, second: number): number {
    return Math.atan2(Math.sin(first - second), Math.cos(first - second));
}

/** Returns the largest change of direction between two path segments. */
function getLargestTurn(points: readonly RoadPoint[]): number {
    const headings: readonly number[] = points
        .slice(1)
        .flatMap((point, index) =>
            distance(point, points[index]) < 0.001
                ? []
                : [
                      Math.atan2(
                          point.z - points[index].z,
                          point.x - points[index].x,
                      ),
                  ],
        );

    return Math.max(
        ...headings
            .slice(1)
            .map((heading, index) =>
                Math.abs(getAngle(heading, headings[index])),
            ),
    );
}
