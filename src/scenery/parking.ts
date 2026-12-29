import type { RoadPoint } from '#/roads/model';
import { toMapPoint, type MapPose } from '#/roadService/mapPose';
import { doConvexShapesOverlap } from '#/roadService/roadsidePlacement';
import {
    getSceneryPolygon,
    SCENERY_KINDS,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';

/**
 * Places a parked vehicle on the map. The heading is measured as in the traffic
 * simulation: zero looks along positive x.
 */
export interface ParkingPose {
    readonly headingRadians: number;
    readonly position: RoadPoint;
}

/**
 * Describes one space of a parking place.
 */
export interface ParkingSpace {
    /** Point in the aisle from which a vehicle turns into the space. */
    readonly aisle: ParkingPose | null;
    readonly pose: ParkingPose;
}

/**
 * Describes a driveway, a forecourt, or a parking lot that traffic can use.
 */
export interface ParkingPlace {
    /** Point at the edge of the road, looking away from the road. */
    readonly entrance: ParkingPose;
    readonly id: string;
    readonly spaces: readonly ParkingSpace[];
}

type LocalPoint = readonly [x: number, z: number];

/** Centre of the spaces beside a road, for each variant. */
const ROADSIDE_SPACES: Partial<
    Record<SceneryKind, readonly (readonly LocalPoint[])[]>
> = {
    'home-driveway': [
        [[0.62, 0]],
        [
            [0.38, 0],
            [0.86, 0],
        ],
    ],
    'shop-forecourt': [
        [
            [-0.1, 0.52],
            [0.4, 0.52],
            [0.9, 0.52],
        ],
    ],
};

/** The lot variant without static cars. */
const EMPTY_LOT_VARIANT: number = 2;
const LOT_SPACES_IN_ROW: number = 9;
const LOT_SPACE_WIDTH: number = 0.52;
const LOT_ROW_OFFSET: number = 1.1;

/**
 * Returns the objects of a map on which vehicles can park, by their ID.
 *
 * An empty parking lot needs a parking entrance that touches it.
 */
export function resolveParkingPlaces(
    scenery: readonly SceneryObject[],
): ReadonlyMap<string, ParkingPlace> {
    const entrances: readonly SceneryObject[] = scenery.filter(
        ({ kind }) => kind === 'parking-entrance',
    );

    return new Map(
        scenery
            .map((object) =>
                object.kind === 'parking-lot'
                    ? resolveLot(object, entrances)
                    : resolveRoadsidePlace(object),
            )
            .filter((place) => place !== null)
            .map((place) => [place.id, place]),
    );
}

function resolveRoadsidePlace(object: SceneryObject): ParkingPlace | null {
    const spaces = ROADSIDE_SPACES[object.kind]?.[object.variant];
    if (spaces === undefined) return null;

    const centerX: number =
        spaces.reduce((total, [x]) => total + x, 0) / spaces.length;

    return {
        entrance: createEntrance(object, centerX),
        id: object.id,
        spaces: spaces.map((point) => ({
            aisle: null,
            pose: createPose(object, point, 1),
        })),
    };
}

function resolveLot(
    lot: SceneryObject,
    entrances: readonly SceneryObject[],
): ParkingPlace | null {
    const entrance: SceneryObject | undefined = entrances.find((candidate) =>
        doConvexShapesOverlap(
            getSceneryPolygon(lot),
            getSceneryPolygon(candidate),
        ),
    );
    if (lot.variant !== EMPTY_LOT_VARIANT || entrance === undefined) {
        return null;
    }

    const entrancePose: ParkingPose = createEntrance(entrance, 0);

    return {
        entrance: entrancePose,
        id: lot.id,
        spaces: ([-1, 1] as const).flatMap((side) =>
            Array.from({ length: LOT_SPACES_IN_ROW }, (_, index) => {
                const x: number =
                    (index - (LOT_SPACES_IN_ROW - 1) / 2) * LOT_SPACE_WIDTH;

                return {
                    aisle: {
                        headingRadians: entrancePose.headingRadians,
                        position: toMapPoint(lot, x, 0),
                    },
                    pose: createPose(lot, [x, side * LOT_ROW_OFFSET], side),
                };
            }),
        ),
    };
}

function createEntrance(object: SceneryObject, x: number): ParkingPose {
    return createPose(
        object,
        [x, -SCENERY_KINDS[object.kind].footprint.depth / 2],
        1,
    );
}

/** Creates a pose that looks to the back, or to the front with side -1. */
function createPose(
    pose: MapPose,
    [x, z]: LocalPoint,
    side: -1 | 1,
): ParkingPose {
    const { rotationRadians } = pose;

    return {
        headingRadians: Math.atan2(
            Math.cos(rotationRadians) * side,
            Math.sin(rotationRadians) * side,
        ),
        position: toMapPoint(pose, x, z),
    };
}
