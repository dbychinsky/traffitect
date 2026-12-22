import { getRoadProfileDescriptor } from '#/roads/model';
import {
    getLongitudinalMarkingBoundaries,
    type LongitudinalMarkingBoundary,
} from '#/roads/markings/longitudinalMarkingBoundaries';
import { resolveSectionLongitudinalOverrides } from '#/roads/markings/longitudinalMarkingResolution';
import {
    createSegmentPath,
    distanceToPathPoint,
} from '#/roads/markings/roadMarkingResolution';
import { getTrafficControlMarkingOverrides } from '#/roads/markings/roadMarkingConfiguration';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import {
    resolveSectionLaneDividerIntervals,
    type SectionLaneDividerInterval,
} from '#/roads/markings/roadMarkings';
import {
    getRoadMarkingStandard,
    type RoadMarkingStandardId,
} from '#/roads/markings/roadMarkingStandards';
import { resolveRoadSegmentPoints, type RoadNetwork } from '#/roads/network';
import { type RoadRenderLayout } from '#/roads/roadGeometry';
import { getTrafficSigns } from '#/roads/trafficSigns';
import { findAdjacentLane } from '#/traffic/lanes/laneAdjacency';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

/**
 * Supplies consistent network, graph and marking snapshots for one position.
 */
export interface LaneChangeMarkingEligibilityRequest {
    readonly network: RoadNetwork;
    readonly graph: LaneGraph;
    readonly layout: RoadRenderLayout;
    readonly crosswalks: readonly RoadCrosswalk[];
    readonly standardId: RoadMarkingStandardId;
    readonly sourceLaneId: string;
    readonly targetLaneId: string;
    /** Distance along the untrimmed segment reference path from its start node. */
    readonly segmentDistance: number;
}

/**
 * Explains whether the effective marking permits a crossing at one position.
 */
export type LaneChangeMarkingEligibility =
    | { readonly permitted: true }
    | {
          readonly permitted: false;
          readonly reason:
              'non-adjacent-lanes' | 'prohibited-marking' | 'unknown-geometry';
      };

const DISTANCE_EPSILON: number = 0.000001;

/**
 * Evaluates marking policy at a segment position without admitting a maneuver.
 *
 * The supplied snapshots must describe the same network and its effective
 * crosswalks. A point on a pattern transition is prohibited if either side is
 * prohibited. Unknown, clipped or ambiguous geometry fails closed.
 */
export function evaluateLaneChangeMarkingEligibility(
    request: LaneChangeMarkingEligibilityRequest,
): LaneChangeMarkingEligibility {
    const source: Lane | undefined = request.graph.lanes.find(
        (lane) => lane.id === request.sourceLaneId,
    );
    const target: Lane | undefined = request.graph.lanes.find(
        (lane) => lane.id === request.targetLaneId,
    );
    if (
        source === undefined ||
        target === undefined ||
        !(['left', 'right'] as const).some(
            (direction) =>
                findAdjacentLane(request.graph, source.id, direction)?.id ===
                target.id,
        )
    ) {
        return { permitted: false, reason: 'non-adjacent-lanes' };
    }

    const position = resolveSectionPosition(request, source, target);
    const boundary = findLaneChangeDivider(source, target);
    if (position === null || boundary === undefined) {
        return { permitted: false, reason: 'unknown-geometry' };
    }
    const standard = getRoadMarkingStandard(request.standardId);
    const intervals = resolveSectionLaneDividerIntervals(request.layout, {
        crosswalks: request.crosswalks,
        laneGraph: request.graph,
        longitudinalOverrides: resolveSectionLongitudinalOverrides(
            request.network,
            request.layout,
            standard,
        ),
        standardId: request.standardId,
        trafficControlOverrides: getTrafficControlMarkingOverrides(
            request.network,
        ),
        trafficSigns: getTrafficSigns(request.network),
    });
    return evaluateSectionLaneDividerInterval(
        intervals,
        position.sectionId,
        boundary.id,
        position.distance,
    );
}

/**
 * Validates that a lane pair and its section match the supplied network.
 */
export function isLaneChangeMarkingGeometryValid(
    request: LaneChangeMarkingEligibilityRequest,
): boolean {
    const source = request.graph.lanes.find(
        (lane) => lane.id === request.sourceLaneId,
    );
    const target = request.graph.lanes.find(
        (lane) => lane.id === request.targetLaneId,
    );
    return (
        source !== undefined &&
        target !== undefined &&
        (['left', 'right'] as const).some(
            (direction) =>
                findAdjacentLane(request.graph, source.id, direction)?.id ===
                target.id,
        ) &&
        resolveSectionPosition(request, source, target) !== null
    );
}

