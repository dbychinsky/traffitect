import { describe, expect, it } from 'vitest';
import {
    BUSINESS_AISLE_HALF_WIDTH,
    BUSINESS_SITES,
    BUSINESS_SPACE_DEPTH,
    BUSINESS_SPACE_WIDTH,
    GROCERY_REAR_DOOR_X,
    GROCERY_REAR_PARKING_BACK,
    LOCAL_BUSINESS_KINDS,
    PHARMACY_AISLE_START_X,
    PHARMACY_AISLE_Z,
} from '#/scenery/localBusinessLayout';
import { resolveParkingPlaces } from '#/scenery/parking';
import type { SceneryObject } from '#/scenery/scenery';
import {
    createArrivalPath,
    createLotExitPath,
    sampleParkingPath,
} from '#/traffic/parking/parkingPath';
import { LARGEST_PASSENGER_CAR_DIMENSIONS } from '#/traffic/vehicles/vehicleTypes';

describe.each(LOCAL_BUSINESS_KINDS)('site of a %s', (kind) => {
    const {
        aisleX,
        building,
        buildingSide,
        centerZ = 0,
        depth,
        spaces,
        width,
    } = BUSINESS_SITES[kind];

    it('keeps the building and the aisle apart on the site', () => {
        if (kind === 'pharmacy') {
            expect(PHARMACY_AISLE_Z).toBeLessThan(
                spaces[0].z - BUSINESS_SPACE_DEPTH / 2,
            );
            expect(spaces[0].z).toBeLessThan(building.front);
            return;
        }

        const wall: number =
            buildingSide === 1 ? building.left : building.right;

        expect(building.left).toBeGreaterThan(-width / 2);
        expect(building.right).toBeLessThan(width / 2);
        expect(building.front).toBeGreaterThan(centerZ - depth / 2);
        expect(building.back).toBeLessThan(centerZ + depth / 2);
        expect((wall - aisleX) * buildingSide).toBeGreaterThan(
            BUSINESS_AISLE_HALF_WIDTH,
        );
        expect(Math.abs(aisleX) + BUSINESS_AISLE_HALF_WIDTH).toBeLessThan(
            width / 2,
        );
    });

    it('has a small parking beside the building', () => {
        if (kind === 'pharmacy') {
            expect(spaces).toHaveLength(6);
            expect(
                spaces.filter(({ isAccessible }) => isAccessible),
            ).toHaveLength(2);
            expect(spaces.every(({ z }) => z < building.front)).toBe(true);
            return;
        }

        expect(spaces.length).toBeGreaterThanOrEqual(5);
        expect(spaces.length).toBeLessThanOrEqual(13);
        expect(spaces.some(({ isAccessible }) => isAccessible)).toBe(true);
        for (const { x, z } of spaces) {
            const halfWidth: number =
                (kind === 'grocery-store'
                    ? BUSINESS_SPACE_WIDTH
                    : BUSINESS_SPACE_DEPTH) / 2;
            const halfDepth: number =
                (kind === 'grocery-store'
                    ? BUSINESS_SPACE_DEPTH
                    : BUSINESS_SPACE_WIDTH) / 2;
            const left: number = x - halfWidth;
            const right: number = x + halfWidth;

            expect(
                right <= building.left ||
                    left >= building.right ||
                    z - halfDepth >= building.back,
            ).toBe(true);
            expect(Math.max(-left, right)).toBeLessThan(width / 2);
            expect(Math.abs(z - centerZ) + halfDepth).toBeLessThan(depth / 2);
        }
    });

    it('offers its spaces to visitors when a driveway leads to it', () => {
        const site: SceneryObject = {
            id: 'site',
            kind,
            position: { x: 0, z: 2.3 + depth / 2 - centerZ },
            rotationRadians: 0,
            variant: 0,
        };
        const driveway: SceneryObject = {
            id: 'driveway',
            kind: 'station-apron',
            position: { x: aisleX, z: 1.525 },
            rotationRadians: 0,
            variant: 2,
        };

        expect(resolveParkingPlaces([site]).size).toBe(0);
        expect(
            resolveParkingPlaces([site, driveway]).get('site')?.spaces,
        ).toHaveLength(spaces.length);
    });
});

