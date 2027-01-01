import type { RoadPoint } from '#/roads/model';
import { calculatePathOffsetPoint } from '#/roads/roadGeometryPrimitives';
import type {
    RoadJunctionPolygon,
    RoadTransition,
} from '#/roads/roadGeometryTypes';
import {
    calculateDistance,
    crossProduct,
    interpolateNumber,
    projectPointOntoSegment,
    subtractPoints,
} from '#/roads/roadNetworkPrimitives';
import { getTaperProgressAt } from '#/roads/widening/roadTransition';

/** Describes the pavement on which a road changes its width. */
export interface LaneTransition {
    readonly pathPoints: readonly RoadPoint[];
    readonly transition: RoadTransition;
}

/** Position of a point relative to a path. */
interface PathPosition {
    readonly distance: number;
    /** Positive on the right side of the path. */
    readonly offset: number;
}

/** Two points that are closer than this distance are one point. */
const MINIMUM_POINT_DISTANCE: number = 0.01;

/** Lists the joins of a layout where the road changes its width. */
export function findLaneTransitions(
    junctions: readonly RoadJunctionPolygon[],
): ReadonlyMap<string, LaneTransition> {
    return new Map(
        junctions.flatMap(({ nodeId, pathPoints, transition }) =>
            pathPoints === null || transition === null
                ? []
                : [[nodeId, { pathPoints, transition }] as const],
        ),
    );
}

/**
 * Leads a vehicle between two lanes through a transition.
 *
 * The way follows the road and moves sideways with the same reverse curve as
 * the edge of the pavement. Returns null for lanes that do not follow the road.
 */
export function createTransitionTrajectory(
    { pathPoints, transition }: LaneTransition,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): readonly RoadPoint[] | null {
    const source: PathPosition = findPathPosition(pathPoints, startPoint);
    const target: PathPosition = findPathPosition(pathPoints, endPoint);
    if (source.offset * target.offset < 0) return null;

    const isForward: boolean = target.distance > source.distance;
    const [first, last] = isForward ? [source, target] : [target, source];
    const { movement } =
        source.offset + target.offset < 0 ? transition.left : transition.right;
    const points: RoadPoint[] = [];
    let distance: number = 0;

    for (let index: number = 0; index < pathPoints.length; index += 1) {
        if (index > 0) {
            distance += calculateDistance(
                pathPoints[index - 1],
                pathPoints[index],
            );
        }
        if (
            distance > first.distance + MINIMUM_POINT_DISTANCE &&
            distance < last.distance - MINIMUM_POINT_DISTANCE
        ) {
            points.push(
                calculatePathOffsetPoint(
                    pathPoints,
                    index,
                    interpolateNumber(
                        first.offset,
                        last.offset,
                        getTaperProgressAt(movement, distance),
                    ),
                ),
            );
        }
    }

    return [startPoint, ...(isForward ? points : points.reverse()), endPoint];
}

function findPathPosition(
    points: readonly RoadPoint[],
    point: RoadPoint,
): PathPosition {
    let closest: PathPosition = { distance: 0, offset: Infinity };
    let travelled: number = 0;

    for (let index: number = 1; index < points.length; index += 1) {
        const start: RoadPoint = points[index - 1];
        const end: RoadPoint = points[index];
        const projected: RoadPoint = projectPointOntoSegment(point, start, end);
        const offset: number = calculateDistance(point, projected);
        if (offset < Math.abs(closest.offset)) {
            const isRight: boolean =
                crossProduct(
                    subtractPoints(end, start),
                    subtractPoints(point, start),
                ) >= 0;
            closest = {
                distance: travelled + calculateDistance(start, projected),
                offset: isRight ? offset : -offset,
            };
        }
        travelled += calculateDistance(start, end);
    }

    return closest;
}
