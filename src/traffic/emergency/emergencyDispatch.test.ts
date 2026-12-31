import type { RoadPoint } from '#/roads/model';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { findNearestRoadSegment } from '#/roads/network';
import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import { resolveAddresses } from '#/scenery/addresses';
import {
    resolveEmergencyVehicles,
    type EmergencyServiceId,
} from '#/scenery/emergencyVehicles';
import { EmergencyDispatch } from '#/traffic/emergency/emergencyDispatch';
import { resolvePatrolPoints } from '#/traffic/emergency/patrolPoints';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import type { SiteBody } from '#/traffic/parking/siteTraffic';
import type { DisplayedVehicle } from '#/traffic/parking/townTraffic';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const STEP_SECONDS: number = 1 / 30;

describe('emergency dispatch', () => {
    it.each([
        ['ambulances', 'New Town', NEW_TOWN, 'medical', 2],
        ['ambulances', 'Pine Creek', PINE_CREEK, 'medical', 2],
        ['patrol cars', 'New Town', NEW_TOWN, 'police', 4],
        ['patrol cars', 'Pine Creek', PINE_CREEK, 'police', 4],
    ] as const)('sends %s to calls and back in %s', (...parameters) => {
        const [, , scenario, service, count] = parameters;
        const { run, units } = createDispatch(scenario, [], service);
        const homes = new Map(
            units.map(({ id, parkingPose }) => [id, parkingPose]),
        );
        const last: Map<string, DisplayedVehicle> = new Map();
        const tripIds: Set<string> = new Set();
        const away: Set<string> = new Set();
        const returned: Set<string> = new Set();

        run(150, true, (vehicles) => {
            expect(vehicles).toHaveLength(count);
            for (const vehicle of vehicles) {
                const [id, trip] = vehicle.id.split('#');
                const home = homes.get(id);
                const { position } = vehicle;
                if (home === undefined || position === null) {
                    throw new Error('Expected an emergency vehicle.');
                }
                const before = last.get(id)?.position ?? position;
                // It never jumps between the site, the road, and its space.
                expect(
                    Math.hypot(position.x - before.x, position.z - before.z),
                ).toBeLessThan(0.3);
                last.set(id, vehicle);
                if (trip !== undefined) tripIds.add(vehicle.id);

                const distance: number = Math.hypot(
                    position.x - home.position.x,
                    position.z - home.position.z,
                );
                if (distance > 5) away.add(id);
                if (distance < 0.001 && away.has(id)) returned.add(id);
            }
        });

        expect(tripIds.size).toBeGreaterThan(1);
        expect(returned.size).toBeGreaterThan(0);
    });

    it.each([
        ['New Town', NEW_TOWN],
        ['Pine Creek', PINE_CREEK],
    ])(
        'keeps two patrol cars on the streets of %s without beacons',
        (_, scenario) => {
            const { run } = createDispatch(scenario, [], 'police');
            /** Steps with beacons, places at dead ends, and standstills. */
            const trips: Map<
                string,
                {
                    beacons: number;
                    ends: Set<string>;
                    lastSeen: number;
                    still: number;
                    longestStill: number;
                }
            > = new Map();
            const points = resolvePatrolPoints(
                scenario.initialNetwork,
                buildLaneGraph(scenario.initialNetwork),
                scenario.initialScenery,
            );
            let steps: number = 0;

            run(300, true, (vehicles, simulation) => {
                steps += 1;
                for (const { id, position, signals } of vehicles) {
                    const state = simulation.getVehicle(id);
                    if (state === null || position === null) continue;
                    const trip = trips.get(id) ?? {
                        beacons: 0,
                        ends: new Set<string>(),
                        lastSeen: 0,
                        still: 0,
                        longestStill: 0,
                    };
                    trips.set(id, trip);
                    trip.lastSeen = steps;
                    trip.still = state.speed === 0 ? trip.still + 1 : 0;
                    trip.longestStill = Math.max(trip.longestStill, trip.still);
                    if (signals?.beacons) trip.beacons += 1;
                    const lane = state.path?.id;
                    const point = points.find(({ laneId }) => laneId === lane);
                    if (point && state.speed === 0) {
                        trip.ends.add(point.laneId);
                    }
                }
            });

            // A patrol trip lasts until the end and visits several dead ends.
            const patrols = [...trips.values()].filter(
                ({ ends, lastSeen }) => ends.size > 1 && lastSeen === steps,
            );
            expect(patrols).toHaveLength(2);
            expect(patrols.map(({ beacons }) => beacons)).toEqual([0, 0]);
            // It never stays stuck for a minute.
            for (const { longestStill } of patrols) {
                expect(longestStill * STEP_SECONDS).toBeLessThan(60);
            }
        },
    );

    it('stops beside a building', () => {
        const { run } = createDispatch(PINE_CREEK);
        const fronts = resolveAddresses(PINE_CREEK.initialScenery).map(
            ({ front }) => front,
        );
        const stops: number[] = [];
        let last: DisplayedVehicle | null = null;

        run(100, true, (vehicles) => {
            const vehicle = vehicles.find(
                ({ signals }) => signals === undefined,
            );
            const position = vehicle?.position;
            if (!vehicle || !position) return;
            if (
                last?.id === vehicle.id &&
                last.position?.x === position.x &&
                last.position.z === position.z
            ) {
                stops.push(
                    Math.min(
                        ...fronts.map(({ x, z }) =>
                            Math.hypot(x - position.x, z - position.z),
                        ),
                    ),
                );
            }
            last = vehicle;
        });

        // It stands still for seven seconds at 30 steps per second.
        expect(stops.filter((distance) => distance < 5).length).toBeGreaterThan(
            200,
        );
    });

    it('sometimes brings a patient to the doors with beacons', () => {
        const { run, units } = createDispatch(NEW_TOWN);
        const unloadingPose = units[0].unloadingPose;
        if (unloadingPose === null) throw new Error('Expected doors.');
        const trips: Set<string> = new Set();
        const atDoors: Set<string> = new Set();
        const isAt = (
            { position }: DisplayedVehicle,
            { x, z }: { readonly x: number; readonly z: number },
        ): boolean =>
            position !== null &&
            Math.hypot(position.x - x, position.z - z) < 0.001;
        let standingSteps: number = 0;
        let returnedCount: number = 0;

        run(900, true, (vehicles) => {
            for (const vehicle of vehicles) {
                const { id, signals } = vehicle;
                if (id.includes('#')) trips.add(id);
                if (signals?.beacons && isAt(vehicle, unloadingPose.position)) {
                    standingSteps += 1;
                    atDoors.add(id);
                }
                const home = units.find((item) => item.id === id);
                if (
                    home !== undefined &&
                    isAt(vehicle, home.parkingPose.position) &&
                    atDoors.delete(id)
                ) {
                    returnedCount += 1;
                }
            }
        });

        expect(standingSteps * STEP_SECONDS).toBeGreaterThan(7);
        expect(returnedCount).toBeGreaterThan(0);
        expect(returnedCount).toBeLessThan(trips.size / 2);
    });

    it('never brings a patient to a police station', () => {
        const { run, units } = createDispatch(NEW_TOWN, [], 'police');
        const homes = new Map(
            units.map(({ id, parkingPose }) => [id, parkingPose.position]),
        );
        const away: Set<string> = new Set();
        const returned: Set<string> = new Set();

        run(150, true, (vehicles) => {
            for (const { id, position, signals } of vehicles) {
                const unit: string = id.split('#')[0];
                const home = homes.get(unit);
                if (home === undefined || position === null) continue;
                const distance: number = calculateDistance(position, home);
                if (distance > 8) away.add(unit);
                if (distance < 0.5 && away.has(unit)) {
                    // A patient would be brought back with beacons.
                    expect(signals?.beacons).not.toBe(true);
                    returned.add(unit);
                    // It leaves with beacons for its next call.
                    away.delete(unit);
                }
            }
        });

        expect(returned.size).toBeGreaterThan(0);
    });

    it('stops on the side of the street of the building', () => {
        const { run, units } = createDispatch(NEW_TOWN, [], 'police');
        const { initialNetwork: network, initialScenery } = NEW_TOWN;
        const fronts = resolveAddresses(initialScenery)
            .filter(({ stop }) => stop === null)
            .map(({ front }) => front);
        const still: Map<string, { at: string; seconds: number }> = new Map();
        /** Positive and negative on the two sides of the street of a front. */
        const getSide = (front: RoadPoint, point: RoadPoint): number => {
            const hit = findNearestRoadSegment(network, front, 6);
            const segment = network.segments.find(
                ({ id }) => id === hit?.segmentId,
            );
            const [start, end] = [segment?.startNodeId, segment?.endNodeId].map(
                (nodeId) => network.nodes.find(({ id }) => id === nodeId),
            );
            if (!start || !end) throw new Error('Expected a street.');

            return Math.sign(
                (end.point.x - start.point.x) * (point.z - start.point.z) -
                    (end.point.z - start.point.z) * (point.x - start.point.x),
            );
        };
        let stopCount: number = 0;

        run(200, true, (vehicles) => {
            for (const { id, position, signals } of vehicles) {
                const unit: string = id.split('#')[0];
                if (!units.some(({ id }) => id === unit) || position === null) {
                    continue;
                }
                const at: string = `${position.x},${position.z}`;
                const before = still.get(unit);
                const seconds: number =
                    before?.at === at ? before.seconds + STEP_SECONDS : 0;
                still.set(unit, { at, seconds });
                // Only a stop at a call takes this long with beacons this
                // close to the door.
                const front = fronts.find(
                    (point) => calculateDistance(point, position) < 3.5,
                );
                if (front && seconds > 5 && signals?.beacons !== false) {
                    expect(getSide(front, position)).toBe(
                        getSide(front, front),
                    );
                    stopCount += 1;
                }
            }
        });

        expect(fronts.length).toBeGreaterThan(0);
        expect(stopCount).toBeGreaterThan(0);
    });

    it('does not stop in front of an entrance', () => {
        const { run } = createDispatch(NEW_TOWN);
        const entrances = resolveAddresses(NEW_TOWN.initialScenery).flatMap(
            (address) => address.entrances,
        );
        let stopCount: number = 0;

        run(300, true, (_, simulation) => {
            for (const { id, position } of simulation.getVehicles()) {
                // The area is known while the ambulance waits for its turn.
                if (!position || !simulation.getEmergencyTurnArea(id)) continue;
                stopCount += 1;
                for (const { x, z } of entrances) {
                    expect(
                        Math.hypot(position.x - x, position.z - z),
                    ).toBeGreaterThan(1.8);
                }
            }
        });

        expect(entrances.length).toBeGreaterThan(0);
        expect(stopCount).toBeGreaterThan(0);
    });

    it('drives to the main entrance of a building with an apron', () => {
        const { run } = createDispatch(NEW_TOWN);
        const stops = resolveAddresses(NEW_TOWN.initialScenery).flatMap(
            ({ stop }) => (stop === null ? [] : [stop.spaces[0].pose.position]),
        );
        let standingSteps: number = 0;

        run(150, true, (vehicles) => {
            for (const { id, position, signals } of vehicles) {
                if (
                    id.includes('ambulance') &&
                    stops.some(
                        ({ x, z }) =>
                            Math.hypot(
                                (position?.x ?? Infinity) - x,
                                (position?.z ?? Infinity) - z,
                            ) < 0.001,
                    )
                ) {
                    expect(signals?.beacons ?? true).toBe(true);
                    standingSteps += 1;
                }
            }
        });

        expect(stops).toHaveLength(2);
        expect(standingSteps * STEP_SECONDS).toBeGreaterThan(6.5);
    });

    it('leaves the site between the cars on the road without a stop', () => {
        const { run } = createDispatch(NEW_TOWN);
        const graph = buildLaneGraph(NEW_TOWN.initialNetwork);
        let carCount: number = 0;
        let heldCount: number = 0;
        let step: number = 0;
        let standingSteps: number = 0;
        let isOnRoad: boolean = false;
        let last: DisplayedVehicle | undefined;

        run(40, true, (vehicles, simulation) => {
            // Without priority, no gap between these cars is long enough.
            if (step % 40 === 0) {
                for (const [start, end] of [
                    [
                        { distance: 60, laneId: 'main-2:forward:0' },
                        { distance: 25, laneId: 'main-3:forward:0' },
                    ],
                    [
                        { distance: 20, laneId: 'main-3:backward:0' },
                        { distance: 38, laneId: 'main-3:backward:0' },
                    ],
                ] as const) {
                    const route = findShortestRoute(graph, start, end);
                    if (!route.success) continue;
                    simulation.spawn(`car-${carCount}`, route.route);
                    carCount += 1;
                }
            }
            step += 1;
            heldCount += simulation
                .getVehicles()
                .filter(({ id }) => simulation.isHeldForExit(id)).length;

            const ambulance = vehicles.find(
                ({ id, signals }) =>
                    id.includes('ambulance') && signals?.beacons,
            );
            const running = simulation
                .getVehicles()
                .find(({ id }) => id.includes('ambulance'));
            isOnRoad ||= running !== undefined;
            if (
                !isOnRoad &&
                ambulance !== undefined &&
                last?.id === ambulance.id &&
                last.position?.x === ambulance.position?.x &&
                last.position?.z === ambulance.position?.z
            ) {
                standingSteps += 1;
            }
            last = ambulance;
        });

        expect(isOnRoad).toBe(true);
        expect(heldCount).toBeGreaterThan(0);
        expect(standingSteps * STEP_SECONDS).toBeLessThan(1);
    });

    it('stays at the medical center while no calls arrive', () => {
        const { run, units } = createDispatch(NEW_TOWN);

        run(20, false, (vehicles) => {
            expect(vehicles.map(({ position }) => position)).toEqual(
                units.map(({ parkingPose }) => parkingPose.position),
            );
            expect(vehicles.some(({ signals }) => signals?.beacons)).toBe(
                false,
            );
        });
    });

    it('keeps the fire trucks in their spaces without calls', () => {
        const { dispatch, run, units } = createDispatch(NEW_TOWN, [], 'fire');

        expect(units).toHaveLength(3);
        run(40, true, (vehicles, simulation) => {
            expect(vehicles.map(({ position }) => position)).toEqual(
                units.map(({ parkingPose }) => parkingPose.position),
            );
            expect(vehicles.some(({ signals }) => signals?.beacons)).toBe(
                false,
            );
            expect(simulation.getVehicles()).toHaveLength(0);
        });
        expect(dispatch.getSiteBodies()).toEqual([]);
    });

    it('waits in its space while a car of a visitor is in the way', () => {
        const { dispatch, run, units } = createDispatch(NEW_TOWN, [
            createAisleBody(),
        ]);

        run(20, true, (vehicles) => {
            expect(vehicles.map(({ position }) => position)).toEqual(
                units.map(({ parkingPose }) => parkingPose.position),
            );
        });

        // Visitors who want to leave their spaces let it go first.
        expect(
            dispatch.getSiteBodies().map(({ isWaiting }) => isWaiting),
        ).toEqual([true]);
    });
});

