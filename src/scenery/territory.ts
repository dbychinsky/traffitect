import {
    SINGLE_STOREY_HOUSE,
    TWO_STOREY_HOUSE,
} from '#/scenery/detachedHouseLayout';
import { getRoadMaximumPavementOffset, type RoadPoint } from '#/roads/model';
import {
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import type { RoadRenderLayout } from '#/roads/roadGeometryTypes';
import { projectPointOntoRoadSegment } from '#/roads/roadNetworkPathGeometry';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import {
    isResidentialRoadsideNear,
    isRoadsideNear,
} from '#/roads/roadsideClearance';
import { getRoadSidewalkType, ROADSIDE_WIDTHS } from '#/roads/sidewalkTypes';
import {
    DEPOT_BUILDING,
    DEPOT_LOT,
    type DepotRectangle,
    type RoadServiceDepot,
} from '#/roadService/depot';
import { toMapPoint, type MapPose } from '#/roadService/mapPose';
import { getRoadLayout } from '#/roadService/roadsidePlacement';
import {
    SCENERY_KINDS,
    getSceneryFootprint,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import { BUSINESS_SITES } from '#/scenery/localBusinessLayout';
import { FARM_SUPPLY_SITE } from '#/scenery/farmSupplyLayout';
import { FIRE_STATION_BUILDING } from '#/scenery/fireStationLayout';
import { POLICE_STATION_BUILDING } from '#/scenery/policeStationLayout';
import { SHOPPING_CENTER_BUILDING } from '#/scenery/shoppingCenterLayout';

/*
 * Rules for the land between buildings and roads. Buildings never move. A road
 * that is built or becomes wider can take the landscaping beside it, but not a
 * building, its parking, or the last way for pedestrians.
 */

/**
 * Describes what a road reconstruction may do with an object.
 *
 * - `permanent`: a building. It never moves and never disappears.
 * - `functional`: a driveway, a path, or a parking. A road can cover the end of
 *   a path at the street, but it cannot enter a parking.
 * - `adaptable`: landscaping. It gives way to a road.
 */
export type SceneryRole = 'adaptable' | 'functional' | 'permanent';

/** Names the rule that a road breaks. */
export type TerritoryConflictReason =
    'blocked-by-building' | 'blocked-by-site' | 'no-pedestrian-passage';

/** Describes the first object that prevents a road. */
export interface TerritoryConflict {
    readonly objectId: string;
    readonly reason: TerritoryConflictReason;
}

/** Rectangle in the local coordinates of an object. */
interface LocalBounds {
    readonly back: number;
    readonly front: number;
    readonly left: number;
    readonly right: number;
}

/** Describes land that a road must not take. */
interface ProtectedLand {
    readonly id: string;
    readonly pose: MapPose;
    readonly site: LocalBounds;
    /** The building on the site. */
    readonly structure: LocalBounds;
}

/**
 * Buildings that stand on a larger site with a parking. The footprint of every
 * other building is the building itself.
 */
const STRUCTURES: Partial<Record<SceneryKind, LocalBounds>> = {
    'department-store': SHOPPING_CENTER_BUILDING,
    // The house with its garage; the lawn in front of it belongs to the lot.
    'detached-house': {
        back: TWO_STOREY_HOUSE.garage.back,
        front: TWO_STOREY_HOUSE.porch.front,
        left: SINGLE_STOREY_HOUSE.building.left,
        right: SINGLE_STOREY_HOUSE.garage.right,
    },
    'family-restaurant': BUSINESS_SITES['family-restaurant'].building,
    'fire-station-complex': FIRE_STATION_BUILDING,
    'grocery-store': BUSINESS_SITES['grocery-store'].building,
    'hardware-store': BUSINESS_SITES['hardware-store'].building,
    'local-shops': BUSINESS_SITES['local-shops'].building,
    pharmacy: BUSINESS_SITES.pharmacy.building,
    'police-station': POLICE_STATION_BUILDING,
};

const SAMPLE_STEP: number = 0.25;
/** Two edges that only touch are no conflict. */
const EDGE_TOLERANCE: number = 0.01;
/** A junction reaches farther than the roads that meet there. */
const JUNCTION_REACH: number = 1.5;

/** Returns what a road reconstruction may do with objects of a kind. */
export function getSceneryRole(kind: SceneryKind): SceneryRole {
    switch (SCENERY_KINDS[kind].category) {
        case 'building':
            return 'permanent';
        case 'furniture':
        case 'plant':
            return 'adaptable';
        case 'ground':
            return 'functional';
    }
}

/**
 * Finds a building that new roads would damage or cut off.
 *
 * Only conflicts that the new roads cause count, so a map on which a road
 * already runs too close to a building stays editable.
 */
export function findTerritoryConflict(
    network: RoadNetwork,
    changedNetwork: RoadNetwork,
    changedSegments: readonly RoadSegment[],
    scenery: readonly SceneryObject[],
    depots: readonly RoadServiceDepot[] = [],
): TerritoryConflict | null {
    // A road that meets a changed road can become wider in front of it.
    const nodeIds: ReadonlySet<string> = new Set(
        changedSegments.flatMap(({ endNodeId, startNodeId }) => [
            startNodeId,
            endNodeId,
        ]),
    );
    const roads: readonly RoadSegment[] = changedNetwork.segments.filter(
        ({ endNodeId, startNodeId }) =>
            nodeIds.has(startNodeId) || nodeIds.has(endNodeId),
    );
    const candidates = [
        ...scenery.flatMap(createSceneryLand),
        ...depots.map(createDepotLand),
    ].filter((land) => isNearRoad(changedNetwork, roads, land));
    if (candidates.length === 0) return null;

    const layout: RoadRenderLayout = getRoadLayout(changedNetwork);
    for (const land of candidates) {
        const reason = findConflictReason(layout, land);

        if (
            reason !== null &&
            findConflictReason(getRoadLayout(network), land) === null
        ) {
            return { objectId: land.id, reason };
        }
    }

    return null;
}

function createSceneryLand(object: SceneryObject): readonly ProtectedLand[] {
    if (getSceneryRole(object.kind) !== 'permanent') return [];
    const site: LocalBounds = getFootprintBounds(object);

    return [
        {
            id: object.id,
            pose: object,
            site,
            structure:
                object.kind === 'hardware-store' && object.variant === 1
                    ? FARM_SUPPLY_SITE.building
                    : (STRUCTURES[object.kind] ?? site),
        },
    ];
}

function createDepotLand(depot: RoadServiceDepot): ProtectedLand {
    return {
        id: depot.id,
        pose: depot,
        site: getRectangleBounds(DEPOT_LOT),
        structure: getRectangleBounds(DEPOT_BUILDING),
    };
}

function getRectangleBounds({
    centerX,
    centerZ,
    depth,
    width,
}: DepotRectangle): LocalBounds {
    return {
        back: centerZ + depth / 2,
        front: centerZ - depth / 2,
        left: centerX - width / 2,
        right: centerX + width / 2,
    };
}

function findConflictReason(
    layout: RoadRenderLayout,
    { pose, site, structure }: ProtectedLand,
): TerritoryConflictReason | null {
    const isPaved: LandTest = (point) =>
        doesCircleIntersectRenderedPavement(layout, point, 0);
    if (isLandUsed(pose, structure, isPaved)) {
        return 'blocked-by-building';
    }
    if (
        isLandUsed(
            pose,
            structure,
            // The distance only matters at the edge of the building.
            (point, isEdge) =>
                isEdge
                    ? isRoadsideNear(layout, point, 0)
                    : isPaved(point, false),
        )
    ) {
        return 'no-pedestrian-passage';
    }

    return structure !== site &&
        isLandUsed(
            pose,
            site,
            (point, isEdge) =>
                isPaved(point, isEdge) ||
                (isEdge && isResidentialRoadsideNear(layout, point, 0)),
        )
        ? 'blocked-by-site'
        : null;
}

function getFootprintBounds(object: SceneryObject): LocalBounds {
    const { centerZ = 0, depth, width } = getSceneryFootprint(object);

    return {
        back: centerZ + depth / 2,
        front: centerZ - depth / 2,
        left: -width / 2,
        right: width / 2,
    };
}

/** Tests one place of a rectangle on the map. */
type LandTest = (point: RoadPoint, isEdge: boolean) => boolean;

/** Returns whether a road uses a place of a rectangle. */
function isLandUsed(
    pose: MapPose,
    { back, front, left, right }: LocalBounds,
    isUsed: LandTest,
): boolean {
    const inset: number = EDGE_TOLERANCE;
    const columns: number = Math.ceil((right - left) / SAMPLE_STEP);
    const rows: number = Math.ceil((back - front) / SAMPLE_STEP);

    for (let column: number = 0; column <= columns; column += 1) {
        for (let row: number = 0; row <= rows; row += 1) {
            const isEdge: boolean =
                column === 0 || column === columns || row === 0 || row === rows;
            if (
                isUsed(
                    toMapPoint(
                        pose,
                        left +
                            inset +
                            (column / columns) * (right - left - 2 * inset),
                        front +
                            inset +
                            (row / rows) * (back - front - 2 * inset),
                    ),
                    isEdge,
                )
            ) {
                return true;
            }
        }
    }

    return false;
}

function isNearRoad(
    network: RoadNetwork,
    segments: readonly RoadSegment[],
    { pose, site: { back, front, left, right } }: ProtectedLand,
): boolean {
    const center: RoadPoint = toMapPoint(
        pose,
        (left + right) / 2,
        (front + back) / 2,
    );
    const radius: number = Math.hypot(right - left, back - front) / 2;

    return segments.some((segment) => {
        const points = resolveRoadSegmentPoints(network, segment);

        return (
            points !== null &&
            calculateDistance(
                projectPointOntoRoadSegment(segment, points, center).point,
                center,
            ) <
                radius +
                    getRoadMaximumPavementOffset(segment.profile) +
                    ROADSIDE_WIDTHS[getRoadSidewalkType(segment)] +
                    JUNCTION_REACH
        );
    });
}
