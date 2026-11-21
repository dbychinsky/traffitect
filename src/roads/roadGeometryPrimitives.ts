import type { RoadPoint } from '#/roads/model';

const POINT_EQUALITY_EPSILON: number = 0.000001;

/**
 * Computes a bounded lateral offset for a point on a polyline.
 */
export function calculatePathOffsetPoint(
    points: readonly RoadPoint[],
    pointIndex: number,
    offset: number,
): RoadPoint {
    const point: RoadPoint = points[pointIndex];
    const previous: RoadPoint = points[Math.max(0, pointIndex - 1)];
    const next: RoadPoint = points[Math.min(points.length - 1, pointIndex + 1)];
    const incoming: RoadPoint = subtractPoints(point, previous);
    const outgoing: RoadPoint = subtractPoints(next, point);
    const incomingLength: number = Math.hypot(incoming.x, incoming.z);
    const outgoingLength: number = Math.hypot(outgoing.x, outgoing.z);
    if (
        incomingLength <= POINT_EQUALITY_EPSILON &&
        outgoingLength <= POINT_EQUALITY_EPSILON
    ) {
        return point;
    }
    const first: RoadPoint =
        incomingLength <= POINT_EQUALITY_EPSILON
            ? normalizePoint(outgoing)
            : normalizePoint(incoming);
    const second: RoadPoint =
        outgoingLength <= POINT_EQUALITY_EPSILON
            ? first
            : normalizePoint(outgoing);
    const sum: RoadPoint = { x: -first.z - second.z, z: first.x + second.x };
    if (Math.hypot(sum.x, sum.z) <= POINT_EQUALITY_EPSILON) {
        return offsetPoint(point, { x: -first.z, z: first.x }, offset);
    }
    const normal: RoadPoint = normalizePoint(sum);
    const projection: number = normal.x * -first.z + normal.z * first.x;
    const miterLimit: number = 2;
    return offsetPoint(
        point,
        normal,
        offset * Math.min(miterLimit, 1 / projection),
    );
}

/**
 * Triangulates a simple road-surface contour without adding a centre vertex.
 */
export function triangulateRoadPolygon(
    points: readonly RoadPoint[],
): readonly number[] {
    const vertexIndices: number[] = points.map((_, index) => index);
    const indices: number[] = [];
    const winding: number = Math.sign(calculatePolygonSignedArea(points));

    while (vertexIndices.length > 3) {
        const earIndex: number = findEarIndex(points, vertexIndices, winding);

        if (earIndex === -1) {
            return [];
        }

        appendEarTriangle(indices, vertexIndices, earIndex);
        vertexIndices.splice(earIndex, 1);
    }

    if (vertexIndices.length === 3) {
        indices.push(vertexIndices[0], vertexIndices[1], vertexIndices[2]);
    }

    return indices;
}

function findEarIndex(
    points: readonly RoadPoint[],
    vertexIndices: readonly number[],
    winding: number,
): number {
    for (
        let vertexIndex: number = 0;
        vertexIndex < vertexIndices.length;
        vertexIndex += 1
    ) {
        if (isEar(points, vertexIndices, vertexIndex, winding)) {
            return vertexIndex;
        }
    }

    return -1;
}

function isEar(
    points: readonly RoadPoint[],
    vertexIndices: readonly number[],
    vertexIndex: number,
    winding: number,
): boolean {
    const triangleVertexIndices: readonly [number, number, number] =
        getEarTriangleVertexIndices(vertexIndices, vertexIndex);
    const trianglePoints: readonly [RoadPoint, RoadPoint, RoadPoint] = [
        points[triangleVertexIndices[0]],
        points[triangleVertexIndices[1]],
        points[triangleVertexIndices[2]],
    ];

    return (
        isConvexTriangle(trianglePoints, winding) &&
        !hasOtherPolygonVertex(points, vertexIndices, triangleVertexIndices)
    );
}

