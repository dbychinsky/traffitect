import { describe, expect, it } from 'vitest';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import { NEW_TOWN } from '#/gameplay/newTown';
import { resolveAddresses } from '#/scenery/addresses';
import { resolveEmergencyVehicles } from '#/scenery/emergencyVehicles';
import { resolveParkingPlaces, type ParkingPose } from '#/scenery/parking';
import { EmergencyDispatch } from '#/traffic/emergency/emergencyDispatch';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { getParkingMotionPose } from '#/traffic/parking/parkingMotion';
import {
    canStartSiteMotion,
    getArrivalDelay,
    type RoadTraffic,
    type SiteBody,
} from '#/traffic/parking/siteTraffic';
import type { DisplayedVehicle } from '#/traffic/parking/townTraffic';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { ScenarioTrafficDemandSession } from '#/traffic/vehicles/scenarioTrafficDemandSession';
import {
    getVehicleFootprintPenetrationDepth,
    isVehicleFootprintOverlapping,
} from '#/traffic/vehicles/vehicleFootprint';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { getVehicleTypeDefinition } from '#/traffic/vehicles/vehicleTypes';

const STEP_SECONDS: number = 1 / 30;
/** Rounded corners make a smaller overlap of the rectangles invisible. */
const TOLERANCE: number = 0.03;

describe('canStartSiteMotion', () => {
    it('refuses a way that another vehicle uses at the same time', () => {
        const candidate = createBody('a', [0, 0], [4, 0]);

        expect(canStart(candidate, createBody('b', [4, 0], [0, 0]))).toBe(
            false,
        );
        expect(canStart(candidate, createBody('b', [0, 1], [4, 1]))).toBe(true);
    });

    it('allows a way that is free again when the vehicle arrives', () => {
        const candidate = createBody('a', [0, 0], [6, 0]);
        const crossing = createBody('b', [5, 0], [5, 4]);

        expect(canStart(candidate, crossing)).toBe(true);
        expect(canStart(candidate, { ...crossing, startsIn: 6 })).toBe(false);
    });

    it('lets only vehicles in their spaces wait for waiting ones', () => {
        const candidate = createBody('a', [0, 0], [4, 0]);
        const waiting = { ...createBody('b', [4, 0], [0, 0]), isWaiting: true };

        expect(canStart(candidate, waiting)).toBe(true);
        expect(
            canStartSiteMotion(
                candidate,
                { bodies: [waiting], road: createRoad([]) },
                { yieldsToWaiting: true },
            ),
        ).toBe(false);
    });

    it('keeps the road free for a vehicle that turns a little late', () => {
        const lanePose = { headingRadians: 0, position: { x: 0, z: 2 } };
        const candidate = createBody('a', [0, -2], [0, 2]);
        const late: SiteBody = { ...candidate, startsIn: 0.2 };
        const canCross = (body: SiteBody, x: number): boolean =>
            canStartSiteMotion(
                body,
                { bodies: [], road: createRoad([createRoadVehicle(x, 2)]) },
                { lanePose },
            );
        const distances: readonly number[] = Array.from(
            { length: 110 },
            (_, index) => -1 - index / 10,
        );
        const nearest = (body: SiteBody): number =>
            distances.find((x) => canCross(body, x)) ?? -Infinity;

        // The gap is refused before a small delay would make it too short.
        const vehicle = createRoadVehicle(nearest(candidate), 2);
        const isTouched = distances.some((_, index) => {
            const time: number = index / 10;
            const pose = getParkingMotionPose(
                { ...late.motion, startedAt: 0.2 },
                time,
                false,
            );
            const { length, width } = getVehicleTypeDefinition(late.typeId);

            return isVehicleFootprintOverlapping(
                { ...pose, length, width },
                {
                    headingRadians: 0,
                    length: vehicle.length,
                    position: {
                        x: (vehicle.position?.x ?? 0) + vehicle.speed * time,
                        z: vehicle.position?.z ?? 0,
                    },
                    width: vehicle.width,
                },
            );
        });

        expect(nearest(candidate)).toBeGreaterThan(-Infinity);
        expect(isTouched).toBe(false);
    });

    it('keeps the way across the road free for traffic', () => {
        const candidate = createBody('a', [0, -2], [0, 2]);
        const canCross = (x: number, speed: number): boolean =>
            canStartSiteMotion(
                candidate,
                {
                    bodies: [],
                    road: createRoad([createRoadVehicle(x, speed)]),
                },
                { lanePose: { headingRadians: 0, position: { x: 0, z: 2 } } },
            );

        expect(canCross(-4, 2)).toBe(false);
        expect(canCross(-4, 0)).toBe(true);
        expect(canCross(2, 2)).toBe(true);
    });

    it('checks a following road vehicle before a departure joins its lane', () => {
        const candidate = createBody('a', [0, 1], [0, 0]);
        const road = createRoad([createRoadVehicle(-1, 1)]);
        const lanePose = { headingRadians: 0, position: { x: 0, z: 0 } };

        expect(
            canStartSiteMotion(candidate, { bodies: [], road }, { lanePose }),
        ).toBe(false);
        expect(
            canStartSiteMotion(
                { ...candidate, isArriving: true },
                { bodies: [], road },
                { lanePose },
            ),
        ).toBe(true);
    });
});

