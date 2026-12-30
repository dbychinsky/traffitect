import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import type { CalculatedRoute } from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { createVehicleDriver } from '#/traffic/vehicles/vehicleDrivers';
import {
    createVehicleFootprint,
    isVehicleFootprintOverlapping,
} from '#/traffic/vehicles/vehicleFootprint';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const STEP_SECONDS: number = 1 / 60;
const EASTBOUND: string = 'main-2:forward:0';
const WESTBOUND: string = 'main-2:backward:0';
/** Distance of the lane centre from the middle of the two-lane road. */
const LANE_CENTER: number = 0.3125;
const AMBULANCE: string = 'ambulance';

const network = NEW_TOWN.initialNetwork;
const graph = buildLaneGraph(network);

describe('emergency traffic', () => {
    it('passes a standing queue in the oncoming lane', () => {
        const simulation = createSimulation();
        spawnQueue(simulation, 'car', EASTBOUND, 45);
        spawnAmbulance(simulation, 12);

        const { minimumZ, seconds } = driveToScene(simulation);

        expect(minimumZ).toBeLessThan(0);
        expect(seconds).toBeLessThan(40);
    });

    it('gets through when both directions are jammed', () => {
        const simulation = createSimulation();
        spawnQueue(simulation, 'car', EASTBOUND, 45);
        spawnQueue(simulation, 'oncoming', WESTBOUND, 34);
        spawnAmbulance(simulation, 12);

        expect(driveToScene(simulation).seconds).toBeLessThan(60);
    });

    it('lets moving drivers make room, and they drive on afterwards', () => {
        const simulation = createSimulation();
        spawnCar(simulation, 'car', EASTBOUND, 17);
        spawnAmbulance(simulation, 12);
        const signals = new Set<string | null>();
        let maximumZ: number = 0;

        driveToScene(simulation, () => {
            maximumZ = Math.max(
                maximumZ,
                simulation.getVehicle('car')?.position?.z ?? 0,
            );
            signals.add(
                simulation.getVehicleSignals().get('car')?.turnSignal ?? null,
            );
        });

        expect(maximumZ).toBeGreaterThan(LANE_CENTER + 0.1);
        expect(signals).toContain('right');
        // It drives past the scene first.
        advance(simulation, 8);
        const car = simulation.getVehicle('car');
        expect(car?.position?.z).toBeCloseTo(LANE_CENTER, 2);
    });

    it('lets a patrol car make room like every driver', () => {
        const simulation = createSimulation();
        const id: string = 'patrol';
        simulation.spawn(
            id,
            getRoute(EASTBOUND, 17, 'main-3:forward:0', 36),
            0,
            0,
            undefined,
            'police-sedan',
            {
                driver: createVehicleDriver('police-sedan', id),
                emergency: {
                    patrol: { firstLeg: 0, points: [] },
                    returnTo: [],
                    sceneSeconds: 0,
                },
            },
        );
        spawnAmbulance(simulation, 12);
        let maximumZ: number = 0;

        driveToScene(simulation, () => {
            maximumZ = Math.max(
                maximumZ,
                simulation.getVehicle(id)?.position?.z ?? 0,
            );
            expect(simulation.getVehicleSignals().get(id)?.beacons).not.toBe(
                true,
            );
        });

        expect(maximumZ).toBeGreaterThan(LANE_CENTER + 0.1);
    });

    it('waits for a car that turns across its lane', () => {
        const simulation = createSimulation();
        spawnAmbulance(simulation, 6);
        const start: number =
            simulation.getVehicle(AMBULANCE)?.position?.x ?? 0;
        const car = {
            headingRadians: Math.PI / 2,
            length: 0.82,
            position: { x: start + 9, z: 0.1 },
            width: 0.33,
        };
        simulation.setCrossingBodies([{ footprints: [car], vehicleId: 'car' }]);
        const isTouching = (): boolean => {
            const ambulance = simulation.getVehicle(AMBULANCE);
            const body = ambulance && createVehicleFootprint(ambulance);

            return body !== null && isVehicleFootprintOverlapping(body, car);
        };

        for (let index: number = 0; index < 60 * 6; index += 1) {
            simulation.advance(STEP_SECONDS);
            expect(isTouching()).toBe(false);
        }

        // The car has left the lane.
        simulation.setCrossingBodies([]);
        expect(driveToScene(simulation).seconds).toBeLessThan(40);
    });

    it('crosses a junction with a STOP sign without a full stop', () => {
        const speeds: number[] = [];
        for (const isEmergency of [true, false]) {
            const simulation = new VehicleSimulation(graph, null, {
                trafficSigns: [
                    {
                        headingRadians: 0,
                        id: 'stop',
                        nodeId: 'center',
                        position: { x: -1.2, z: 0.8 },
                        segmentId: 'main-2',
                        type: 'stop',
                    },
                ],
            });
            spawnAmbulance(simulation, 60, isEmergency);
            let slowest: number = Infinity;
            for (let index: number = 0; index < 60 * 12; index += 1) {
                simulation.advance(STEP_SECONDS);
                const vehicle = simulation.getVehicle(AMBULANCE);
                const x: number = vehicle?.position?.x ?? 0;
                if (x > -3 && x < 1) {
                    slowest = Math.min(slowest, vehicle?.speed ?? 0);
                }
            }
            speeds.push(slowest);
        }

        expect(speeds[0]).toBeGreaterThan(0.5);
        expect(speeds[1]).toBeLessThan(0.05);
    });

    it('lets two ambulances cross a junction one after the other', () => {
        const stuck: number[] = [];
        for (let lead: number = -3; lead <= 3; lead += 0.25) {
            const simulation = createSimulation();
            // One drives west and straight on, the other turns left across it.
            const trips = [
                {
                    from: ['main-3:backward:0', 30],
                    to: ['main-2:backward:0', 20],
                },
                {
                    from: ['central-1:forward:0', 30 + lead],
                    to: ['main-3:forward:0', 20],
                },
            ] as const;
            trips.forEach(({ from: [laneId, start], to }, index) => {
                const id: string = `${AMBULANCE}-${index}`;
                simulation.spawn(
                    id,
                    getRoute(laneId, start, to[0], to[1]),
                    0,
                    0,
                    undefined,
                    'ambulance',
                    {
                        driver: createVehicleDriver('ambulance', id),
                        emergency: { returnTo: [], sceneSeconds: 60 },
                    },
                );
            });
            const travelled: number[] = [0, 0];

            for (let step: number = 1; step <= 60 * 20; step += 1) {
                simulation.advance(STEP_SECONDS);
                expectNoContact(simulation);
                simulation.getVehicles().forEach((vehicle, index) => {
                    travelled[index] += vehicle.speed * STEP_SECONDS;
                });
            }
            if (travelled.some((distance) => distance < 20)) stuck.push(lead);
        }

        expect(stuck).toEqual([]);
    }, 30_000);

    it('turns around at the scene and drives back without beacons', () => {
        const simulation = createSimulation();
        spawnAmbulance(simulation, 60);
        driveToScene(simulation);
        const scene = simulation.getVehicle(AMBULANCE);

        expect(simulation.getVehicleSignals().get(AMBULANCE)?.beacons).toBe(
            true,
        );
        advance(simulation, 6);
        expect(simulation.getVehicle(AMBULANCE)?.position).toEqual(
            scene?.position,
        );
        advance(simulation, 8);

        const vehicle = simulation.getVehicle(AMBULANCE);
        expect(vehicle?.path?.id).toBe('main-3:backward:0');
        expect(Math.cos(vehicle?.headingRadians ?? 0)).toBeCloseTo(-1);
        expect(simulation.getVehicleSignals().get(AMBULANCE)?.beacons).not.toBe(
            true,
        );
    });

    it('lets both directions drive past the scene', () => {
        const simulation = createSimulation();
        spawnAmbulance(simulation, 60, true, 60);
        driveToScene(simulation);
        const passed: Set<string> = new Set();
        const cars = [0, 1, 2, 3].flatMap((index) => [
            { distance: 60 + index * 1.6, id: `behind-${index}` },
            { distance: 10 + index * 1.6, id: `oncoming-${index}` },
        ]);
        for (const { distance, id } of cars) {
            spawnCar(
                simulation,
                id,
                id.startsWith('behind') ? EASTBOUND : 'main-3:backward:0',
                distance,
            );
        }

        for (let step: number = 0; step < 60 * 30; step += 1) {
            simulation.advance(STEP_SECONDS);
            expectNoContact(simulation);
            const scene: number =
                simulation.getVehicle(AMBULANCE)?.position?.x ?? 0;
            for (const { id } of cars) {
                const x = simulation.getVehicle(id)?.position?.x;
                if (
                    x !== undefined &&
                    (id.startsWith('behind') ? x > scene + 1 : x < scene - 1)
                ) {
                    passed.add(id);
                }
            }
        }

        expect(passed.size).toBe(cars.length);
    });

    it('turns around in dense traffic without blocking the road', () => {
        const simulation = createSimulation();
        spawnAmbulance(simulation, 60);
        driveToScene(simulation);
        let isBack: boolean = false;
        let areaCount: number = 0;
        let count: number = 0;

        for (let step: number = 0; step < 60 * 60 && !isBack; step += 1) {
            if (step % 90 === 0) {
                for (const [id, laneId, distance] of [
                    ['behind', EASTBOUND, 58],
                    ['oncoming', 'main-3:backward:0', 8],
                ] as const) {
                    trySpawnCar(simulation, `${id}-${count}`, laneId, distance);
                }
                count += 1;
            }
            simulation.advance(STEP_SECONDS);
            expectNoContact(simulation);
            const ambulance = simulation.getVehicle(AMBULANCE);
            const area = simulation.getEmergencyTurnArea(AMBULANCE);
            const body = ambulance && createVehicleFootprint(ambulance);
            if (area !== null && body) {
                areaCount += 1;
                expect(isVehicleFootprintOverlapping(area, body)).toBe(true);
            }
            isBack =
                ambulance?.path?.id === 'main-3:backward:0' &&
                ambulance.speed > 0.5;
        }

        expect(areaCount).toBeGreaterThan(0);
        expect(isBack).toBe(true);
    });

    it('keeps the call when the road network is updated', () => {
        const simulation = createSimulation();
        spawnAmbulance(simulation, 12);
        advance(simulation, 3);

        const updated = simulation.reconcileLaneGraph(graph, {});
        advance(updated, 1);

        expect(updated.getVehicleSignals().get(AMBULANCE)?.beacons).toBe(true);
    });

    it('gives the same result for the same traffic', () => {
        const run = (): readonly Vehicle[] => {
            const simulation = createSimulation();
            spawnQueue(simulation, 'car', EASTBOUND, 45);
            spawnAmbulance(simulation, 12);
            advance(simulation, 15);

            return simulation.getVehicles();
        };

        expect(run()).toEqual(run());
    });
});

