import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { FARM_SUPPLY_SITE } from '#/scenery/farmSupplyLayout';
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

describe('Farm Supply front parking', () => {
    it('keeps vehicles on the paved approach and clear of parked cars and the store', () => {
        const building = NEW_TOWN.initialScenery.find(
            ({ id }) => id === 'hardware-store-2',
        );
        const place = resolveParkingPlaces(NEW_TOWN.initialScenery).get(
            'hardware-store-2',
        );
        if (building === undefined || place === undefined)
            throw new Error('Expected Farm Supply parking.');
        expect(place.spaces).toHaveLength(7);
        const access = resolveParkingAccess(
            NEW_TOWN.initialNetwork,
            buildLaneGraph(NEW_TOWN.initialNetwork),
            place,
        );
        expect(access.arrivals.length).toBeGreaterThan(0);
        expect(access.departures.length).toBeGreaterThan(0);
        // A 1.05-unit body represents a pickup larger than current passenger cars.
        const size = { length: 1.05, width: 0.4 };
        const parked: VehicleFootprint[] = place.spaces.map(({ pose }) => ({
            ...pose,
            ...size,
        }));
        const store = FARM_SUPPLY_SITE.building;
        const wall: VehicleFootprint = {
            headingRadians: 0,
            length: store.right - store.left,
            width: store.back - store.front,
            position: {
                x: building.position.x + (store.left + store.right) / 2,
                z: building.position.z + (store.front + store.back) / 2,
            },
        };
        for (const [index, space] of place.spaces.entries()) {
            const exit = createLotExitPath(place, space);
            if (exit === null) throw new Error('Expected parking aisle.');
            const paths = [
                ...access.arrivals.map(({ pose }) =>
                    createArrivalPath(pose, place, space),
                ),
                exit,
            ];
            for (const [direction, path] of paths.entries()) {
                for (let step = 0; step <= 400; step += 1) {
                    const body: VehicleFootprint = {
                        ...sampleParkingPath(path, step / 400),
                        ...size,
                    };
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
                    for (const point of corners(body)) {
                        const x: number = point.x - building.position.x;
                        const z: number = point.z - building.position.z;
                        if (z < -2.8) continue;
                        expect(
                            x >= -3.3 && x <= 3.3 && z <= 0.1,
                            `${message}: ${x}, ${z}`,
                        ).toBe(true);
                    }
                }
            }
        }
    });
});

function corners({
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
    return [-1, 1].flatMap((a) =>
        [-1, 1].map((b) => ({
            x:
                position.x +
                (a * forward.x * length) / 2 +
                (b * right.x * width) / 2,
            z:
                position.z +
                (a * forward.z * length) / 2 +
                (b * right.z * width) / 2,
        })),
    );
}