function getEarTriangleVertexIndices(
    vertexIndices: readonly number[],
    vertexIndex: number,
): readonly [number, number, number] {
    const previousIndex: number =
        vertexIndices[
            (vertexIndex - 1 + vertexIndices.length) % vertexIndices.length
        ];
    const currentIndex: number = vertexIndices[vertexIndex];
    const nextIndex: number =
        vertexIndices[(vertexIndex + 1) % vertexIndices.length];

    return [previousIndex, currentIndex, nextIndex];
}

function isConvexTriangle(
    points: readonly [RoadPoint, RoadPoint, RoadPoint],
    winding: number,
): boolean {
    const firstEdge: RoadPoint = subtractPoints(points[1], points[0]);
    const secondEdge: RoadPoint = subtractPoints(points[2], points[1]);

    return (
        crossProduct(firstEdge, secondEdge) * winding > POINT_EQUALITY_EPSILON
    );
}

function hasOtherPolygonVertex(
    points: readonly RoadPoint[],
    vertexIndices: readonly number[],
    triangleVertexIndices: readonly [number, number, number],
): boolean {
    return vertexIndices.some(
        (vertexIndex) =>
            !triangleVertexIndices.includes(vertexIndex) &&
            isPointInsideTriangle(
                points[vertexIndex],
                points[triangleVertexIndices[0]],
                points[triangleVertexIndices[1]],
                points[triangleVertexIndices[2]],
            ),
    );
}

/**
 * Checks whether a point lies inside a triangle with epsilon tolerance.
 */
export function isPointInsideTriangle(
    point: RoadPoint,
    firstVertex: RoadPoint,
    secondVertex: RoadPoint,
    thirdVertex: RoadPoint,
): boolean {
    const firstSide: number = crossProduct(
        subtractPoints(secondVertex, firstVertex),
        subtractPoints(point, firstVertex),
    );
    const secondSide: number = crossProduct(
        subtractPoints(thirdVertex, secondVertex),
        subtractPoints(point, secondVertex),
    );
    const thirdSide: number = crossProduct(
        subtractPoints(firstVertex, thirdVertex),
        subtractPoints(point, thirdVertex),
    );

    return (
        (firstSide >= -POINT_EQUALITY_EPSILON &&
            secondSide >= -POINT_EQUALITY_EPSILON &&
            thirdSide >= -POINT_EQUALITY_EPSILON) ||
        (firstSide <= POINT_EQUALITY_EPSILON &&
            secondSide <= POINT_EQUALITY_EPSILON &&
            thirdSide <= POINT_EQUALITY_EPSILON)
    );
}

function appendEarTriangle(
    indices: number[],
    vertexIndices: readonly number[],
    vertexIndex: number,
): void {
    indices.push(...getEarTriangleVertexIndices(vertexIndices, vertexIndex));
}

/**
 * Calculates the signed area of a polygon.
 */
export function calculatePolygonSignedArea(
    points: readonly RoadPoint[],
): number {
    return points.reduce((area: number, point: RoadPoint, index: number) => {
        const nextPoint: RoadPoint = points[(index + 1) % points.length];

        return area + point.x * nextPoint.z - nextPoint.x * point.z;
    }, 0);
}

/**
 * Subtracts one ground-plane point from another.
 */
export function subtractPoints(
    minuend: RoadPoint,
    subtrahend: RoadPoint,
): RoadPoint {
    return {
        x: minuend.x - subtrahend.x,
        z: minuend.z - subtrahend.z,
    };
}

/**
 * Calculates the 2D cross product of two ground-plane vectors.
 */
export function crossProduct(first: RoadPoint, second: RoadPoint): number {
    return first.x * second.z - first.z * second.x;
}

/**
 * Normalizes a ground-plane vector.
 */
export function normalizePoint(point: RoadPoint): RoadPoint {
    const length: number = Math.hypot(point.x, point.z);

    return { x: point.x / length, z: point.z / length };
}

/**
 * Moves a ground-plane point along a direction.
 */
export function offsetPoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}
