import type { RoadPoint } from '#/roads/model';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { toMapPoint, type MapPose } from '#/roadService/mapPose';
import { doConvexShapesOverlap } from '#/roadService/roadsidePlacement';
import {
    FIRE_YARD_BOUNDS,
    FIRE_YARD_DRIVEWAY_X,
    FIRE_YARD_SPACE_DEPTH,
    FIRE_YARD_SIDE_AISLE_X,
    FIRE_YARD_SIDE_ROW_X,
    FIRE_YARD_SIDE_SPACES,
} from '#/scenery/fireStationLayout';
import {
    BUSINESS_SITES,
    GROCERY_AISLE_Z,
    LOCAL_BUSINESS_KINDS,
    PHARMACY_AISLE_START_X,
    PHARMACY_AISLE_Z,
} from '#/scenery/localBusinessLayout';
import { FARM_AISLE_Z, FARM_SUPPLY_SITE } from '#/scenery/farmSupplyLayout';
import {
    MEDICAL_CENTER_AISLE_X,
    MEDICAL_CENTER_SPACES,
} from '#/scenery/medicalCenterLayout';
import {
    POLICE_STATION_AISLE_X,
    POLICE_STATION_SPACES,
    type PoliceStationSpaceUse,
} from '#/scenery/policeStationLayout';
import {
    getSceneryPolygon,
    getSceneryFootprint,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import {
    SHOPPING_CENTER_AISLE_Z,
    SHOPPING_CENTER_SPACES,
} from '#/scenery/shoppingCenterLayout';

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
    /**
     * Distance between the middle of the aisle and the lane on each side. Zero
     * means that all vehicles drive in the middle.
     */
    readonly laneOffset: number;
    /** Optional points that keep arrivals on the paved approach. */
    readonly arrivalWaypoints?: readonly ParkingPose[];
    /** Optional points that keep departures on the paved approach. */
    readonly departureWaypoints?: readonly ParkingPose[];
    /**
     * Way along the aisle past a space that a vehicle takes to back out of it,
     * where a building leaves less room than usual.
     */
    readonly reverseDistance?: number;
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
/** Vehicles that enter and leave a lot pass each other in the aisle. */
const LOT_LANE_OFFSET: number = 0.28;
const TO_BACK: LocalPoint = [0, 1];

/** Describes the spaces on both sides of an aisle. */
interface LotLayout {
    readonly entranceKind: SceneryKind;
    readonly spaces: readonly {
        readonly aisle: LocalPoint;
        readonly aisleDirection?: LocalPoint;
        readonly center: LocalPoint;
        /** Direction in which a parked vehicle looks. */
        readonly direction: LocalPoint;
    }[];
}

const EMPTY_LOT: LotLayout = {
    entranceKind: 'parking-entrance',
    spaces: ([-1, 1] as const).flatMap((side) =>
        Array.from({ length: LOT_SPACES_IN_ROW }, (_, index) => {
            const x: number =
                (index - (LOT_SPACES_IN_ROW - 1) / 2) * LOT_SPACE_WIDTH;

            return {
                aisle: [x, 0],
                center: [x, side * LOT_ROW_OFFSET],
                direction: [0, side],
            } as const;
        }),
    ),
};

const SHOPPING_CENTER_LOT: LotLayout = {
    // Flat, so a street that becomes wider covers its front.
    entranceKind: 'driveway',
    spaces: SHOPPING_CENTER_SPACES.map(({ side, x, z }) => ({
        aisle: [x, SHOPPING_CENTER_AISLE_Z],
        center: [x, z],
        direction: [0, side],
    })),
};

/** Visitors use every space that is not reserved for ambulances. */
const MEDICAL_CENTER_LOT: LotLayout = createMedicalCenterLot(false);
const AMBULANCE_LOT: LotLayout = createMedicalCenterLot(true);
const POLICE_VISITOR_LOT: LotLayout = createPoliceStationLot(
    'accessible',
    'visitor',
);
const PATROL_LOT: LotLayout = createPoliceStationLot('patrol');
const POLICE_EMERGENCY_LOT: LotLayout = createPoliceStationLot('emergency');
const FIRE_STATION_EMERGENCY_LOT: LotLayout = createAisleLot(
    FIRE_YARD_SIDE_AISLE_X,
    FIRE_YARD_SIDE_SPACES.filter(({ use }) => use === 'emergency').map(
        ({ z }) => ({ side: -1, x: FIRE_YARD_SIDE_ROW_X, z }),
    ),
);
const PHARMACY_LOT: LotLayout = {
    entranceKind: 'station-apron',
    spaces: BUSINESS_SITES.pharmacy.spaces.map(({ x, z }) => ({
        aisle: [x, PHARMACY_AISLE_Z] as const,
        aisleDirection: [1, 0] as const,
        center: [x, z] as const,
        direction: [0, 1] as const,
    })),
};

const BUSINESS_LOTS: ReadonlyMap<SceneryKind, LotLayout> = new Map(
    LOCAL_BUSINESS_KINDS.map((kind) => {
        const { aisleX, spaces } = BUSINESS_SITES[kind];

        return [
            kind,
            kind === 'grocery-store'
                ? {
                      entranceKind: 'station-apron',
                      spaces: spaces.map(({ x, z, side }) => ({
                          aisle: [x, GROCERY_AISLE_Z] as const,
                          aisleDirection: [-1, 0] as const,
                          center: [x, z] as const,
                          direction: [0, side] as const,
                      })),
                  }
                : kind === 'pharmacy'
                  ? PHARMACY_LOT
                  : createAisleLot(aisleX, spaces),
        ];
    }),
);
const FARM_SUPPLY_LOT: LotLayout = {
    entranceKind: 'station-apron',
    spaces: FARM_SUPPLY_SITE.spaces.map(({ x, z }) => ({
        aisle: [x, FARM_AISLE_Z],
        aisleDirection: [1, 0],
        center: [x, z],
        direction: [0, 1],
    })),
};

/** Marked spaces at the main entrance for vehicles on a call. */
const STOP_LOTS: Partial<Record<SceneryKind, LotLayout>> = {
    'fire-station-complex': FIRE_STATION_EMERGENCY_LOT,
    'police-station': POLICE_EMERGENCY_LOT,
};
/** Spaces that belong to the emergency vehicles of a building. */
const EMERGENCY_LOTS: Partial<Record<SceneryKind, LotLayout>> = {
    'medical-center': AMBULANCE_LOT,
    'police-station': PATROL_LOT,
};

/**
 * Returns the objects of a map on which vehicles can park, by their ID.
 *
 * An empty parking lot needs a parking entrance that touches it, and a shopping
 * center needs a driveway. A medical center, a police station, and a small
 * business need a station apron.
 */
export function resolveParkingPlaces(
    scenery: readonly SceneryObject[],
): ReadonlyMap<string, ParkingPlace> {
    return new Map(
        scenery
            .map((object) => {
                const layout: LotLayout | null = getLotLayout(object);

                return layout === null
                    ? resolveRoadsidePlace(object)
                    : resolveLot(object, layout, scenery);
            })
            .filter((place) => place !== null)
            .map((place) => [place.id, place]),
    );
}

/** Describes how emergency vehicles enter and leave the site of their base. */
export interface EmergencySite {
    /** Second way to the street, or null without one. */
    readonly exit: ParkingPlace | null;
    /** Contains the reserved spaces and the entrance at the aisle. */
    readonly place: ParkingPlace;
}

/** Returns null for a building without a base or a paved way to the street. */
export function resolveEmergencySite(
    base: SceneryObject,
    scenery: readonly SceneryObject[],
): EmergencySite | null {
    const layout: LotLayout | undefined = EMERGENCY_LOTS[base.kind];
    if (layout === undefined) return null;

    const place: ParkingPlace | null = resolveLot(base, layout, scenery);
    if (place === null) return null;

    const [, exit] = findLotEntrances(base, layout, scenery);

    return {
        exit:
            exit === undefined
                ? null
                : {
                      ...place,
                      entrance: createEntrance(exit, 0),
                      laneOffset: 0,
                  },
        place,
    };
}

/** The apron variant that is wide enough to stop on it. */
const WIDE_APRON_VARIANT: number = 0;
/** The porch of a fire station is close behind its red space. */
const FIRE_STOP_REVERSE_DISTANCE: number = 0.3;
/** Stands before the doors with the rear off the sidewalk. */
const APRON_STOP: LocalPoint = [0, -0.115];

/**
 * Returns the place for emergency vehicles at the main entrance of a building:
 * a marked space or a wide apron. Returns null without one.
 */
export function resolveEmergencyStop(
    building: SceneryObject,
    scenery: readonly SceneryObject[],
): ParkingPlace | null {
    const layout: LotLayout | undefined = STOP_LOTS[building.kind];
    if (layout !== undefined) {
        const lot: ParkingPlace | null = resolveLot(building, layout, scenery);

        if (lot === null) return null;
        const maneuvers =
            building.kind === 'fire-station-complex'
                ? {
                      ...createFireStationWaypoints(building),
                      reverseDistance: FIRE_STOP_REVERSE_DISTANCE,
                  }
                : {};
        return { ...lot, ...maneuvers, id: `${building.id}-stop` };
    }

    const apron: SceneryObject | undefined = scenery.find(
        (candidate) =>
            candidate.kind === 'station-apron' &&
            candidate.variant === WIDE_APRON_VARIANT &&
            doConvexShapesOverlap(
                getSceneryPolygon(building),
                getSceneryPolygon(candidate),
            ),
    );

    return apron === undefined
        ? null
        : {
              entrance: createEntrance(apron, 0),
              id: `${building.id}-stop`,
              laneOffset: 0,
              spaces: [
                  {
                      aisle: null,
                      pose: createParkingPose(apron, APRON_STOP, TO_BACK),
                  },
              ],
          };
}

function createFireStationWaypoints(
    building: SceneryObject,
): Pick<ParkingPlace, 'arrivalWaypoints' | 'departureWaypoints'> {
    const z: number = FIRE_YARD_BOUNDS.front + FIRE_YARD_SPACE_DEPTH + 1;
    return {
        arrivalWaypoints: [
            createParkingPose(
                building,
                [FIRE_YARD_DRIVEWAY_X - LOT_LANE_OFFSET, z],
                [0, 1],
            ),
        ],
        departureWaypoints: [
            createParkingPose(
                building,
                [FIRE_YARD_DRIVEWAY_X + LOT_LANE_OFFSET, z],
                [0, -1],
            ),
        ],
    };
}

function resolveRoadsidePlace(object: SceneryObject): ParkingPlace | null {
    const spaces = ROADSIDE_SPACES[object.kind]?.[object.variant];
    if (spaces === undefined) return null;

    const centerX: number =
        spaces.reduce((total, [x]) => total + x, 0) / spaces.length;

    return {
        entrance: createEntrance(object, centerX),
        id: object.id,
        laneOffset: 0,
        spaces: spaces.map((point) => ({
            aisle: null,
            pose: createParkingPose(object, point, TO_BACK),
        })),
    };
}

function resolveLot(
    lot: SceneryObject,
    layout: LotLayout,
    scenery: readonly SceneryObject[],
): ParkingPlace | null {
    const { spaces } = layout;
    const [entrance] = findLotEntrances(lot, layout, scenery);
    if (entrance === undefined) return null;

    const entrancePose: ParkingPose = createEntrance(entrance, 0);

    return {
        entrance: entrancePose,
        id: lot.id,
        laneOffset: LOT_LANE_OFFSET,
        ...(lot.kind === 'grocery-store'
            ? createGroceryWaypoints(lot)
            : lot.kind === 'pharmacy'
              ? createPharmacyWaypoints(lot)
              : lot.kind === 'hardware-store' && lot.variant === 1
                ? createFarmWaypoints(lot)
                : {}),
        spaces: spaces.map(({ aisle, aisleDirection, center, direction }) => ({
            aisle: {
                headingRadians:
                    aisleDirection === undefined
                        ? entrancePose.headingRadians
                        : createParkingPose(lot, aisle, aisleDirection)
                              .headingRadians,
                position: toMapPoint(lot, ...aisle),
            },
            pose: createParkingPose(lot, center, direction),
        })),
    };
}

function createGroceryWaypoints(
    building: SceneryObject,
): Pick<ParkingPlace, 'arrivalWaypoints' | 'departureWaypoints'> {
    const { aisleX } = BUSINESS_SITES['grocery-store'];
    return {
        arrivalWaypoints: [
            createParkingPose(
                building,
                [aisleX - LOT_LANE_OFFSET, 3.3],
                [0, 1],
            ),
            createParkingPose(
                building,
                [1.25, GROCERY_AISLE_Z - LOT_LANE_OFFSET],
                [-1, 0],
            ),
        ],
        departureWaypoints: [
            createParkingPose(
                building,
                [1.15, GROCERY_AISLE_Z + LOT_LANE_OFFSET],
                [1, 0],
            ),
            createParkingPose(
                building,
                [aisleX + LOT_LANE_OFFSET, 3.7],
                [0, -1],
            ),
        ],
    };
}

function createFarmWaypoints(
    building: SceneryObject,
): Pick<ParkingPlace, 'arrivalWaypoints' | 'departureWaypoints'> {
    const { aisleX } = FARM_SUPPLY_SITE;
    return {
        arrivalWaypoints: [
            createParkingPose(
                building,
                [aisleX - LOT_LANE_OFFSET, -2.25],
                [0, 1],
            ),
            createParkingPose(
                building,
                [-2.4, FARM_AISLE_Z + LOT_LANE_OFFSET],
                [1, 0],
            ),
        ],
        departureWaypoints: [
            createParkingPose(
                building,
                [-2.2, FARM_AISLE_Z - LOT_LANE_OFFSET],
                [-1, 0],
            ),
            createParkingPose(
                building,
                [aisleX + LOT_LANE_OFFSET, -2.3],
                [0, -1],
            ),
        ],
    };
}

function createPharmacyWaypoints(
    building: SceneryObject,
): Pick<ParkingPlace, 'arrivalWaypoints' | 'departureWaypoints'> {
    return {
        arrivalWaypoints: [
            createParkingPose(
                building,
                [PHARMACY_AISLE_START_X, PHARMACY_AISLE_Z],
                [1, 0],
            ),
        ],
        departureWaypoints: [
            createParkingPose(
                building,
                [PHARMACY_AISLE_START_X, PHARMACY_AISLE_Z],
                [-1, 0],
            ),
        ],
    };
}

/**
 * Returns the ways to the street. A site can have a second exit, so the one at
 * the aisle comes first.
 */
function findLotEntrances(
    lot: SceneryObject,
    { entranceKind, spaces }: LotLayout,
    scenery: readonly SceneryObject[],
): readonly SceneryObject[] {
    const aislePoint: RoadPoint = toMapPoint(lot, ...spaces[0].aisle);

    return scenery
        .filter(
            (candidate) =>
                candidate.kind === entranceKind &&
                doConvexShapesOverlap(
                    getSceneryPolygon(lot),
                    getSceneryPolygon(candidate),
                ),
        )
        .sort(
            (first, second) =>
                calculateDistance(first.position, aislePoint) -
                calculateDistance(second.position, aislePoint),
        );
}

function createMedicalCenterLot(isForAmbulances: boolean): LotLayout {
    return createAisleLot(
        MEDICAL_CENTER_AISLE_X,
        MEDICAL_CENTER_SPACES.filter(
            ({ isReserved }) => isReserved === isForAmbulances,
        ),
    );
}

function createPoliceStationLot(
    ...uses: readonly PoliceStationSpaceUse[]
): LotLayout {
    return createAisleLot(
        POLICE_STATION_AISLE_X,
        POLICE_STATION_SPACES.filter(({ use }) => uses.includes(use)),
    );
}

/** Creates a lot whose aisle leads away from the street. */
function createAisleLot(
    aisleX: number,
    spaces: readonly {
        readonly side: -1 | 1;
        readonly x: number;
        readonly z: number;
    }[],
): LotLayout {
    return {
        entranceKind: 'station-apron',
        spaces: spaces.map(({ side, x, z }) => ({
            aisle: [aisleX, z],
            center: [x, z],
            direction: [side, 0],
        })),
    };
}

function getLotLayout({ kind, variant }: SceneryObject): LotLayout | null {
    if (kind === 'hardware-store' && variant === 1) return FARM_SUPPLY_LOT;
    if (kind === 'department-store') return SHOPPING_CENTER_LOT;
    if (kind === 'medical-center') return MEDICAL_CENTER_LOT;
    if (kind === 'police-station') return POLICE_VISITOR_LOT;

    return kind === 'parking-lot' && variant === EMPTY_LOT_VARIANT
        ? EMPTY_LOT
        : (BUSINESS_LOTS.get(kind) ?? null);
}

function createEntrance(object: SceneryObject, x: number): ParkingPose {
    const { centerZ = 0, depth } = getSceneryFootprint(object);
    return createParkingPose(object, [x, centerZ - depth / 2], TO_BACK);
}

/** Creates a pose that looks in a local direction of its object. */
export function createParkingPose(
    pose: MapPose,
    [x, z]: LocalPoint,
    [directionX, directionZ]: LocalPoint,
): ParkingPose {
    const cos: number = Math.cos(pose.rotationRadians);
    const sin: number = Math.sin(pose.rotationRadians);

    return {
        headingRadians: Math.atan2(
            directionZ * cos - directionX * sin,
            directionZ * sin + directionX * cos,
        ),
        position: toMapPoint(pose, x, z),
    };
}
