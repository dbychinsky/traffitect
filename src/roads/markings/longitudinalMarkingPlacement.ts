import {
    getLongitudinalMarkingBoundaries,
    type LongitudinalMarkingBoundary,
    type LongitudinalMarkingBoundaryId,
} from '#/roads/markings/longitudinalMarkingBoundaries';
import type {
    LongitudinalMarkingRole,
    RoadMarkingStandard,
} from '#/roads/markings/roadMarkingStandards';
import { getRoadMaximumPavementOffset, type RoadPoint } from '#/roads/model';
import {
    findNearestRoadSegment,
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import {
    calculateRoadDistanceAtProgress,
    calculateRoadSegmentPathLength,
    getRoadSegmentDirection,
    projectPointOntoRoadSegment,
} from '#/roads/roadNetworkPathGeometry';

/**
 * Identifies one logical longitudinal line of one segment.
 */
export interface LongitudinalMarkingLine {
    readonly boundary: LongitudinalMarkingBoundaryId;
    readonly segmentId: string;
}

/**
 * Describes the longitudinal line under the pointer and the pointer position
 * along it.
 */
export interface LongitudinalMarkingSelection extends LongitudinalMarkingLine {
    /** Distance along the segment from its start node. */
    readonly distanceAlongSegment: number;
    /** Signed lateral offset of the line from the road centre. */
    readonly offset: number;
    /** Pointer position projected onto the line. */
    readonly position: RoadPoint;
    readonly role: LongitudinalMarkingRole;
    readonly segmentLength: number;
}

/**
 * Finds the logical longitudinal line nearest to the pointer.
 *
 * Lines come from the road profile, so a disabled line stays selectable.
 * With a fixed line, used for the second point of a section, the pointer is
 * projected onto that line, whatever line is nearer.
 * It never mutates the network.
 */
export function findLongitudinalMarkingSelection(
    network: RoadNetwork,
    standard: RoadMarkingStandard,
    pointerPoint: RoadPoint,
    fixedLine: LongitudinalMarkingLine | null = null,
): LongitudinalMarkingSelection | null {
    const segment: RoadSegment | undefined =
        fixedLine === null
            ? findSegmentUnderPointer(network, pointerPoint)
            : network.segments.find(
                  (candidate) => candidate.id === fixedLine.segmentId,
              );
    const points =
        segment === undefined
            ? null
            : resolveRoadSegmentPoints(network, segment);

    if (segment === undefined || points === null) {
        return null;
    }

    const projection = projectPointOntoRoadSegment(
        segment,
        points,
        pointerPoint,
    );
    const direction: RoadPoint = getRoadSegmentDirection(
        segment,
        points,
        projection.progress,
    );
    const right: RoadPoint = { x: -direction.z, z: direction.x };
    const lateral: number =
        (pointerPoint.x - projection.point.x) * right.x +
        (pointerPoint.z - projection.point.z) * right.z;
    const boundaries: readonly LongitudinalMarkingBoundary[] =
        getLongitudinalMarkingBoundaries(segment.profile, standard.edgeInset);
    const boundary: LongitudinalMarkingBoundary | undefined =
        fixedLine === null
            ? [...boundaries].sort(
                  (first, second) =>
                      Math.abs(first.offset - lateral) -
                      Math.abs(second.offset - lateral),
              )[0]
            : boundaries.find(
                  (candidate) => candidate.id === fixedLine.boundary,
              );

    if (
        boundary === undefined ||
        (fixedLine === null &&
            Math.abs(boundary.offset - lateral) >
                getRoadMaximumPavementOffset(segment.profile))
    ) {
        return null;
    }

    return Object.freeze({
        boundary: boundary.id,
        distanceAlongSegment: calculateRoadDistanceAtProgress(
            segment,
            points,
            projection.progress,
        ),
        offset: boundary.offset,
        position: {
            x: projection.point.x + right.x * boundary.offset,
            z: projection.point.z + right.z * boundary.offset,
        },
        role: boundary.role,
        segmentId: segment.id,
        segmentLength: calculateRoadSegmentPathLength(segment, points),
    });
}

function findSegmentUnderPointer(
    network: RoadNetwork,
    pointerPoint: RoadPoint,
): RoadSegment | undefined {
    const hit = findNearestRoadSegment(network, pointerPoint, 0);

    return hit === null
        ? undefined
        : network.segments.find((segment) => segment.id === hit.segmentId);
}
