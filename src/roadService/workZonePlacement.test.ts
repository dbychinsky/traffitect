import { describe, expect, it } from 'vitest';
import {
    getRoadMaximumPavementOffset,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
} from '#/roads/network';
import type { RoadServiceDepot } from '#/roadService/depot';
import { proposeDepotPlacement } from '#/roadService/depotPlacement';
import { getFootprintPolygon, toMapPoint } from '#/roadService/mapPose';
import {
    findAvailableServiceCar,
    findWorkingVehicle,
    finishWork,
    getWorkZoneVehicleHeading,
    startWork,
    WORK_ZONE_CONES,
    WORK_ZONE_FOOTPRINT,
} from '#/roadService/workZone';
import {
    findWorkZoneDepotAtPoint,
    proposeWorkZone,
} from '#/roadService/workZonePlacement';

const HALF_AREA_SIZE: number = 50;
const SIDEWALK_WIDTH: number = 0.325;
const ROAD: RoadNetwork = build({ x: -20, z: 0 }, { x: 20, z: 0 });

describe('work zone placement', () => {
    it.each<[RoadProfile, number]>([
        ['one-way-one-lane', 1],
        ['two-lane', 1],
        ['four-lane', -1],
    ])('lies along a %s road behind the sidewalk', (profile, side) => {
        const network = build({ x: -20, z: 0 }, { x: 20, z: 0 }, profile);
        const pavement: number = getRoadMaximumPavementOffset(profile);
        // Also when the player points at the road itself.
        for (const z of [0.1, 2, 4]) {
            const { error, zone } = propose({ x: 3, z: z * side }, network);

            expect(error).toBeNull();
            expect(zone.position.x).toBeCloseTo(3);
            expect(Math.sin(getWorkZoneVehicleHeading(zone))).toBeCloseTo(0);
            const nearestEdge: number = Math.min(
                ...getFootprintPolygon(zone, WORK_ZONE_FOOTPRINT).map(
                    (corner) => corner.z * side,
                ),
            );
            expect(nearestEdge).toBeGreaterThan(pavement + SIDEWALK_WIDTH);
            expect(nearestEdge).toBeLessThan(pavement + 0.6);
        }
    });

    it('keeps every cone inside the zone', () => {
        for (const { x, z } of WORK_ZONE_CONES) {
            expect(Math.abs(x)).toBeLessThan(WORK_ZONE_FOOTPRINT.width / 2);
            expect(Math.abs(z)).toBeLessThan(WORK_ZONE_FOOTPRINT.depth / 2);
        }
    });

    it('fits beside an intersection but not on a crossing road', () => {
        const crossing = build(
            { x: 0, z: 0 },
            { x: 0, z: 20 },
            'two-lane',
            ROAD,
        );

        expect(propose({ x: 2.4, z: 1.4 }, crossing).error).toBeNull();
        expect(propose({ x: 1, z: 1.4 }, crossing).error).not.toBeNull();
    });

    it('explains invalid places', () => {
        const depot = createDepot('depot-1', { x: 0, z: 4 });

        expect(propose({ x: 0, z: 20 }).error).toBe('no-road-nearby');
        expect(propose({ x: 0, z: 0 }, createRoadNetwork()).error).toBe(
            'no-road-nearby',
        );
        expect(proposeWorkZone(ROAD, [], { x: 15, z: 2 }, 15).error).toBe(
            'outside-build-area',
        );
        // The lot and its driveways stay free.
        for (const x of [-2.9, 0, 2.9]) {
            expect(propose({ x, z: 1.4 }, ROAD, [depot]).error).toBe(
                'overlaps-depot',
            );
        }
        expect(propose({ x: 0, z: -1.4 }, ROAD, [depot]).error).toBeNull();
    });

    it('keeps work zones and depots apart', () => {
        const zone = propose({ x: 10, z: 2 }).zone;
        const depot = startWork(createDepot('depot-1', { x: 0, z: 4 }), zone);

        expect(propose({ x: 11, z: 2 }, ROAD, [depot]).error).toBe(
            'overlaps-work-zone',
        );
        expect(propose({ x: 12.5, z: 2 }, ROAD, [depot]).error).toBeNull();
        expect(proposeDepot({ x: 11, z: 4 }, [depot]).error).toBe(
            'overlaps-work-zone',
        );
        expect(findWorkZoneDepotAtPoint([depot], zone.position)).toBe(depot);
        expect(
            findWorkZoneDepotAtPoint([depot], toMapPoint(zone, 1.2, 0)),
        ).toBeNull();
    });
});

describe('service car work', () => {
    it('makes the car busy until the work is finished', () => {
        const depot = createDepot('depot-1', { x: 0, z: 4 });
        const zone = propose({ x: 10, z: 2 }).zone;
        const working = startWork(depot, zone);

        expect(findAvailableServiceCar(working)).toBeNull();
        expect(findWorkingVehicle(working)).toEqual({
            ...findAvailableServiceCar(depot),
            state: 'working',
            workZone: zone,
        });
        // A busy car cannot start other work.
        expect(startWork(working, propose({ x: -10, z: 2 }).zone)).toBe(
            working,
        );
        expect(finishWork(working)).toEqual(depot);
        expect(finishWork(depot)).toBe(depot);
    });
});

function propose(
    point: RoadPoint,
    network: RoadNetwork = ROAD,
    depots: readonly RoadServiceDepot[] = [],
) {
    return proposeWorkZone(network, depots, point, HALF_AREA_SIZE);
}

function proposeDepot(
    point: RoadPoint,
    depots: readonly RoadServiceDepot[] = [],
    id: string = 'depot-2',
) {
    return proposeDepotPlacement(ROAD, depots, point, 0, HALF_AREA_SIZE, id);
}

function createDepot(id: string, point: RoadPoint): RoadServiceDepot {
    const { depot, error } = proposeDepot(point, [], id);
    expect(error).toBeNull();

    return depot;
}

function build(
    start: RoadPoint,
    end: RoadPoint,
    profile: RoadProfile = 'two-lane',
    network: RoadNetwork = createRoadNetwork(),
): RoadNetwork {
    const result = insertRoadSegment(network, null, start, null, end, profile);
    if (!result.success) throw new Error(result.error);

    return result.network;
}
