import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import {
    BUSINESS_SITES,
    GROCERY_GARDEN,
    GROCERY_ISLANDS,
    GROCERY_REAR_PARKING_BACK,
    GROCERY_REAR_WALK,
    GROCERY_WASTE_YARD,
} from '#/scenery/localBusinessLayout';
import { resolveParkingPlaces } from '#/scenery/parking';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { resolveParkingAccess } from '#/traffic/parking/parkingAccess';
import {
    createArrivalPath,
    createLotExitPath,
    sampleParkingPath,
} from '#/traffic/parking/parkingPath';
import {
    isVehicleFootprintOverlapping,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import { LARGEST_PASSENGER_CAR_DIMENSIONS } from '#/traffic/vehicles/vehicleTypes';

describe('grocery rear parking', () => {
    it('keeps every parking maneuver on asphalt and away from parked cars', () => {
        const building = NEW_TOWN.initialScenery.find(
            ({ id }) => id === 'grocery-store-1',
        );
        const place = resolveParkingPlaces(NEW_TOWN.initialScenery).get(
            'grocery-store-1',
        );
        if (building === undefined || place === undefined)
            throw new Error('Expected grocery parking.');
        expect(place.spaces).toHaveLength(13);
        const access = resolveParkingAccess(
            NEW_TOWN.initialNetwork,
            buildLaneGraph(NEW_TOWN.initialNetwork),
            place,
        );
        expect(access.arrivals.length).toBeGreaterThan(0);
        expect(access.departures.length).toBeGreaterThan(0);
        const vehicle = LARGEST_PASSENGER_CAR_DIMENSIONS;
        const parked: VehicleFootprint[] = place.spaces.map(({ pose }) => ({
            ...pose,
            ...vehicle,
        }));
        const wall: VehicleFootprint = {
            headingRadians: 0,
            length: 4.3,
            width: 2.7,
            position: {
                x: building.position.x - 1.8,
                z: building.position.z - 0.15,
            },
        };
        // Lawns and the walk to the rear entrance.
        const raised: VehicleFootprint[] = [
            ...GROCERY_ISLANDS,
            ...GROCERY_GARDEN,
            GROCERY_REAR_WALK,
            GROCERY_WASTE_YARD,
        ].map(({ back, front, left, right }) => ({
            headingRadians: 0,
            length: right - left,
            width: back - front,
            position: {
                x: building.position.x + (left + right) / 2,
                z: building.position.z + (front + back) / 2,
            },
        }));
        for (const [index, space] of place.spaces.entries()) {
            const exit = createLotExitPath(place, space);
            if (exit === null) throw new Error('Expected a parking aisle.');
            const paths = [
                ...access.arrivals.map(({ pose }) =>
                    createArrivalPath(pose, place, space),
                ),
                exit,
            ];
            for (const [direction, path] of paths.entries()) {
                for (let step = 0; step <= 400; step += 1) {
                    const pose = sampleParkingPath(path, step / 400);
                    const body: VehicleFootprint = { ...pose, ...vehicle };
                    const message = `space ${index}, path ${direction}, step ${step}`;
                    expect(
                        isVehicleFootprintOverlapping(body, wall),
                        message,
                    ).toBe(false);
                    expect(
                        parked.some(
                            (other, otherIndex) =>
                                otherIndex !== index &&
                                isVehicleFootprintOverlapping(body, other),
                        ),
                        message,
                    ).toBe(false);
                    expect(
                        raised.some((area) =>
                            isVehicleFootprintOverlapping(body, area),
                        ),
                        message,
                    ).toBe(false);
                    for (const point of getCorners(body)) {
                        const x: number = point.x - building.position.x;
                        const z: number = point.z - building.position.z;
                        if (z < -2.8) continue;
                        const isAccess: boolean =
                            x >= 1.7 && x <= 2.95 && z <= 2.65;
                        const isRear: boolean =
                            x >= -4.08 &&
                            x <= 2.95 &&
                            z >= 2.65 &&
                            z <= GROCERY_REAR_PARKING_BACK;
                        const isLoading: boolean =
                            x >= -4.08 &&
                            x <= 1.7 &&
                            z >=
                                BUSINESS_SITES['grocery-store'].building.back &&
                            z <= 2.65;
                        expect(
                            isAccess || isRear || isLoading,
                            `${message}: ${x}, ${z}`,
                        ).toBe(true);
                    }
                }
            }
        }
    });
});

function getCorners({
    headingRadians,
    length,
    position,
    width,
}: VehicleFootprint) {
    const forward = {
        x: Math.cos(headingRadians),
        z: Math.sin(headingRadians),
    };
    const right = { x: -forward.z, z: forward.x };
    return [-1, 1].flatMap((longitudinal) =>
        [-1, 1].map((lateral) => ({
            x:
                position.x +
                (longitudinal * forward.x * length) / 2 +
                (lateral * right.x * width) / 2,
            z:
                position.z +
                (longitudinal * forward.z * length) / 2 +
                (lateral * right.z * width) / 2,
        })),
    );
}