function createSimulation(): VehicleSimulation {
    return new VehicleSimulation(graph, null, {
        trafficSigns: network.trafficSigns,
    });
}

function advance(simulation: VehicleSimulation, seconds: number): void {
    for (let time: number = 0; time < seconds; time += STEP_SECONDS) {
        simulation.advance(STEP_SECONDS);
    }
}

/** Advances until the ambulance stands at the scene and checks every step. */
function driveToScene(
    simulation: VehicleSimulation,
    onStep: () => void = () => undefined,
): { readonly minimumZ: number; readonly seconds: number } {
    let minimumZ: number = Infinity;
    for (let step: number = 1; step <= 60 * 90; step += 1) {
        simulation.advance(STEP_SECONDS);
        onStep();
        const ambulance = simulation.getVehicle(AMBULANCE);
        if (ambulance === null || ambulance.position === null) break;

        expectNoContact(simulation);
        if (ambulance.position.x < -2) {
            minimumZ = Math.min(minimumZ, ambulance.position.z);
        }
        if (ambulance.position.x > 11.4 && ambulance.speed === 0) {
            return { minimumZ, seconds: step * STEP_SECONDS };
        }
    }

    throw new Error('The ambulance did not reach the scene.');
}

function expectNoContact(simulation: VehicleSimulation): void {
    const bodies = simulation
        .getVehicles()
        .map(createVehicleFootprint)
        .filter((body) => body !== null);
    for (const [index, body] of bodies.entries()) {
        for (const other of bodies.slice(index + 1)) {
            expect(isVehicleFootprintOverlapping(body, other)).toBe(false);
        }
    }
}

