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
import { toMapPoint } from '#/roadService/mapPose';
import { getRoadLayout } from '#/roadService/roadsidePlacement';
import {
    SCENERY_KINDS,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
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

/** Width of the sidewalk that every street needs beside its asphalt. */
export const SIDEWALK_WIDTH: number = 0.325;

/** Flat areas that only decorate the land. */
const ADAPTABLE_GROUND: ReadonlySet<SceneryKind> = new Set([
    'creek',
    'field',
    'house-yard',
    'park',
]);
/**
 * Buildings that stand on a larger site with a parking. The footprint of every
 * other building is the building itself.
 */
const STRUCTURES: Partial<Record<SceneryKind, LocalBounds>> = {
    'department-store': SHOPPING_CENTER_BUILDING,
};

/** Areas in use that a road must not enter. A path can lose its end. */
const PROTECTED_AREAS: ReadonlySet<SceneryKind> = new Set([
    'parking-lot',
    'sports-field',
    'storage-yard',
]);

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
            return ADAPTABLE_GROUND.has(kind) ? 'adaptable' : 'functional';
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
): TerritoryConflict | null {
    const candidates = scenery.filter(
        (object) =>
            (getSceneryRole(object.kind) === 'permanent' ||
                PROTECTED_AREAS.has(object.kind)) &&
            isNearRoad(changedNetwork, changedSegments, object),
    );
    if (candidates.length === 0) return null;

    const layout: RoadRenderLayout = getRoadLayout(changedNetwork);
    for (const object of candidates) {
        const reason = findConflictReason(layout, object);

        if (
            reason !== null &&
            findConflictReason(getRoadLayout(network), object) === null
        ) {
            return { objectId: object.id, reason };
        }
    }

    return null;
}

function findConflictReason(
    layout: RoadRenderLayout,
    object: SceneryObject,
): TerritoryConflictReason | null {
    const site: LocalBounds = getFootprintBounds(object.kind);
    if (PROTECTED_AREAS.has(object.kind)) {
        return isPavementNear(layout, object, site, 0)
            ? 'blocked-by-site'
            : null;
    }
    const structure: LocalBounds = STRUCTURES[object.kind] ?? site;

    if (isPavementNear(layout, object, structure, 0)) {
        return 'blocked-by-building';
    }
    if (isPavementNear(layout, object, structure, SIDEWALK_WIDTH)) {
        return 'no-pedestrian-passage';
    }

    return structure !== site && isPavementNear(layout, object, site, 0)
        ? 'blocked-by-site'
        : null;
}

function getFootprintBounds(kind: SceneryKind): LocalBounds {
    const { depth, width } = SCENERY_KINDS[kind].footprint;

    return {
        back: depth / 2,
        front: -depth / 2,
        left: -width / 2,
        right: width / 2,
    };
}

/** Returns whether asphalt lies in a rectangle or closer to it than a distance. */
function isPavementNear(
    layout: RoadRenderLayout,
    object: SceneryObject,
    { back, front, left, right }: LocalBounds,
    distance: number,
): boolean {
    const inset: number = EDGE_TOLERANCE;
    const columns: number = Math.ceil((right - left) / SAMPLE_STEP);
    const rows: number = Math.ceil((back - front) / SAMPLE_STEP);

    for (let column: number = 0; column <= columns; column += 1) {
        for (let row: number = 0; row <= rows; row += 1) {
            const isEdge: boolean =
                column === 0 || column === columns || row === 0 || row === rows;
            // The distance only matters at the edge of the rectangle.
            const radius: number = isEdge ? distance : 0;
            if (
                doesCircleIntersectRenderedPavement(
                    layout,
                    toMapPoint(
                        object,
                        left +
                            inset +
                            (column / columns) * (right - left - 2 * inset),
                        front +
                            inset +
                            (row / rows) * (back - front - 2 * inset),
                    ),
                    radius,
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
    { kind, position, rotationRadians }: SceneryObject,
): boolean {
    const { back, front, left, right } = getFootprintBounds(kind);
    const center: RoadPoint = toMapPoint(
        { position, rotationRadians },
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
                    SIDEWALK_WIDTH +
                    JUNCTION_REACH
        );
    });
}
