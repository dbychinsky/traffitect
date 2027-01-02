import { describe, expect, it } from 'vitest';
import {
    BUSINESS_SITES,
    PHARMACY_AISLE_Z,
} from '#/scenery/localBusinessLayout';
import { getPharmacyGround } from '#/scenery/localBusinessGround';
import { resolveParkingPlaces } from '#/scenery/parking';
import type { SceneryObject } from '#/scenery/scenery';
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

const PHARMACY: SceneryObject = {
    id: 'pharmacy',
    kind: 'pharmacy',
    position: { x: 0, z: 0 },
    rotationRadians: 0,
    variant: 0,
};
const APRON: SceneryObject = {
    id: 'apron',
    kind: 'station-apron',
    position: { x: 0, z: -4.655 },
    rotationRadians: 0,
    variant: 2,
};

describe('pharmacy front parking', () => {
    it('keeps every arrival and departure on the lot without hitting the store', () => {
        const place = resolveParkingPlaces([PHARMACY, APRON]).get(PHARMACY.id);
        if (place === undefined) throw new Error('Expected pharmacy parking.');
        const site = BUSINESS_SITES.pharmacy;
        const ground = getPharmacyGround(site);
        const building = toFootprint(site.building);
        const walkway = toFootprint(ground.walkway);
        const parkedCars: readonly VehicleFootprint[] = place.spaces.map(
            ({ pose }) => ({ ...pose, ...LARGEST_PASSENGER_CAR_DIMENSIONS }),
        );
        const lanePose = {
            headingRadians: Math.PI / 2,
            position: { x: -0.28, z: -6.48 },
        };

        expect(place.spaces).toHaveLength(3);
        for (const [index, space] of place.spaces.entries()) {
            const departure = createLotExitPath(place, space);
            if (departure === null)
                throw new Error('Expected a front parking aisle.');
            const paths = [
                createArrivalPath(lanePose, place, space),
                departure,
            ];

            for (const [pathIndex, path] of paths.entries()) {
                for (let step: number = 0; step <= 160; step += 1) {
                    const pose = sampleParkingPath(path, step / 160);
                    const body: VehicleFootprint = {
                        ...pose,
                        ...LARGEST_PASSENGER_CAR_DIMENSIONS,
                    };
                    const message = `space ${index}, path ${pathIndex}, step ${step}`;

                    expect(
                        isVehicleFootprintOverlapping(body, building),
                        message,
                    ).toBe(false);
                    expect(
                        isVehicleFootprintOverlapping(body, walkway),
                        message,
                    ).toBe(false);
                    for (const corner of getCorners(body)) {
                        if (corner.z < ground.parking.front) continue;

                        expect(
                            corner.x,
                            `${message}: x=${corner.x}`,
                        ).toBeGreaterThanOrEqual(ground.parking.left);
                        expect(
                            corner.x,
                            `${message}: x=${corner.x}`,
                        ).toBeLessThanOrEqual(ground.parking.right);
                        expect(
                            corner.z,
                            `${message}: z=${corner.z}`,
                        ).toBeLessThanOrEqual(ground.parking.back);
                    }
                    for (const [
                        otherIndex,
                        parkedCar,
                    ] of parkedCars.entries()) {
                        if (otherIndex === index) continue;
                        expect(
                            isVehicleFootprintOverlapping(body, parkedCar),
                            `${message}: overlaps space ${otherIndex}`,
                        ).toBe(false);
                    }
                }
            }
        }
        expect(
            place.spaces.every(
                ({ aisle }) =>
                    aisle !== null && aisle.position.z === PHARMACY_AISLE_Z,
            ),
        ).toBe(true);
    });
});

function toFootprint({
    back,
    front,
    left,
    right,
}: {
    readonly back: number;
    readonly front: number;
    readonly left: number;
    readonly right: number;
}): VehicleFootprint {
    return {
        headingRadians: Math.PI / 2,
        length: back - front,
        position: {
            x: (left + right) / 2,
            z: (front + back) / 2,
        },
        width: right - left,
    };
}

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
