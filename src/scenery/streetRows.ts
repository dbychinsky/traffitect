import { getDetachedHouseSite } from '#/scenery/detachedHouseLayout';
import type { RoadPoint } from '#/roads/model';
import { toMapPoint } from '#/roadService/mapPose';
import {
    createObject,
    getTreeKind,
    tryPlaces,
    type GreeneryItem,
    type PlaceItem,
} from '#/scenery/greenery';
import { getNoise } from '#/scenery/landNoise';
import { FARM_SUPPLY_SITE } from '#/scenery/farmSupplyLayout';
import {
    BUSINESS_SITES,
    LOCAL_BUSINESS_KINDS,
} from '#/scenery/localBusinessLayout';
import {
    getSceneryFootprint,
    HEDGE_SEGMENT_LENGTH,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import { SHOPPING_CENTER_BUILDING } from '#/scenery/shoppingCenterLayout';
import type { SiteArea } from '#/scenery/siteArea';
import { getUsedPolygons } from '#/scenery/siteGround';

/*
 * The composition of a row of neighbouring sites along a street. Neighbours
 * share one clipped hedge with a group of plants at each end, and one belt of
 * trees closes the back of the row. A site without neighbours is not a row.
 */

const ROW_KINDS: ReadonlySet<SceneryKind> = new Set([
    ...LOCAL_BUSINESS_KINDS,
    'department-store',
    'fire-station-complex',
]);

/** Sites farther apart than this are not neighbours. */
const MAXIMUM_GAP: number = 2.4;
/** Neighbours overlap by at least this depth. */
const MINIMUM_SHARED_DEPTH: number = 1.5;
/** The last site of a row has its hedge this far from its ground. */
const OUTER_MARGIN: number = 0.45;
/** Room for the group of plants before the hedge. */
const HEDGE_START: number = 1.05;
const BELT_STEP: number = 1.25;
/** Distance from a site to the middle of the belt behind it. */
const BELT_SETBACK: number = 0.65;
/** The belt owns the ground up to this distance behind a site. */
const BELT_DEPTH: number = 2.2;

interface RowSite {
    readonly object: SceneryObject;
    /** Bounds of the ground in use, in the coordinates of the object. */
    readonly used: SiteArea;
}

type Member = readonly [item: GreeneryItem, x: number, z: number];

/** Before the hedge, at the street. */
const FRONT_GROUP: readonly Member[] = [
    ['tree', 0, 0.55],
    ['shrub', -0.22, 0.02],
    ['shrub', 0.22, -0.02],
];
/** Sites whose front lawn has trees, also without neighbours. */
const LAWN_KINDS: ReadonlySet<SceneryKind> = new Set([
    ...ROW_KINDS,
    'medical-center',
    'police-station',
]);
/** Depth of a lawn on both sides of the front edge of a site. */
const LAWN_RANGE: readonly [front: number, back: number] = [-1.05, 0.95];
/** Distances between two trees on a lawn. */
const LAWN_TREE_GAPS: readonly [shortest: number, longest: number] = [0.8, 1.5];
/** The next place after one without room. */
const LAWN_STEP: number = 0.2;
/** Depths at which a tree looks for room. */
const LAWN_ATTEMPTS: number = 8;
/** Trees stay this far inside the ends of a building, so its front shows. */
const FRONT_TREE_MARGIN: number = 0.1;
/** Distance from the middle of a site to the far edge of its sidewalk. */
const FRONT_DEPTH: number = 5.5;
/** First variant of the houses that keep their fronts free of trees. */
const NEWER_HOUSE_VARIANT: number = 4;
/** Corner of the pharmacy with its doors and its sign. */
const PHARMACY_ENTRANCE: Pick<SiteArea, 'left' | 'right'> = {
    left: BUSINESS_SITES.pharmacy.building.right - 1.05,
    right: BUSINESS_SITES.pharmacy.building.right,
};
/** Trees may stand this close to the wall between two shops of a row. */
const PARTY_WALL_REACH: number = 0.18;
/** Number of shops side by side in a building with separate fronts. */
const SHOP_COUNTS: Partial<Record<SceneryKind, number>> = {
    'local-shops': 4,
};
/** Places for the shrubs beside a tree. */
const LAWN_SHRUBS: readonly (readonly [x: number, z: number])[] = [
    [0.5, 0.08],
    [-0.42, 0.3],
];

/** Where the hedge meets the belt. */
const END_GROUP: readonly Member[] = [
    ['tree', 0, 0.3],
    ['shrub', -0.45, 0.2],
    ['shrub', 0.45, 0.35],
];
const BELT_GROUP: readonly Member[] = [
    ['tree', 0, 0],
    ['tree', 0.55, 0.55],
    ['shrub', 0.45, -0.12],
    ['shrub', -0.22, 0.45],
    ['shrub', 0.1, 0.86],
];

/**
 * Plants the rows of a map and returns whether a point belongs to one, so
 * that no other greenery is scattered there.
 */
export function plantRows(
    scenery: readonly SceneryObject[],
    place: PlaceItem,
): (point: RoadPoint) => boolean {
    const sites: readonly RowSite[] = scenery
        .filter(({ kind }) => ROW_KINDS.has(kind))
        .map((object) => ({
            object,
            used: getBounds(object, getUsedPolygons(object).flat()),
        }));
    const claims: { object: SceneryObject; area: SiteArea }[] = [];

    for (const site of sites) {
        const before: SiteArea | undefined = findNeighbour(site, sites, -1);
        const after: SiteArea | undefined = findNeighbour(site, sites, 1);
        if (before === undefined && after === undefined) continue;
        const { object, used } = site;
        const { centerZ = 0, depth } = getSceneryFootprint(object);
        const front: number = centerZ - depth / 2;
        const left: number =
            before === undefined
                ? used.left - OUTER_MARGIN
                : (before.right + used.left) / 2;
        const right: number =
            after === undefined
                ? used.right + OUTER_MARGIN
                : (used.right + after.left) / 2;

        // The left site of two neighbours plants their hedge.
        plantBoundary(
            object,
            `row:${object.id}:after`,
            right,
            front,
            after === undefined ? used.back : Math.min(used.back, after.back),
            place,
        );
        if (before === undefined) {
            plantBoundary(
                object,
                `row:${object.id}:before`,
                left,
                front,
                used.back,
                place,
            );
        }
        plantBelt(object, left, right, used.back, place);
        claims.push({
            object,
            area: {
                back: used.back + BELT_DEPTH,
                front: front + LAWN_RANGE[0],
                left: left - OUTER_MARGIN,
                right: right + OUTER_MARGIN,
            },
        });
    }

    return (point) =>
        claims.some(({ area, object }) => {
            const { x, z } = toLocalPoint(object, point);

            return (
                x >= area.left &&
                x <= area.right &&
                z >= area.front &&
                z <= area.back
            );
        });
}

function toLocalPoint(
    { position, rotationRadians }: SceneryObject,
    point: RoadPoint,
): RoadPoint {
    const cosine: number = Math.cos(rotationRadians);
    const sine: number = Math.sin(rotationRadians);
    const x: number = point.x - position.x;
    const z: number = point.z - position.z;

    return { x: x * cosine - z * sine, z: x * sine + z * cosine };
}

function getBounds(
    object: SceneryObject,
    points: readonly RoadPoint[],
): SiteArea {
    const local: readonly RoadPoint[] = points.map((point) =>
        toLocalPoint(object, point),
    );

    return {
        back: Math.max(...local.map(({ z }) => z)),
        front: Math.min(...local.map(({ z }) => z)),
        left: Math.min(...local.map(({ x }) => x)),
        right: Math.max(...local.map(({ x }) => x)),
    };
}

/** Returns the bounds of the next site on one side that faces the same way. */
function findNeighbour(
    { object, used }: RowSite,
    sites: readonly RowSite[],
    side: -1 | 1,
): SiteArea | undefined {
    const getGap = (other: SiteArea): number =>
        side === 1 ? other.left - used.right : used.left - other.right;

    return sites
        .filter(
            (other) =>
                other.object !== object &&
                Math.cos(
                    other.object.rotationRadians - object.rotationRadians,
                ) > 0.99,
        )
        .map((other) => getBounds(object, getUsedPolygons(other.object).flat()))
        .filter(
            (other) =>
                getGap(other) > 0 &&
                getGap(other) <= MAXIMUM_GAP &&
                Math.min(used.back, other.back) -
                    Math.max(used.front, other.front) >
                    MINIMUM_SHARED_DEPTH,
        )
        .sort((first, second) => getGap(first) - getGap(second))[0];
}

/** Plants one hedge from the street to the back with its two groups. */
function plantBoundary(
    object: SceneryObject,
    id: string,
    x: number,
    front: number,
    back: number,
    place: PlaceItem,
): void {
    plantGroup(object, `${id}:front`, x, front, FRONT_GROUP, place, 0);
    const start: number = front + HEDGE_START;
    const count: number = Math.floor((back - start) / HEDGE_SEGMENT_LENGTH);
    for (let index: number = 0; index < count; index += 1) {
        const segmentId: string = `${id}:hedge:${index}`;
        const position: RoadPoint = toMapPoint(
            object,
            x,
            start + (index + 0.5) * HEDGE_SEGMENT_LENGTH,
        );
        place(
            createObject(
                segmentId,
                'hedge',
                position,
                object.rotationRadians + Math.PI / 2,
            ),
            'hedge',
        );
    }
    plantGroup(object, `${id}:end`, x, back, END_GROUP, place, 0.08);
}

/**
 * Plants the lawns between the sidewalk and the sites. Driveways and walks
 * divide them, so a tree stands wherever the next one has room.
 */
export function plantLawns(
    scenery: readonly SceneryObject[],
    place: PlaceItem,
): void {
    for (const object of scenery) {
        if (!LAWN_KINDS.has(object.kind)) continue;
        const { left, right } = getBounds(
            object,
            getUsedPolygons(object).flat(),
        );
        const { centerZ = 0, depth } = getSceneryFootprint(object);
        const front: number = centerZ - depth / 2;
        const [shortest, longest] = LAWN_TREE_GAPS;
        const end: number = right + OUTER_MARGIN;

        for (let x: number = left - OUTER_MARGIN; x <= end;) {
            // The name follows the place, so a change nearby does not spread.
            const id: string = `lawn:${object.id}:${Math.round(x / LAWN_STEP)}`;
            x +=
                !isBeforeFront(object, x) &&
                plantLawnTree(object, id, x, front, place)
                    ? shortest + getNoise(`${id}:gap`) * (longest - shortest)
                    : LAWN_STEP;
        }
    }
}

/**
 * Returns a check whether a tree along the street would hide the front of a
 * shop or a house. Such a tree moves along the street or stays away.
 */
export function createFrontCheck(
    scenery: readonly SceneryObject[],
): (point: RoadPoint) => boolean {
    const fronts = scenery.flatMap((object) => {
        const building = getOpenFront(object.kind, object.variant);

        return building === undefined ? [] : [{ building, object }];
    });

    return (point) =>
        fronts.some(({ building: { left, right }, object }) => {
            const { x, z } = toLocalPoint(object, point);

            return (
                x > left + FRONT_TREE_MARGIN &&
                x < right - FRONT_TREE_MARGIN &&
                z < 0 &&
                z > -FRONT_DEPTH
            );
        });
}

/** Returns whether a tree would hide the windows and the sign of a shop. */
function isBeforeFront({ kind, variant }: SceneryObject, x: number): boolean {
    const building = getOpenFront(kind, variant);
    if (building === undefined) return false;
    const { left, right } = building;
    if (x < left + FRONT_TREE_MARGIN || x > right - FRONT_TREE_MARGIN) {
        return false;
    }
    const width: number = (right - left) / (SHOP_COUNTS[kind] ?? 1);
    const distance: number = (x - left) % width;

    return Math.min(distance, width - distance) > PARTY_WALL_REACH;
}

function getOpenFront(
    kind: SceneryKind,
    variant: number,
): Pick<SiteArea, 'left' | 'right'> | undefined {
    // The approved grocery store keeps its own composition of trees.
    if (kind === 'grocery-store') return undefined;
    // The houses of the newer street show their fronts; the four older lots
    // keep the trees that they were approved with.
    if (kind === 'detached-house') {
        return variant < NEWER_HOUSE_VARIANT
            ? undefined
            : getDetachedHouseSite(variant).building;
    }
    if (kind === 'department-store') return SHOPPING_CENTER_BUILDING;
    if (kind === 'hardware-store' && variant === 1) {
        return FARM_SUPPLY_SITE.building;
    }
    // The parking already opens the pharmacy; only its entrance needs a view.
    if (kind === 'pharmacy') return PHARMACY_ENTRANCE;
    const business = LOCAL_BUSINESS_KINDS.find((other) => other === kind);

    return business === undefined
        ? undefined
        : BUSINESS_SITES[business].building;
}

/** Plants a tree with its shrubs, and returns whether it has room. */
function plantLawnTree(
    object: SceneryObject,
    id: string,
    x: number,
    front: number,
    place: PlaceItem,
): boolean {
    const [nearest, farthest] = LAWN_RANGE;
    let trunk: number | null = null;
    const first: number = getNoise(`${id}:z`);
    for (let attempt: number = 0; attempt < LAWN_ATTEMPTS; attempt += 1) {
        // Every try is at another depth, and together they cover the lawn.
        const share: number = (first + attempt / LAWN_ATTEMPTS) % 1;
        const z: number = front + nearest + share * (farthest - nearest);
        const position: RoadPoint = toMapPoint(object, x, z);
        const isPlaced: boolean = place(
            createObject(
                id,
                // Slim crowns stand between the fronts of two shops.
                SHOP_COUNTS[object.kind] === undefined
                    ? getTreeKind(id, position, 0)
                    : 'birch-tree',
                position,
            ),
            'lawn-tree',
        );
        if (isPlaced) {
            trunk = z;
            break;
        }
    }
    if (trunk === null) return false;

    for (const [index, [dx, dz]] of LAWN_SHRUBS.entries()) {
        const shrubId: string = `${id}:shrub:${index}`;
        if (getNoise(`${shrubId}:left-out`) < 0.4) continue;
        place(
            createObject(
                shrubId,
                'shrub',
                toMapPoint(object, x + dx, trunk + dz),
            ),
            'shrub',
        );
    }

    return true;
}

/** Closes the back of a site with overlapping groups of trees. */
function plantBelt(
    object: SceneryObject,
    left: number,
    right: number,
    back: number,
    place: PlaceItem,
): void {
    const count: number = Math.max(1, Math.floor((right - left) / BELT_STEP));
    const step: number = (right - left) / count;
    for (let index: number = 0; index < count; index += 1) {
        const id: string = `row:${object.id}:belt:${index}`;
        const x: number =
            left + (index + 0.3) * step + (getNoise(`${id}:x`) - 0.5) * 0.3;
        const z: number = back + BELT_SETBACK + getNoise(`${id}:z`) * 0.35;
        plantGroup(object, id, x, z, BELT_GROUP, place, 0.16);
    }
}

function plantGroup(
    object: SceneryObject,
    id: string,
    x: number,
    z: number,
    members: readonly Member[],
    place: PlaceItem,
    jitter: number,
): void {
    members.forEach(([item, dx, dz], index) => {
        const memberId: string = `${id}:${index}`;
        const getPosition = (attempt: number): RoadPoint =>
            toMapPoint(
                object,
                x +
                    dx +
                    (getNoise(`${memberId}:x:${attempt}`) - 0.5) *
                        (jitter + attempt * 0.12),
                z +
                    dz +
                    (getNoise(`${memberId}:z:${attempt}`) - 0.5) *
                        (jitter + attempt * 0.12),
            );
        // Every few groups have a conifer for a darker accent.
        const distance: number = getNoise(`${id}:conifer`) < 0.3 ? 4 : 0;

        tryPlaces((attempt) => {
            const position: RoadPoint = getPosition(attempt);

            return place(
                createObject(
                    memberId,
                    item === 'tree'
                        ? getTreeKind(memberId, position, distance)
                        : 'shrub',
                    position,
                ),
                item,
            );
        });
    });
}
