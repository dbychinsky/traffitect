import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    addCurvedRoadSegment,
    createRoadNetwork,
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
} from '#/roads/network';
import {
    DEPOT_LOT,
    getDepotGates,
    getDepotLotPolygon,
    getDepotParkingSpaces,
    type RoadServiceDepot,
} from '#/roadService/depot';
import { getFrontDirection } from '#/roadService/mapPose';
import {
    createStartingFleet,
    SERVICE_VEHICLE_KINDS,
} from '#/roadService/serviceVehicles';
import {
    findDepotAtPoint,
    proposeDepotPlacement,
    resolveDepotDriveways,
    type DepotPlacement,
} from '#/roadService/depotPlacement';

const HALF_AREA_SIZE: number = 50;
const STEP: number = Math.PI / 12;
const ROAD: RoadNetwork = build([
    { x: -20, z: 0 },
    { x: 20, z: 0 },
]);

describe('depot model', () => {
    const depot: RoadServiceDepot = {
        id: 'depot-1',
        position: { x: 3, z: -4 },
        rotationRadians: 0.7,
        vehicles: createStartingFleet('depot-1'),
    };

    it('provides five separate parking spaces inside the lot', () => {
        const spaces = getDepotParkingSpaces(depot);

        expect(spaces.map(({ id }) => id)).toEqual([
            'space-1',
            'space-2',
            'space-3',
            'space-4',
            'space-5',
        ]);
        for (const { center, headingRadians } of spaces) {
            expect(findDepotAtPoint([depot], center)).toBe(depot);
            const front: RoadPoint = getFrontDirection(depot);
            expect(Math.cos(headingRadians)).toBeCloseTo(front.x);
            expect(Math.sin(headingRadians)).toBeCloseTo(front.z);
        }
        expect(distance(spaces[0].center, spaces[1].center)).toBeCloseTo(0.68);
    });

    it('parks one vehicle of each kind in its own space', () => {
        const { vehicles } = depot;

        expect(vehicles.map(({ kind }) => kind)).toEqual(SERVICE_VEHICLE_KINDS);
        expect(vehicles.map(({ parkingSpaceId }) => parkingSpaceId)).toEqual(
            getDepotParkingSpaces(depot).map(({ id }) => id),
        );
        expect(new Set(vehicles.map(({ id }) => id)).size).toBe(5);
        expect(
            vehicles.every(
                ({ depotId, state }) =>
                    depotId === depot.id && state === 'parked',
            ),
        ).toBe(true);
    });

    it('has both gates on the front edge', () => {
        const [frontLeft, frontRight] = getDepotLotPolygon(depot);
        const [entrance, exit] = getDepotGates(depot);

        expect(distance(frontLeft, frontRight)).toBeCloseTo(DEPOT_LOT.width);
        expect(entrance.kind).toBe('entrance');
        expect(exit.kind).toBe('exit');
        // Near-side traffic passes from left to right for a depot observer.
        expect(distance(frontLeft, entrance.left)).toBeLessThan(
            distance(frontLeft, exit.left),
        );
    });
});

