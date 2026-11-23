import type { RoadNode, RoadSegment } from '#/roads/network';
import {
    findCurveEndpointCrossings,
    findQuadraticCurveCrossings,
    findQuadraticLineCrossings,
    getCollinearCurveExtent,
    hasQuadraticCurveOverlap,
    type QuadraticCurve,
    type SegmentCrossing,
} from '#/roads/roadCurveIntersections';
import {
    calculatePointProgressOnSegment,
    clampProgress,
    crossProduct,
    dotProduct,
    interpolatePoint,
    isProgressOnSegment,
    ROAD_GEOMETRY_EPSILON as GEOMETRY_EPSILON,
    subtractPoints,
} from '#/roads/roadNetworkPrimitives';
import type { RoadPoint, RoadSegmentId } from '#/roads/model';

/**
 * Finds intersections between a quadratic candidate and existing segments.
 */
export function collectCurvedRoadCrossings(
    nodes: readonly RoadNode[],
    segments: readonly RoadSegment[],
    curve: QuadraticCurve,
): readonly SegmentCrossing[] {
    return segments.flatMap((segment) => {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveSegmentPoints(nodes, segment);

        if (points === null) {
            return [];
        }

        if (segment.controlPoint !== undefined) {
            const existing: QuadraticCurve = {
                startPoint: points[0],
                controlPoint: segment.controlPoint,
                endPoint: points[1],
            };

            return [
                ...findCurveEndpointCrossings(curve, existing, segment.id),
                ...findQuadraticCurveCrossings(curve, existing, segment.id),
            ];
        }

        return findQuadraticLineCrossings(curve, points[0], points[1]).map(
            (crossing) => ({
                point: crossing.point,
                candidateProgress: crossing.progress,
                segmentId: segment.id,
                segmentProgress: calculatePointProgressOnSegment(
                    crossing.point,
                    points[0],
                    points[1],
                )!,
            }),
        );
    });
}

/**
 * Reports whether a quadratic candidate overlaps an existing road.
 */
export function hasCurvedRoadOverlap(
    nodes: readonly RoadNode[],
    segments: readonly RoadSegment[],
    curve: QuadraticCurve,
): boolean {
    const lineExtent: readonly [RoadPoint, RoadPoint] | null =
        getCollinearCurveExtent(curve);

    if (lineExtent !== null) {
        return hasCollinearRoadOverlap(
            nodes,
            segments,
            lineExtent[0],
            lineExtent[1],
        );
    }

    return segments.some((segment) => {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveSegmentPoints(nodes, segment);

        return (
            points !== null &&
            segment.controlPoint !== undefined &&
            hasQuadraticCurveOverlap(
                curve,
                {
                    startPoint: points[0],
                    controlPoint: segment.controlPoint,
                    endPoint: points[1],
                },
                segment.id,
            )
        );
    });
}

/**
 * Reports whether a straight candidate overlaps an existing road.
 */
export function hasCollinearRoadOverlap(
    nodes: readonly RoadNode[],
    segments: readonly RoadSegment[],
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): boolean {
    return segments.some((segment) => {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveSegmentPoints(nodes, segment);
        const lineExtent: readonly [RoadPoint, RoadPoint] | null =
            points === null || segment.controlPoint === undefined
                ? points
                : getCollinearCurveExtent({
                      startPoint: points[0],
                      controlPoint: segment.controlPoint,
                      endPoint: points[1],
                  });

        return (
            lineExtent !== null &&
            calculateCollinearOverlap(
                startPoint,
                endPoint,
                lineExtent[0],
                lineExtent[1],
            ) > GEOMETRY_EPSILON
        );
    });
}

/**
 * Finds intersections between a straight candidate and existing segments.
 */
export function collectSegmentCrossings(
    nodes: readonly RoadNode[],
    segments: readonly RoadSegment[],
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): readonly SegmentCrossing[] {
    const crossings: SegmentCrossing[] = [];

    for (const segment of segments) {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveSegmentPoints(nodes, segment);

        if (points === null) {
            continue;
        }

        if (segment.controlPoint !== undefined) {
            crossings.push(
                ...findQuadraticLineCrossings(
                    {
                        startPoint: points[0],
                        controlPoint: segment.controlPoint,
                        endPoint: points[1],
                    },
                    startPoint,
                    endPoint,
                ).map((crossing) => ({
                    point: crossing.point,
                    segmentId: segment.id,
                    segmentProgress: crossing.progress,
                    candidateProgress: calculatePointProgressOnSegment(
                        crossing.point,
                        startPoint,
                        endPoint,
                    )!,
                })),
            );
            continue;
        }

        const crossing: SegmentCrossing | null = calculateSegmentCrossing(
            startPoint,
            endPoint,
            segment.id,
            points[0],
            points[1],
        );

        if (crossing !== null) {
            crossings.push(crossing);
            continue;
        }

        appendCollinearEndpointCrossings(
            crossings,
            startPoint,
            endPoint,
            segment,
            points,
        );
    }

    return crossings;
}

