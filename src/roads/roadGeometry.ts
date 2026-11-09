import type { RoadPoint } from './model';

export const ROAD_WIDTH: number = 1.25;

const MAXIMUM_CORNER_RADIUS: number = 2;
const CURVE_SUBDIVISIONS: number = 8;
const COLLINEAR_DIRECTION_DOT_PRODUCT: number = 0.999;
const GEOMETRY_EPSILON: number = 0.000001;

/**
 * Builds the local pavement polygon that joins two straight road strips at a node.
 *
 * The polygon occupies only the gap outside the two source strips.
 * The road centerlines and their endpoints remain unchanged.
 */
export function createRoadNodeConnectionPath(
    nodePoint: RoadPoint,
    firstEndpoint: RoadPoint,
    secondEndpoint: RoadPoint,
    width: number = ROAD_WIDTH,
): readonly RoadPoint[] | null {
    const firstDirection: RoadPoint = normalizeDirection(
        nodePoint,
        firstEndpoint,
    );
    const secondDirection: RoadPoint = normalizeDirection(
        nodePoint,
        secondEndpoint,
    );
    const turnCross: number = crossProduct(firstDirection, secondDirection);

    if (
        !isFiniteRoadPoint(nodePoint) ||
        !isFiniteRoadPoint(firstEndpoint) ||
        !isFiniteRoadPoint(secondEndpoint) ||
        !isFiniteRoadPoint(firstDirection) ||
        !isFiniteRoadPoint(secondDirection) ||
        Math.abs(turnCross) <= GEOMETRY_EPSILON ||
        width <= GEOMETRY_EPSILON
    ) {
        return null;
    }

    const halfWidth: number = width / 2;
    const firstNormal: RoadPoint = leftNormal(firstDirection);
    const secondNormal: RoadPoint = leftNormal(secondDirection);
    const turnSign: number = Math.sign(turnCross);
    const firstBoundaryPoint: RoadPoint = {
        x: nodePoint.x - firstNormal.x * turnSign * halfWidth,
        z: nodePoint.z - firstNormal.z * turnSign * halfWidth,
    };
    const secondBoundaryPoint: RoadPoint = {
        x: nodePoint.x + secondNormal.x * turnSign * halfWidth,
        z: nodePoint.z + secondNormal.z * turnSign * halfWidth,
    };
    const firstLineDirection: RoadPoint = {
        x: -firstDirection.x,
        z: -firstDirection.z,
    };
    const secondLineDirection: RoadPoint = {
        x: -secondDirection.x,
        z: -secondDirection.z,
    };
    const lineCross: number = crossProduct(
        firstLineDirection,
        secondLineDirection,
    );

    if (Math.abs(lineCross) <= GEOMETRY_EPSILON) {
        return null;
    }

    const boundaryDelta: RoadPoint = {
        x: secondBoundaryPoint.x - firstBoundaryPoint.x,
        z: secondBoundaryPoint.z - firstBoundaryPoint.z,
    };
    const firstLineDistance: number =
        crossProduct(boundaryDelta, secondLineDirection) / lineCross;
    const intersectionPoint: RoadPoint = {
        x: firstBoundaryPoint.x + firstLineDirection.x * firstLineDistance,
        z: firstBoundaryPoint.z + firstLineDirection.z * firstLineDistance,
    };

    if (!isFiniteRoadPoint(intersectionPoint)) {
        return null;
    }

    return [
        nodePoint,
        firstBoundaryPoint,
        intersectionPoint,
        secondBoundaryPoint,
    ];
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

function calculateUnitDirection(from: RoadPoint, to: RoadPoint): RoadPoint {
    const distance: number = calculateDistance(from, to);

    return {
        x: (to.x - from.x) / distance,
        z: (to.z - from.z) / distance,
    };
}

function calculateDistance(from: RoadPoint, to: RoadPoint): number {
    return Math.hypot(to.x - from.x, to.z - from.z);
}

function normalizeDirection(from: RoadPoint, to: RoadPoint): RoadPoint {
    const distance: number = calculateDistance(from, to);

    if (distance <= GEOMETRY_EPSILON) {
        return { x: Number.NaN, z: Number.NaN };
    }

    return {
        x: (to.x - from.x) / distance,
        z: (to.z - from.z) / distance,
    };
}

function leftNormal(direction: RoadPoint): RoadPoint {
    return { x: -direction.z, z: direction.x };
}

function crossProduct(first: RoadPoint, second: RoadPoint): number {
    return first.x * second.z - first.z * second.x;
}

function isFiniteRoadPoint(point: RoadPoint): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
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