function getRoute(
    laneId: string,
    distance: number,
    targetLaneId: string,
    targetDistance: number,
): CalculatedRoute {
    const result = findShortestRoute(
        graph,
        { distance, laneId },
        { distance: targetDistance, laneId: targetLaneId },
    );
    if (!result.success) throw new Error('Expected a route.');

    return result.route;
}

function spawnCar(
    simulation: VehicleSimulation,
    id: string,
    laneId: string,
    distance: number,
): void {
    expect(trySpawnCar(simulation, id, laneId, distance)).toBe(true);
}

/** Returns false when another vehicle stands at the start. */
function trySpawnCar(
    simulation: VehicleSimulation,
    id: string,
    laneId: string,
    distance: number,
): boolean {
    const route =
        laneId === EASTBOUND
            ? getRoute(laneId, distance, 'main-3:forward:0', 36)
            : laneId === WESTBOUND
              ? getRoute(laneId, distance, laneId, 72)
              : getRoute(laneId, distance, WESTBOUND, 72);

    return (
        simulation.spawn(id, route, 0, 0, undefined, 'sedan', {
            driver: createVehicleDriver('sedan', id),
        }) !== null
    );
}

/** Creates cars behind a first car that does not move. */
function spawnQueue(
    simulation: VehicleSimulation,
    name: string,
    laneId: string,
    distance: number,
): void {
    for (let index: number = 0; index < 6; index += 1) {
        spawnCar(
            simulation,
            `${name}-${index}`,
            laneId,
            distance - index * 1.3,
        );
    }
    simulation.setVehicleDesiredSpeed(`${name}-0`, 0);
}

function spawnAmbulance(
    simulation: VehicleSimulation,
    distance: number,
    isEmergency: boolean = true,
    sceneSeconds: number = 7,
): void {
    const route = getRoute(EASTBOUND, distance, 'main-3:forward:0', 12);
    expect(
        simulation.spawn(AMBULANCE, route, 0, 0, undefined, 'ambulance', {
            driver: createVehicleDriver('ambulance', AMBULANCE),
            ...(isEmergency && {
                emergency: {
                    returnTo: [{ distance: 29.8, laneId: 'main-3:backward:0' }],
                    sceneSeconds,
                },
            }),
        }),
    ).not.toBeNull();
}