describe('arrivals', () => {
    it('stops at the end of the route until the way is free', () => {
        const graph = buildLaneGraph(NEW_TOWN.initialNetwork);
        const laneId: string = 'main-2:forward:0';
        const simulation = new VehicleSimulation(graph);
        const spawn = (id: string, distance: number): void => {
            const result = findShortestRoute(
                graph,
                { distance, laneId },
                { distance: 30, laneId },
            );
            if (!result.success) throw new Error('Expected a route.');
            simulation.spawn(id, result.route, 0, 0, undefined, 'sedan', {
                arrivalSpeed: 0.9,
                waitsForArrival: id === 'first',
            });
        };
        const advance = (seconds: number): void => {
            for (let time: number = 0; time < seconds; time += STEP_SECONDS) {
                simulation.advance(STEP_SECONDS);
            }
        };
        spawn('first', 20);
        spawn('second', 17);
        advance(20);

        const held = simulation.getHeldArrival('first');
        expect(held?.speed).toBe(0);
        expect(held?.distance).toBeLessThan(0.05);
        expect(held && getArrivalDelay(held)).toBeLessThan(0.5);

        simulation.releaseArrival('first', 2);
        advance(1);
        // The turning vehicle still blocks the lane for the next one.
        expect(simulation.getVehicle('first')?.movementState).toBe('completed');
        expect(simulation.getVehicle('second')?.speed).toBe(0);
        advance(5);
        expect(simulation.getVehicle('second')?.movementState).toBe(
            'completed',
        );
    });
});

describe('traffic beside the road', () => {
    it.each([
        ['New Town', NEW_TOWN, 1, 4, 100],
        ['New Town', NEW_TOWN, 2, 9, 150],
    ])(
        'never drives through another vehicle in %s (%#)',
        (_name, scenario, interval, seed, seconds) => {
            const overlaps: string[] = [];
            const signalled: Set<string> = new Set();
            const completedTrips: number = runTown(
                scenario,
                { interval, seconds, seed },
                (vehicles, roadIds) => {
                    overlaps.push(...findOverlaps(vehicles, roadIds));
                    for (const { turnSignal } of vehicles) {
                        if (turnSignal) signalled.add(turnSignal);
                    }
                },
            );

            expect(overlaps).toEqual([]);
            // Cars signal when they turn off the road and onto it.
            expect(signalled).toEqual(new Set(['left', 'right']));
            expect(completedTrips).toBeGreaterThan(5);
        },
        60_000,
    );

    // With seed 3, a patrol car passes in the oncoming lane and meets a driver
    // who has made room for it. Neither of them could move on.
    it.each([1, 3])(
        'does not jam the streets of New Town (seed %i)',
        (seed) => {
            const stops: Map<string, { at: string; samples: number }> =
                new Map();
            let longest: number = 0;

            runTown(
                NEW_TOWN,
                { interval: 1.5, seconds: 260, seed },
                (vehicles, roadIds) => {
                    for (const { id, position } of vehicles) {
                        if (!roadIds.has(id) || position === null) continue;
                        const at: string = `${position.x},${position.z}`;
                        const before = stops.get(id);
                        const samples: number =
                            before?.at === at ? before.samples + 1 : 0;
                        stops.set(id, { at, samples });
                        longest = Math.max(longest, samples * 5 * STEP_SECONDS);
                    }
                },
            );

            // A left turn from a STOP sign waits up to 45 seconds for a gap.
            expect(longest).toBeLessThan(60);
        },
        60_000,
    );
});

function canStart(candidate: SiteBody, other: SiteBody): boolean {
    return canStartSiteMotion(candidate, {
        bodies: [other],
        road: createRoad([]),
    });
}

function createBody(
    vehicleId: string,
    [startX, startZ]: readonly [x: number, z: number],
    [endX, endZ]: readonly [x: number, z: number],
): SiteBody {
    const headingRadians: number = Math.atan2(endZ - startZ, endX - startX);
    const length: number = Math.hypot(endX - startX, endZ - startZ);
    const poses: readonly ParkingPose[] = [
        { headingRadians, position: { x: startX, z: startZ } },
        { headingRadians, position: { x: endX, z: endZ } },
    ];

    return {
        isArriving: false,
        isWaiting: false,
        motion: {
            path: { length, poseDistances: [0, length], poses },
            seconds: length,
            startedAt: 0,
        },
        startsIn: 0,
        typeId: 'sedan',
        vehicleId,
    };
}