it('parks visitors in front of the pharmacy and drives straight from the street', () => {
    const pharmacy: SceneryObject = {
        id: 'pharmacy',
        kind: 'pharmacy',
        position: { x: 0, z: 0 },
        rotationRadians: 0,
        variant: 0,
    };
    const apron: SceneryObject = {
        id: 'apron',
        kind: 'station-apron',
        position: { x: 0, z: -4.655 },
        rotationRadians: 0,
        variant: 2,
    };
    const place = resolveParkingPlaces([pharmacy, apron]).get(pharmacy.id);

    expect(place?.spaces).toHaveLength(6);
    expect(place?.entrance.position.x).toBe(0);
    expect(place?.entrance.position.z).toBeCloseTo(-5.555);
    expect(place?.arrivalWaypoints?.[0].position).toEqual({
        x: PHARMACY_AISLE_START_X,
        z: PHARMACY_AISLE_Z,
    });
    expect(place?.departureWaypoints?.[0].position).toEqual({
        x: PHARMACY_AISLE_START_X,
        z: PHARMACY_AISLE_Z,
    });
    for (const { aisle, pose } of place?.spaces ?? []) {
        expect(aisle?.position.z).toBe(PHARMACY_AISLE_Z);
        expect(pose.position.z).toBeGreaterThan(aisle?.position.z ?? Infinity);
        expect(pose.headingRadians).toBeCloseTo(Math.PI / 2);
    }
});

it('puts the accessible grocery spaces beside the rear entrance', () => {
    const row = BUSINESS_SITES['grocery-store'].spaces.filter(
        ({ side }) => side === -1,
    );

    expect(row.map(({ isAccessible }) => isAccessible)).toEqual([
        false,
        false,
        false,
        false,
        true,
        true,
    ]);
    expect(row[5].x).toBeCloseTo(GROCERY_REAR_DOOR_X, 0);
});

it.each(['family-restaurant', 'grocery-store'] as const)(
    'keeps %s parking maneuvers clear of the rear curb',
    (kind) => {
        const site = BUSINESS_SITES[kind];
        const building: SceneryObject = {
            id: 'restaurant',
            kind,
            position: { x: 0, z: 2.3 + site.depth / 2 - (site.centerZ ?? 0) },
            rotationRadians: 0,
            variant: 0,
        };
        const driveway: SceneryObject = {
            id: 'driveway',
            kind: 'station-apron',
            position: { x: site.aisleX, z: 1.525 },
            rotationRadians: 0,
            variant: 2,
        };
        const place = resolveParkingPlaces([building, driveway]).get(
            building.id,
        );
        if (place === undefined)
            throw new Error('Expected restaurant parking.');
        const lanePose = {
            headingRadians: Math.PI / 2,
            position: { x: site.aisleX, z: 0.6 },
        };
        const curbFront: number =
            building.position.z +
            (kind === 'grocery-store'
                ? GROCERY_REAR_PARKING_BACK
                : (site.centerZ ?? 0) + site.depth / 2 - 0.26);
        const vehicle = LARGEST_PASSENGER_CAR_DIMENSIONS;
        for (const space of place.spaces) {
            const departure = createLotExitPath(place, space);
            if (departure === null)
                throw new Error('Expected a parking aisle.');
            for (const path of [
                createArrivalPath(lanePose, place, space),
                departure,
            ]) {
                for (let step = 0; step <= 200; step += 1) {
                    const pose = sampleParkingPath(path, step / 200);
                    const extent: number =
                        (Math.abs(Math.sin(pose.headingRadians)) *
                            vehicle.length) /
                            2 +
                        (Math.abs(Math.cos(pose.headingRadians)) *
                            vehicle.width) /
                            2;
                    expect(pose.position.z + extent).toBeLessThan(curbFront);
                }
            }
        }
    },
);
