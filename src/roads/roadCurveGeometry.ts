import type { RoadPoint } from '#/roads/model';
import {
    calculateDistance,
    calculateUnitDirection,
} from '#/roads/roadNetworkPrimitives';

const MAXIMUM_CORNER_RADIUS: number = 2;
const CURVE_SUBDIVISIONS: number = 8;
const COLLINEAR_DIRECTION_DOT_PRODUCT: number = 0.999;
const POINT_EQUALITY_EPSILON: number = 0.000001;

/** Describes the guide line and turn angle for a curved road preview. */
export interface RoadCurveGuide {
    readonly startPoint: RoadPoint;
    readonly controlPoint: RoadPoint;
    readonly targetPoint: RoadPoint;
    readonly angleDegrees: number;
}

export function createRoundedRoadPath(
    points: readonly RoadPoint[],
): readonly RoadPoint[] {
    if (points.length < 3) {
        return points;
    }

    const roundedPoints: RoadPoint[] = [points[0]];

    for (
        let pointIndex: number = 1;
        pointIndex < points.length - 1;
        pointIndex += 1
    ) {
        appendRoundedCorner(
            roundedPoints,
            points[pointIndex - 1],
            points[pointIndex],
            points[pointIndex + 1],
        );
    }

    roundedPoints.push(points.at(-1)!);

    return roundedPoints;
}

export function createCurvedRoadPath(
    points: readonly RoadPoint[],
): readonly RoadPoint[] {
    if (points.length !== 3) {
        return createRoundedRoadPath(points);
    }

    const CURVE_PATH_SUBDIVISIONS: number = 16;
    const [startPoint, controlPoint, endPoint] = points;

    return Array.from({ length: CURVE_PATH_SUBDIVISIONS + 1 }, (_, index) => {
        const progress: number = index / CURVE_PATH_SUBDIVISIONS;
        const inverseProgress: number = 1 - progress;

        return {
            x:
                inverseProgress ** 2 * startPoint.x +
                2 * inverseProgress * progress * controlPoint.x +
                progress ** 2 * endPoint.x,
            z:
                inverseProgress ** 2 * startPoint.z +
                2 * inverseProgress * progress * controlPoint.z +
                progress ** 2 * endPoint.z,
        };
    });
}

export function createRoadCurveGuide(
    points: readonly RoadPoint[],
    targetPoint: RoadPoint,
): RoadCurveGuide | null {
    if (points.length !== 2) {
        return null;
    }

    const [startPoint, controlPoint] = points;

    if (
        calculateDistance(startPoint, controlPoint) <= POINT_EQUALITY_EPSILON ||
        calculateDistance(controlPoint, targetPoint) <= POINT_EQUALITY_EPSILON
    ) {
        return null;
    }

    const incomingDirection: RoadPoint = calculateUnitDirection(
        startPoint,
        controlPoint,
    );
    const outgoingDirection: RoadPoint = calculateUnitDirection(
        controlPoint,
        targetPoint,
    );
    const angle: number = Math.acos(
        Math.max(
            -1,
            Math.min(
                1,
                incomingDirection.x * outgoingDirection.x +
                    incomingDirection.z * outgoingDirection.z,
            ),
        ),
    );

    return {
        startPoint,
        controlPoint,
        targetPoint,
        angleDegrees: Math.round((angle * 180) / Math.PI),
    };
}

function appendRoundedCorner(
    roundedPoints: RoadPoint[],
    previousPoint: RoadPoint,
    cornerPoint: RoadPoint,
    nextPoint: RoadPoint,
): void {
    const incomingDirection: RoadPoint = calculateUnitDirection(
        previousPoint,
        cornerPoint,
    );
    const outgoingDirection: RoadPoint = calculateUnitDirection(
        cornerPoint,
        nextPoint,
    );

    if (isCollinear(incomingDirection, outgoingDirection)) {
        roundedPoints.push(cornerPoint);
        return;
    }

    const incomingLength: number = calculateDistance(
        previousPoint,
        cornerPoint,
    );
    const outgoingLength: number = calculateDistance(cornerPoint, nextPoint);
    const cornerRadius: number = Math.min(
        MAXIMUM_CORNER_RADIUS,
        incomingLength / 2,
        outgoingLength / 2,
    );
    const curveStart: RoadPoint = {
        x: cornerPoint.x - incomingDirection.x * cornerRadius,
        z: cornerPoint.z - incomingDirection.z * cornerRadius,
    };
    const curveEnd: RoadPoint = {
        x: cornerPoint.x + outgoingDirection.x * cornerRadius,
        z: cornerPoint.z + outgoingDirection.z * cornerRadius,
    };

    roundedPoints.push(curveStart);

    for (
        let subdivision: number = 1;
        subdivision <= CURVE_SUBDIVISIONS;
        subdivision += 1
    ) {
        const progress: number = subdivision / CURVE_SUBDIVISIONS;
        roundedPoints.push(
            calculateQuadraticPoint(
                curveStart,
                cornerPoint,
                curveEnd,
                progress,
            ),
        );
    }
}

function isCollinear(
    firstDirection: RoadPoint,
    secondDirection: RoadPoint,
): boolean {
    const dotProduct: number =
        firstDirection.x * secondDirection.x +
        firstDirection.z * secondDirection.z;

    return Math.abs(dotProduct) >= COLLINEAR_DIRECTION_DOT_PRODUCT;
}

function calculateQuadraticPoint(
    startPoint: RoadPoint,
    controlPoint: RoadPoint,
    endPoint: RoadPoint,
    progress: number,
): RoadPoint {
    const inverseProgress: number = 1 - progress;

    return {
        x:
            inverseProgress * inverseProgress * startPoint.x +
            2 * inverseProgress * progress * controlPoint.x +
            progress * progress * endPoint.x,
        z:
            inverseProgress * inverseProgress * startPoint.z +
            2 * inverseProgress * progress * controlPoint.z +
            progress * progress * endPoint.z,
    };
}

/**
 * Samples the centreline of a straight or curved road segment.
 */
export function createSegmentPath(
    points: readonly [RoadPoint, RoadPoint],
    segment: { readonly controlPoint?: RoadPoint },
): readonly RoadPoint[] {
    return segment.controlPoint === undefined
        ? points
        : createCurvedRoadPath([points[0], segment.controlPoint, points[1]]);
}