/** Creates a car that stands in the aisle behind the ambulances. */
function createAisleBody(): SiteBody {
    const place = resolveEmergencyVehicles(NEW_TOWN.initialScenery)[0].site
        ?.place;
    const pose = place?.spaces[0].aisle;
    if (!pose) throw new Error('Expected an aisle.');

    return {
        isArriving: true,
        isWaiting: false,
        motion: {
            path: { length: 0, poseDistances: [0], poses: [pose] },
            seconds: 0,
            startedAt: 0,
        },
        startsIn: 0,
        typeId: 'sedan',
        vehicleId: 'visitor',
    };
}

function createDispatch(
    { initialNetwork, initialScenery }: ScenarioDefinition,
    siteBodies: readonly SiteBody[] = [],
    service: EmergencyServiceId = 'medical',
) {
    const graph = buildLaneGraph(initialNetwork);
    const units = resolveEmergencyVehicles(initialScenery).filter(
        (unit) => unit.service === service,
    );
    const simulation = new VehicleSimulation(graph, null, {
        trafficSigns: initialNetwork.trafficSigns,
    });
    const dispatch = new EmergencyDispatch(
        initialNetwork,
        graph,
        units,
        resolveAddresses(initialScenery),
        7,
        initialScenery,
    );
    const run = (
        seconds: number,
        acceptsCalls: boolean,
        onStep: (
            vehicles: readonly DisplayedVehicle[],
            simulation: VehicleSimulation,
        ) => void = () => undefined,
    ): void => {
        for (let time: number = 0; time < seconds; time += STEP_SECONDS) {
            simulation.advance(STEP_SECONDS);
            dispatch.update(simulation, {
                acceptsCalls,
                elapsedSeconds: STEP_SECONDS,
                siteBodies,
            });
            onStep(
                dispatch.getDisplayedVehicles(simulation.getVehicles()),
                simulation,
            );
        }
    };

    return { dispatch, run, units };
}