function resolveSectionPosition(
    request: LaneChangeMarkingEligibilityRequest,
    source: Lane,
    target: Lane,
): { readonly sectionId: string; readonly distance: number } | null {
    const segment = request.network.segments.find(
        (candidate) => candidate.id === source.segmentId,
    );
    const section = request.layout.sections.find(
        (candidate) => candidate.id === source.segmentId,
    );
    if (
        segment === undefined ||
        section === undefined ||
        segment.profile !== source.roadProfile ||
        segment.profile !== target.roadProfile ||
        section.profile !== segment.profile ||
        source.startNodeId !== target.startNodeId ||
        source.endNodeId !== target.endNodeId ||
        source.startNodeId !==
            (source.direction === 'forward'
                ? segment.startNodeId
                : segment.endNodeId) ||
        source.endNodeId !==
            (source.direction === 'forward'
                ? segment.endNodeId
                : segment.startNodeId) ||
        !Number.isFinite(request.segmentDistance)
    ) {
        return null;
    }
    const endpoints = resolveRoadSegmentPoints(request.network, segment);
    if (endpoints === null) {
        return null;
    }
    const path = createSegmentPath(segment, endpoints);
    const length: number = calculateRoadPathLength(path);
    const metrics = createVehiclePathMetrics(path);
    const sectionStart: number = distanceToPathPoint(path, section.startPoint);
    if (
        !Number.isFinite(length) ||
        length <= DISTANCE_EPSILON ||
        metrics === null ||
        !Number.isFinite(sectionStart) ||
        section.pathPoints.length < 2 ||
        section.pathPoints.some(
            (point) => !Number.isFinite(point.x) || !Number.isFinite(point.z),
        ) ||
        !Number.isFinite(section.startPoint.x) ||
        !Number.isFinite(section.startPoint.z) ||
        Math.hypot(
            section.pathPoints[0].x - section.startPoint.x,
            section.pathPoints[0].z - section.startPoint.z,
        ) > DISTANCE_EPSILON ||
        Math.hypot(
            sampleVehiclePath(metrics, sectionStart).position.x -
                section.startPoint.x,
            sampleVehiclePath(metrics, sectionStart).position.z -
                section.startPoint.z,
        ) > DISTANCE_EPSILON ||
        request.segmentDistance < 0 ||
        request.segmentDistance > length
    ) {
        return null;
    }
    return {
        sectionId: section.id,
        distance: request.segmentDistance - sectionStart,
    };
}

/**
 * Resolves the shared logical divider for adjacent same-direction lanes.
 */
export function findLaneChangeDivider(
    source: Lane,
    target: Lane,
): LongitudinalMarkingBoundary | undefined {
    const profile = getRoadProfileDescriptor(source.roadProfile);
    const offsets =
        source.direction === 'forward'
            ? profile.forwardLaneCenterOffsets
            : profile.backwardLaneCenterOffsets;
    const first = offsets[source.index];
    const second = offsets[target.index];
    if (first === undefined || second === undefined) return undefined;
    const offset: number = (first + second) / 2;
    return getLongitudinalMarkingBoundaries(source.roadProfile, 0).find(
        (boundary) =>
            boundary.role === 'lane-divider' &&
            Math.abs(boundary.offset - offset) <= DISTANCE_EPSILON,
    );
}

/**
 * Evaluates one section-relative position against effective divider intervals.
 */
export function evaluateSectionLaneDividerInterval(
    intervals: readonly SectionLaneDividerInterval[],
    sectionId: string,
    boundary: string,
    distance: number,
): LaneChangeMarkingEligibility {
    const matching = intervals.filter(
        (interval) =>
            interval.sectionId === sectionId &&
            interval.boundary === boundary &&
            distance >= interval.startDistance - DISTANCE_EPSILON &&
            distance <= interval.endDistance + DISTANCE_EPSILON,
    );
    if (
        !matching.some(
            (interval) =>
                distance >= interval.startDistance &&
                distance <= interval.endDistance,
        )
    ) {
        return { permitted: false, reason: 'unknown-geometry' };
    }
    return matching.every(
        (interval) =>
            interval.pattern === 'dashed' || interval.pattern === 'disabled',
    )
        ? { permitted: true }
        : { permitted: false, reason: 'prohibited-marking' };
}
