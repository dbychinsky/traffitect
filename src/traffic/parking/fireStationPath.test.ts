import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { toMapPoint } from '#/roadService/mapPose';
import {
    FIRE_STATION_PORCH,
    FIRE_YARD_BOUNDS,
    FIRE_YARD_DRIVEWAY_WIDTH,
    FIRE_YARD_DRIVEWAY_X,
    FIRE_YARD_ISLAND_DEPTH,
    FIRE_YARD_ISLAND_WIDTH,
    FIRE_YARD_SPACE_DEPTH,
    FIRE_YARD_SPACE_WIDTH,
    FIRE_YARD_STREET_SPACES_X,
} from '#/scenery/fireStationLayout';
import { resolveEmergencyVehicles } from '#/scenery/emergencyVehicles';
import {
    createParkingPose,
    resolveEmergencyStop,
    type ParkingPlace,
} from '#/scenery/parking';
import type { SceneryObject } from '#/scenery/scenery';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { resolveParkingAccess } from '#/traffic/parking/parkingAccess';
import {
    createArrivalPath,
    createStopExitPath,
    sampleParkingPath,
    type ParkingPath,
} from '#/traffic/parking/parkingPath';
import {
    isVehicleFootprintOverlapping,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import { getVehicleTypeDefinition } from '#/traffic/vehicles/vehicleTypes';

describe('fire station emergency access', () => {
    it.each(['ambulance', 'police-sedan', 'police-suv'] as const)(
        'keeps the %s clear of the islands and the fire trucks',
        (typeId) => {
            const station = NEW_TOWN.initialScenery.find(
                ({ kind }) => kind === 'fire-station-complex',
            );
            if (station === undefined)
                throw new Error('Expected the fire station.');
            const stop: ParkingPlace | null = resolveEmergencyStop(
                station,
                NEW_TOWN.initialScenery,
            );
            if (stop === null) throw new Error('Expected the emergency space.');
            const access = resolveParkingAccess(
                NEW_TOWN.initialNetwork,
                buildLaneGraph(NEW_TOWN.initialNetwork),
                stop,
            );
            expect(access.arrivals.length).toBeGreaterThan(0);
            expect(access.departures.length).toBeGreaterThan(0);
            const paths: readonly ParkingPath[] = [
                ...access.arrivals.map(({ pose }) =>
                    createArrivalPath(pose, stop, stop.spaces[0]),
                ),
                ...access.departures.map(({ pose }) =>
                    createStopExitPath(pose, stop),
                ),
            ];
            const vehicle = getVehicleTypeDefinition(typeId);
            const obstacles = [
                ...getIslands(station),
                ...getFireTrucks(station),
                getPorch(station),
            ];
            for (const path of paths) {
                for (let step = 0; step <= 1000; step += 1) {
                    const pose = sampleParkingPath(path, step / 1000);
                    const footprint: VehicleFootprint = {
                        ...pose,
                        length: vehicle.length,
                        width: vehicle.width,
                    };
                    expect(
                        obstacles.some((obstacle) =>
                            isVehicleFootprintOverlapping(footprint, obstacle),
                        ),
                        `${typeId}: path step ${step}`,
                    ).toBe(false);
                }
            }
        },
    );

    it('keeps the same access clear after the site is rotated', () => {
        const station = NEW_TOWN.initialScenery.find(
            ({ kind }) => kind === 'fire-station-complex',
        );
        const apron = NEW_TOWN.initialScenery.find(
            ({ id }) => id === 'station-apron-3',
        );
        if (station === undefined || apron === undefined)
            throw new Error('Expected the fire station and its entrance.');
        const rotation: number = Math.PI / 3;
        const rotatedStation = { ...station, rotationRadians: rotation };
        const rotatedApron = {
            ...apron,
            position: toMapPoint(
                rotatedStation,
                apron.position.x - station.position.x,
                apron.position.z - station.position.z,
            ),
            rotationRadians: rotation,
        };
        const stop = resolveEmergencyStop(rotatedStation, [
            rotatedStation,
            rotatedApron,
        ]);
        if (stop === null) throw new Error('Expected the emergency space.');
        const lane = createParkingPose(rotatedStation, [0.84, -6.14], [1, 0]);
        const path = createArrivalPath(lane, stop, stop.spaces[0]);
        const ambulance = getVehicleTypeDefinition('ambulance');
        for (let step = 0; step <= 1000; step += 1) {
            const pose = sampleParkingPath(path, step / 1000);
            const footprint: VehicleFootprint = {
                ...pose,
                length: ambulance.length,
                width: ambulance.width,
            };
            expect(
                getIslands(rotatedStation).some((island) =>
                    isVehicleFootprintOverlapping(footprint, island),
                ),
            ).toBe(false);
        }
    });
});

function getFireTrucks(station: SceneryObject): readonly VehicleFootprint[] {
    return resolveEmergencyVehicles([station]).map(
        ({ parkingPose, vehicleTypeId }) => {
            const { length, width } = getVehicleTypeDefinition(vehicleTypeId);

            return { ...parkingPose, length, width };
        },
    );
}

function getPorch(station: SceneryObject): VehicleFootprint {
    const { back, front, left, right } = FIRE_STATION_PORCH;

    return {
        ...createParkingPose(
            station,
            [(left + right) / 2, (front + back) / 2],
            [1, 0],
        ),
        length: right - left,
        width: back - front,
    };
}

function getIslands(station: SceneryObject): readonly VehicleFootprint[] {
    const front = FIRE_YARD_BOUNDS.front;
    const drivewayLeft = FIRE_YARD_DRIVEWAY_X - FIRE_YARD_DRIVEWAY_WIDTH / 2;
    const drivewayRight = FIRE_YARD_DRIVEWAY_X + FIRE_YARD_DRIVEWAY_WIDTH / 2;
    const rowEnd =
        FIRE_YARD_BOUNDS.left +
        FIRE_YARD_ISLAND_WIDTH +
        FIRE_YARD_STREET_SPACES_X.length * FIRE_YARD_SPACE_WIDTH;
    const rectangles = [
        [
            FIRE_YARD_BOUNDS.left,
            FIRE_YARD_BOUNDS.left + FIRE_YARD_ISLAND_WIDTH,
            FIRE_YARD_ISLAND_DEPTH,
        ],
        [rowEnd, drivewayLeft, FIRE_YARD_SPACE_DEPTH],
        [drivewayRight, FIRE_YARD_BOUNDS.right, FIRE_YARD_SPACE_DEPTH],
    ] as const;
    return rectangles.map(([left, right, depth]) => ({
        ...createParkingPose(
            station,
            [(left + right) / 2, front + depth / 2],
            [1, 0],
        ),
        length: right - left,
        width: depth,
    }));
}
