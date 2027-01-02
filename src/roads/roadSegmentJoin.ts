import type { RoadPoint } from '#/roads/model';
import type { RoadSegment } from '#/roads/network';
import { getQuadraticCurvePoint } from '#/roads/roadCurveIntersections';
import {
    getRoadSidewalkType,
    getSidewalkTypeData,
} from '#/roads/sidewalkTypes';
import { getRoadSpeedLimit } from '#/roads/speedLimits';
import {
    calculateDistance,
    dotProduct,
    interpolatePoint,
    projectPointOntoSegment,
    subtractPoints,
} from '#/roads/roadNetworkPrimitives';

/** Returns the data that a part of a road shares with the complete road. */
export function getKeptSegmentData({
    isTurningCircle,
    sidewalkType,
    speedLimit,
}: RoadSegment): Pick<
    RoadSegment,
    'isTurningCircle' | 'sidewalkType' | 'speedLimit'
> {
    return {
        ...(isTurningCircle ? { isTurningCircle } : {}),
        ...getSidewalkTypeData(sidewalkType),
        ...(speedLimit === undefined ? {} : { speedLimit }),
    };
}

/** Two roads continue each other when no point moves farther than this. */
const JOIN_TOLERANCE: number = 0.01;

/**
 * Returns the one road that two consecutive segments form, or null when they
 * do not continue each other.
 *
 * The first segment ends at the shared point, where the second one starts. The
 * joined road keeps the ID of the first segment, like the first piece of a
 * split road does.
 */
export function joinRoadSegments(
    first: RoadSegment,
    second: RoadSegment,
    [startPoint, sharedPoint, endPoint]: readonly [
        start: RoadPoint,
        shared: RoadPoint,
        end: RoadPoint,
    ],
): RoadSegment | null {
    if (
        first.endNodeId !== second.startNodeId ||
        first.startNodeId === second.endNodeId ||
        first.profile !== second.profile ||
        first.isTurningCircle !== second.isTurningCircle ||
        getRoadSidewalkType(first) !== getRoadSidewalkType(second) ||
        getRoadSpeedLimit(first) !== getRoadSpeedLimit(second)
    ) {
        return null;
    }

    const joined: RoadSegment = {
        endNodeId: second.endNodeId,
        id: first.id,
        profile: first.profile,
        startNodeId: first.startNodeId,
        ...getKeptSegmentData(first),
    };

    if (first.controlPoint === undefined && second.controlPoint === undefined) {
        return isBetween(startPoint, sharedPoint, endPoint) ? joined : null;
    }
    if (first.controlPoint === undefined || second.controlPoint === undefined) {
        return null;
    }

    const controlPoint: RoadPoint | null = findCommonControlPoint(
        startPoint,
        first.controlPoint,
        sharedPoint,
        second.controlPoint,
        endPoint,
    );

    return controlPoint === null ? null : { ...joined, controlPoint };
}

function isBetween(
    startPoint: RoadPoint,
    point: RoadPoint,
    endPoint: RoadPoint,
): boolean {
    return (
        calculateDistance(startPoint, endPoint) > JOIN_TOLERANCE &&
        dotProduct(
            subtractPoints(point, startPoint),
            subtractPoints(endPoint, point),
        ) > 0 &&
        calculateDistance(
            point,
            projectPointOntoSegment(point, startPoint, endPoint),
        ) <= JOIN_TOLERANCE
    );
}

/**
 * Reverses the split of a quadratic curve.
 *
 * A split at progress `t` places the shared point at `t` between both control
 * points, and each control point on the line from an end to the original one.
 */
function findCommonControlPoint(
    startPoint: RoadPoint,
    firstControlPoint: RoadPoint,
    sharedPoint: RoadPoint,
    secondControlPoint: RoadPoint,
    endPoint: RoadPoint,
): RoadPoint | null {
    if (!isBetween(firstControlPoint, sharedPoint, secondControlPoint)) {
        return null;
    }

    const progress: number =
        calculateDistance(firstControlPoint, sharedPoint) /
        calculateDistance(firstControlPoint, secondControlPoint);
    const controlPoint: RoadPoint = interpolatePoint(
        startPoint,
        firstControlPoint,
        1 / progress,
    );
    const fromEnd: RoadPoint = interpolatePoint(
        endPoint,
        secondControlPoint,
        1 / (1 - progress),
    );
    const curvePoint: RoadPoint = getQuadraticCurvePoint(
        { controlPoint, endPoint, startPoint },
        progress,
    );

    return calculateDistance(controlPoint, fromEnd) <= JOIN_TOLERANCE &&
        calculateDistance(curvePoint, sharedPoint) <= JOIN_TOLERANCE
        ? controlPoint
        : null;
}