describe('depot placement', () => {
    it.each<[string, RoadPoint, RoadPoint]>([
        ['south', { x: 0, z: 4 }, { x: 0, z: -1 }],
        ['north', { x: 0, z: -4 }, { x: 0, z: 1 }],
    ])('faces the road from the %s side', (_, pointer, front) => {
        const { depot, driveways, error } = propose(ROAD, pointer);

        expect(error).toBeNull();
        expect(getFrontDirection(depot).x).toBeCloseTo(front.x);
        expect(getFrontDirection(depot).z).toBeCloseTo(front.z);
        expect(driveways.map(({ kind }) => kind)).toEqual(['entrance', 'exit']);
        for (const { road, roadLeft } of driveways) {
            expect(road.segmentId).toBe(ROAD.segments[0].id);
            expect(Math.abs(roadLeft.z)).toBeCloseTo(0.625, 1);
        }
    });

    it.each<RoadProfile>([
        'one-way-one-lane',
        'two-lane',
        'four-lane',
        'asymmetric-1-forward-2-backward',
    ])('moves a depot off a %s road', (profile) => {
        const network = build(
            [
                { x: -20, z: 0 },
                { x: 20, z: 0 },
            ],
            profile,
        );

        expect(propose(network, { x: 0, z: 0.2 }).error).toBeNull();
    });

    it('connects beside a curved road', () => {
        const result = addCurvedRoadSegment(
            createRoadNetwork(),
            null,
            { x: -20, z: 0 },
            { x: 0, z: 14 },
            null,
            { x: 20, z: 0 },
            'two-lane',
        );
        if (!result.success) throw new Error(result.error);

        expect(propose(result.network, { x: 0, z: 10 }).error).toBeNull();
        expect(propose(result.network, { x: 0, z: 3 }).error).toBeNull();
    });

    it('accepts a small rotation and rejects a gate that misses the road', () => {
        expect(propose(ROAD, { x: 0, z: 4 }, STEP).error).toBeNull();
        expect(propose(ROAD, { x: 0, z: 4 }, 6 * STEP).error).toBe(
            'no-road-access',
        );
    });

    it('explains invalid places', () => {
        expect(propose(ROAD, { x: 0, z: 25 }).error).toBe('no-road-access');
        expect(propose(ROAD, { x: 21, z: 4 }).error).toBe('no-road-access');
        expect(propose(createRoadNetwork(), { x: 0, z: 0 }).error).toBe(
            'no-road-access',
        );
        expect(propose(ROAD, { x: 0, z: 49 }).error).toBe('outside-build-area');

        const { depot } = propose(ROAD, { x: 0, z: 4 });
        expect(propose(ROAD, { x: 3, z: 4 }, 0, [depot]).error).toBe(
            'overlaps-depot',
        );
        expect(propose(ROAD, { x: 8, z: 4 }, 0, [depot]).error).toBeNull();
        expect(propose(ROAD, { x: 0, z: -4 }, 0, [depot]).error).toBeNull();
    });

    it('keeps away from other roads and intersections', () => {
        const crossing = build(
            [
                { x: 0, z: 0 },
                { x: 0, z: 20 },
            ],
            'two-lane',
            ROAD,
        );

        expect(propose(crossing, { x: 1.5, z: 2 }).error).not.toBeNull();
        expect(propose(crossing, { x: 4.7, z: 3 }).error).toBe(
            'too-close-to-junction',
        );
        expect(propose(crossing, { x: 7, z: 3 }).error).toBeNull();
    });

    it('follows road edits after the placement', () => {
        const { depot } = propose(ROAD, { x: 0, z: 4 });
        const split = build(
            [
                { x: 0, z: 0 },
                { x: 0, z: -20 },
            ],
            'two-lane',
            ROAD,
        );

        const segmentIds = resolveDepotDriveways(split, depot).map(
            ({ road }) => road.segmentId,
        );
        expect(new Set(segmentIds).size).toBe(2);
        expect(
            split.segments
                .map(({ id }) => id)
                .filter((id) => segmentIds.includes(id)),
        ).toHaveLength(2);

        const removal = removeRoadSection(ROAD, ROAD.segments[0].id, {
            x: -1,
            z: 0,
        });
        if (!removal.success) throw new Error(removal.error);
        expect(
            resolveDepotDriveways(removal.network, depot).length,
        ).toBeLessThan(2);
        expect(resolveDepotDriveways(createRoadNetwork(), depot)).toEqual([]);
    });
});

function propose(
    network: RoadNetwork,
    pointer: RoadPoint,
    rotation: number = 0,
    depots: readonly RoadServiceDepot[] = [],
): DepotPlacement {
    return proposeDepotPlacement(
        network,
        depots,
        pointer,
        rotation,
        HALF_AREA_SIZE,
        'preview',
    );
}

function build(
    [start, end]: readonly [RoadPoint, RoadPoint],
    profile: RoadProfile = 'two-lane',
    network: RoadNetwork = createRoadNetwork(),
): RoadNetwork {
    const result = insertRoadSegment(network, null, start, null, end, profile);
    if (!result.success) throw new Error(result.error);

    return result.network;
}

function distance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}
