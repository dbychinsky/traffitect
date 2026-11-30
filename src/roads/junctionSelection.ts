import type { RoadPoint } from '#/roads/model';
import type { RoadJunctionPolygon } from '#/roads/roadGeometry';

/**
 * Finds the smallest containing junction, resolving overlapping outlines
 * deterministically by area and then node identifier.
 */
export function findJunctionAtPoint(
    junctions: readonly RoadJunctionPolygon[],
    point: RoadPoint,
): RoadJunctionPolygon | null {
    return (
        junctions
            .filter((junction) => isPointInPolygon(point, junction.points))
            .sort(
                (left, right) =>
                    getPolygonArea(left.points) -
                        getPolygonArea(right.points) ||
                    left.nodeId.localeCompare(right.nodeId),
            )[0] ?? null
    );
}

/**
 * Tests whether a ground point lies inside a polygon, including its boundary.
 */
export function isPointInPolygon(
    point: RoadPoint,
    polygon: readonly RoadPoint[],
): boolean {
    if (polygon.length < 3) {
        return false;
    }

    let isInside: boolean = false;
    for (
        let currentIndex: number = 0,
            previousIndex: number = polygon.length - 1;
        currentIndex < polygon.length;
        previousIndex = currentIndex, currentIndex += 1
    ) {
        const current: RoadPoint = polygon[currentIndex];
        const previous: RoadPoint = polygon[previousIndex];

        if (isPointOnSegment(point, previous, current)) {
            return true;
        }

        const crossesRay: boolean =
            current.z > point.z !== previous.z > point.z &&
            point.x <
                ((previous.x - current.x) * (point.z - current.z)) /
                    (previous.z - current.z) +
                    current.x;
        if (crossesRay) {
            isInside = !isInside;
        }
    }

    return isInside;
}

function isPointOnSegment(
    point: RoadPoint,
    start: RoadPoint,
    end: RoadPoint,
): boolean {
    const cross: number =
        (point.z - start.z) * (end.x - start.x) -
        (point.x - start.x) * (end.z - start.z);
    const withinBounds: boolean =
        point.x >= Math.min(start.x, end.x) - Number.EPSILON &&
        point.x <= Math.max(start.x, end.x) + Number.EPSILON &&
        point.z >= Math.min(start.z, end.z) - Number.EPSILON &&
        point.z <= Math.max(start.z, end.z) + Number.EPSILON;

    return Math.abs(cross) <= Number.EPSILON && withinBounds;
}

function getPolygonArea(polygon: readonly RoadPoint[]): number {
    return Math.abs(
        polygon.reduce((area, point, index) => {
            const next: RoadPoint = polygon[(index + 1) % polygon.length];
            return area + point.x * next.z - next.x * point.z;
        }, 0) / 2,
    );
}