/** Creates a straight road along the x axis. */
function createRoad(vehicles: readonly Vehicle[]): RoadTraffic {
    return {
        getEmergencyTurnArea: () => null,
        isHeldForExit: () => false,
        isWaitingForEmergency: () => false,
        getVehicles: () => vehicles,
        previewVehicle: (id, distance) => {
            const vehicle = vehicles.find((candidate) => candidate.id === id);

            return vehicle?.position
                ? {
                      ...vehicle,
                      position: {
                          ...vehicle.position,
                          x: vehicle.position.x + distance,
                      },
                  }
                : null;
        },
    };
}

function createRoadVehicle(x: number, speed: number): Vehicle {
    const { length, width } = getVehicleTypeDefinition('sedan');

    return {
        desiredSpeed: speed,
        headingRadians: 0,
        id: 'road',
        length,
        minimumFollowingGap: 0.2,
        movementState: 'running',
        path: { id: 'lane', kind: 'lane' },
        position: { x, z: 0 },
        progress: 0,
        speed,
        vehicleTypeId: 'sedan',
        width,
    } as Vehicle;
}

/** Runs visitors, residents, and ambulances together, as the game does. */
function runTown(
    scenario: ScenarioDefinition,
    {
        interval,
        seconds,
        seed,
    }: {
        readonly interval: number;
        readonly seconds: number;
        readonly seed: number;
    },
    onSample: (
        vehicles: readonly DisplayedVehicle[],
        roadIds: ReadonlySet<string>,
    ) => void,
): number {
    const { initialNetwork: network, initialScenery: scenery } = scenario;
    const graph = buildLaneGraph(network);
    const simulation = new VehicleSimulation(graph, null, {
        approachControls: network.markingConfiguration?.approachControls,
        avoidsCongestion: true,
        trafficSignalControllers: network.trafficSignalControllers,
        trafficSigns: network.trafficSigns,
    });
    const generator = new AutomaticTrafficGenerator(graph, {
        maximumActiveVehicleCount: 150,
        spawnIntervalSeconds: interval,
    });
    const session = new ScenarioTrafficDemandSession(network, graph, {
        ...scenario.trafficDemand,
        locations: scenario.trafficLocations,
        parkingPlaces: resolveParkingPlaces(scenery),
        relationships: scenario.trafficRelationships,
        seed,
    });
    const dispatch = new EmergencyDispatch(
        network,
        graph,
        resolveEmergencyVehicles(scenery),
        resolveAddresses(scenery),
        seed,
        scenery,
    );
    for (let step: number = 1; step * STEP_SECONDS <= seconds; step += 1) {
        session.advance(STEP_SECONDS, simulation, generator);
        simulation.advance(STEP_SECONDS);
        session.updateCompletedTrips(simulation, STEP_SECONDS);
        dispatch.update(simulation, {
            acceptsCalls: true,
            elapsedSeconds: STEP_SECONDS,
            siteBodies: session.getSiteBodies(),
        });
        session.setOtherSiteBodies(dispatch.getSiteBodies());
        if (step % 5 !== 0) continue;

        const siteIds: ReadonlySet<string> = new Set(
            [...session.getSiteBodies(), ...dispatch.getSiteBodies()].map(
                ({ vehicleId }) => vehicleId,
            ),
        );
        const vehicles = simulation.getVehicles();
        onSample(
            dispatch.getDisplayedVehicles(
                session.getDisplayedVehicles(vehicles),
            ),
            new Set(
                vehicles.map(({ id }) => id).filter((id) => !siteIds.has(id)),
            ),
        );
    }

    return session.getSnapshot().completedTrips;
}

/** Vehicles that only use the road have their own tests. */
function findOverlaps(
    vehicles: readonly DisplayedVehicle[],
    roadIds: ReadonlySet<string>,
): readonly string[] {
    const bodies = vehicles.flatMap(
        ({ headingRadians, id, position, vehicleTypeId }) => {
            const { length, width } = getVehicleTypeDefinition(vehicleTypeId);

            return position === null
                ? []
                : [{ headingRadians, id, length, position, width }];
        },
    );

    return bodies.flatMap((first, index) =>
        bodies
            .slice(index + 1)
            .filter(
                (second) =>
                    !(roadIds.has(first.id) && roadIds.has(second.id)) &&
                    Math.hypot(
                        first.position.x - second.position.x,
                        first.position.z - second.position.z,
                    ) < 1.3 &&
                    getVehicleFootprintPenetrationDepth(first, second) >
                        TOLERANCE,
            )
            .map((second) => `${first.id} / ${second.id}`),
    );
}