function resolveSegmentPoints(
    nodes: readonly RoadNode[],
    segment: RoadSegment,
): readonly [RoadPoint, RoadPoint] | null {
    const startNode: RoadNode | undefined = nodes.find(
        (node) => node.id === segment.startNodeId,
    );
    const endNode: RoadNode | undefined = nodes.find(
        (node) => node.id === segment.endNodeId,
    );

    return startNode === undefined || endNode === undefined
        ? null
        : [startNode.point, endNode.point];
}

function calculateCollinearOverlap(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): number {
    const firstDirection: RoadPoint = subtractPoints(firstEnd, firstStart);
    const secondOffset: RoadPoint = subtractPoints(secondStart, firstStart);
    const secondEndOffset: RoadPoint = subtractPoints(secondEnd, firstStart);

    if (
        Math.abs(crossProduct(firstDirection, secondOffset)) >
            GEOMETRY_EPSILON ||
        Math.abs(crossProduct(firstDirection, secondEndOffset)) >
            GEOMETRY_EPSILON
    ) {
        return 0;
    }

    const lengthSquared: number = dotProduct(firstDirection, firstDirection);
    const firstProgress: number =
        dotProduct(secondOffset, firstDirection) / lengthSquared;
    const secondProgress: number =
        dotProduct(secondEndOffset, firstDirection) / lengthSquared;
    const overlapStart: number = Math.max(
        0,
        Math.min(firstProgress, secondProgress),
    );
    const overlapEnd: number = Math.min(
        1,
        Math.max(firstProgress, secondProgress),
    );

    return Math.max(0, overlapEnd - overlapStart) * Math.sqrt(lengthSquared);
}

function calculateSegmentCrossing(
    candidateStart: RoadPoint,
    candidateEnd: RoadPoint,
    segmentId: RoadSegmentId,
    segmentStart: RoadPoint,
    segmentEnd: RoadPoint,
): SegmentCrossing | null {
    const candidateDirection: RoadPoint = subtractPoints(
        candidateEnd,
        candidateStart,
    );
    const segmentDirection: RoadPoint = subtractPoints(
        segmentEnd,
        segmentStart,
    );
    const denominator: number = crossProduct(
        candidateDirection,
        segmentDirection,
    );

    if (Math.abs(denominator) <= GEOMETRY_EPSILON) {
        return null;
    }

    const offset: RoadPoint = subtractPoints(segmentStart, candidateStart);
    const candidateProgress: number =
        crossProduct(offset, segmentDirection) / denominator;
    const segmentProgress: number =
        crossProduct(offset, candidateDirection) / denominator;

    if (
        !isProgressOnSegment(candidateProgress) ||
        !isProgressOnSegment(segmentProgress)
    ) {
        return null;
    }

    return {
        point: interpolatePoint(
            candidateStart,
            candidateEnd,
            candidateProgress,
        ),
        candidateProgress: clampProgress(candidateProgress),
        segmentId,
        segmentProgress: clampProgress(segmentProgress),
    };
}

function appendCollinearEndpointCrossings(
    crossings: SegmentCrossing[],
    candidateStart: RoadPoint,
    candidateEnd: RoadPoint,
    segment: RoadSegment,
    segmentPoints: readonly [RoadPoint, RoadPoint],
): void {
    appendEndpointCrossing(
        crossings,
        candidateStart,
        0,
        segment,
        segmentPoints,
    );
    appendEndpointCrossing(crossings, candidateEnd, 1, segment, segmentPoints);
}

function appendEndpointCrossing(
    crossings: SegmentCrossing[],
    point: RoadPoint,
    candidateProgress: number,
    segment: RoadSegment,
    segmentPoints: readonly [RoadPoint, RoadPoint],
): void {
    const segmentProgress: number | null = calculatePointProgressOnSegment(
        point,
        segmentPoints[0],
        segmentPoints[1],
    );

    if (segmentProgress === null) {
        return;
    }

    crossings.push({
        point,
        candidateProgress,
        segmentId: segment.id,
        segmentProgress,
    });
}
