import type { RoadPoint } from '#/roads/model';
import { getLongitudinalMarkingBoundaries } from '#/roads/markings/longitudinalMarkingBoundaries';
import { resolveSectionLongitudinalOverrides } from '#/roads/markings/longitudinalMarkingResolution';
import { offsetRoadPath } from '#/roads/markings/roadMarkingPathGeometry';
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
import type { RoadNetwork } from '#/roads/network';
import { type RoadRenderLayout } from '#/roads/roadGeometry';
import { getTrafficSigns } from '#/roads/trafficSigns';
import {
    findLaneChangeDivider,
    evaluateSectionLaneDividerInterval,
    isLaneChangeMarkingGeometryValid,
} from '#/traffic/lanes/laneChangeMarkingEligibility';
import { findAdjacentLane } from '#/traffic/lanes/laneAdjacency';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

/**
 * Stores precomputed marking geometry and policy for experimental maneuvers.
 */
export interface LaneChangeMarkingSnapshot {
    readonly geometryKey: string;
    readonly boundaries: readonly LaneChangeMarkingBoundary[];
}

/**
 * Represents a same-direction divider and its effective policy segments.
 */
export interface LaneChangeMarkingBoundary {
    readonly laneIds: readonly [string, string];
    readonly pieces: readonly LaneChangeMarkingPiece[];
    readonly start: RoadPoint;
    readonly end: RoadPoint;
}

/**
 * Represents a continuous part of a logical divider.
 */
export interface LaneChangeMarkingPiece {
    readonly start: RoadPoint;
    readonly end: RoadPoint;
    readonly policy: 'permitted' | 'prohibited' | 'unknown';
}

/**
 * Builds a detached marking snapshot once for a consistent network and graph.
 */
export function createLaneChangeMarkingSnapshot(
    network: RoadNetwork,
    graph: LaneGraph,
    layout: RoadRenderLayout,
    crosswalks: readonly RoadCrosswalk[],
    standardId: RoadMarkingStandardId,
): LaneChangeMarkingSnapshot {
    const standard = getRoadMarkingStandard(standardId);
    const intervals = resolveSectionLaneDividerIntervals(layout, {
        crosswalks,
        laneGraph: graph,
        longitudinalOverrides: resolveSectionLongitudinalOverrides(
            network,
            layout,
            standard,
        ),
        standardId,
        trafficControlOverrides: getTrafficControlMarkingOverrides(network),
        trafficSigns: getTrafficSigns(network),
    });
    const boundaries: LaneChangeMarkingBoundary[] = [];
    for (const source of graph.lanes) {
        const target = findAdjacentLane(graph, source.id, 'left');
        if (target === null) continue;
        const section = layout.sections.find(
            (candidate) => candidate.id === source.segmentId,
        );
        const segment = network.segments.find(
            (candidate) => candidate.id === source.segmentId,
        );
        const divider = findLaneChangeDivider(source, target);
        if (
            section === undefined ||
            segment === undefined ||
            divider === undefined ||
            section.profile !== segment.profile ||
            source.roadProfile !== segment.profile ||
            target.roadProfile !== segment.profile
        )
            continue;
        if (
            !isLaneChangeMarkingGeometryValid({
                network,
                graph,
                layout,
                crosswalks,
                standardId,
                sourceLaneId: source.id,
                targetLaneId: target.id,
                segmentDistance: 0,
            })
        )
            continue;
        const boundary = getLongitudinalMarkingBoundaries(
            section.profile,
            standard.edgeInset,
        ).find((candidate) => candidate.id === divider.id);
        if (boundary === undefined) continue;
        const path = offsetRoadPath(section.pathPoints, boundary.offset);
        const sectionLength = calculateRoadPathLength(section.pathPoints);
        const pieces = createPieces(
            path,
            sectionLength,
            section.id,
            divider.id,
            intervals,
        );
        if (path.length < 2 || pieces.length === 0) continue;
        boundaries.push({
            laneIds: [source.id, target.id],
            pieces,
            start: path[0],
            end: path[path.length - 1],
        });
    }
    return structuredClone({
        geometryKey: laneChangeGeometryKey(graph, layout),
        boundaries,
    });
}

/**
 * Confirms that precomputed marking geometry matches the simulation snapshot.
 */
export function laneChangeMarkingsMatchGeometry(
    snapshot: LaneChangeMarkingSnapshot,
    graph: LaneGraph,
    layout: RoadRenderLayout,
): boolean {
    return snapshot.geometryKey === laneChangeGeometryKey(graph, layout);
}

function laneChangeGeometryKey(
    graph: LaneGraph,
    layout: RoadRenderLayout,
): string {
    return JSON.stringify({ lanes: graph.lanes, layout });
}

/**
 * Checks the continuous trajectory against the entire vehicle's conservative
 * circumscribed footprint, including unknown and clipped divider intervals.
 */
export function evaluateLaneChangeMarkingTrajectory(
    snapshot: LaneChangeMarkingSnapshot | null,
    sourceLaneId: string,
    targetLaneId: string,
    trajectory: readonly RoadPoint[],
    vehicleLength: number,
    vehicleWidth: number,
): 'permitted' | 'prohibited-marking' | 'unknown-geometry' {
    const boundary = snapshot?.boundaries.find(
        (candidate) =>
            candidate.laneIds.includes(sourceLaneId) &&
            candidate.laneIds.includes(targetLaneId) &&
            sourceLaneId !== targetLaneId,
    );
    if (
        boundary === undefined ||
        trajectory.length < 2 ||
        !Number.isFinite(vehicleLength) ||
        !Number.isFinite(vehicleWidth) ||
        vehicleLength <= 0 ||
        vehicleWidth <= 0 ||
        trajectory.some(
            (point) => !Number.isFinite(point.x) || !Number.isFinite(point.z),
        )
    ) {
        return 'unknown-geometry';
    }
    const radius = Math.hypot(vehicleLength, vehicleWidth) / 2;
    const first = boundary.pieces[0];
    const last = boundary.pieces[boundary.pieces.length - 1];
    if (first === undefined || last === undefined) return 'unknown-geometry';
    const extensionLength =
        Math.max(
            ...trajectory.flatMap((point) => [
                Math.hypot(
                    point.x - boundary.start.x,
                    point.z - boundary.start.z,
                ),
                Math.hypot(point.x - boundary.end.x, point.z - boundary.end.z),
            ]),
        ) + radius;
    if (!Number.isFinite(radius) || !Number.isFinite(extensionLength)) {
        return 'unknown-geometry';
    }
    const before = extendEndpoint(boundary.start, first.end, extensionLength);
    const after = extendEndpoint(boundary.end, last.start, extensionLength);
    if (before === null || after === null) return 'unknown-geometry';
    let touchesBoundary = false;
    for (let index = 1; index < trajectory.length; index += 1) {
        const start = trajectory[index - 1];
        const end = trajectory[index];
        if (
            segmentDistance(start, end, before, boundary.start) <= radius ||
            segmentDistance(start, end, boundary.end, after) <= radius
        )
            return 'unknown-geometry';
        for (const piece of boundary.pieces) {
            if (segmentDistance(start, end, piece.start, piece.end) > radius)
                continue;
            touchesBoundary = true;
            if (piece.policy === 'unknown') return 'unknown-geometry';
            if (piece.policy === 'prohibited') return 'prohibited-marking';
        }
    }
    return touchesBoundary ? 'permitted' : 'unknown-geometry';
}

function extendEndpoint(
    endpoint: RoadPoint,
    inner: RoadPoint,
    distance: number,
): RoadPoint | null {
    const dx = endpoint.x - inner.x;
    const dz = endpoint.z - inner.z;
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length) || length <= 0) return null;
    return {
        x: endpoint.x + (dx / length) * distance,
        z: endpoint.z + (dz / length) * distance,
    };
}

function createPieces(
    path: readonly RoadPoint[],
    sectionLength: number,
    sectionId: string,
    boundary: string,
    intervals: readonly SectionLaneDividerInterval[],
): readonly LaneChangeMarkingPiece[] {
    const length = calculateRoadPathLength(path);
    if (
        !Number.isFinite(length) ||
        length <= 0 ||
        !Number.isFinite(sectionLength) ||
        sectionLength <= 0
    )
        return [];
    const relevant = intervals.filter(
        (item) => item.sectionId === sectionId && item.boundary === boundary,
    );
    const cuts = [
        ...new Set([
            0,
            sectionLength,
            ...relevant.flatMap((item) => [
                item.startDistance,
                item.endDistance,
            ]),
        ]),
    ]
        .filter(
            (distance) =>
                Number.isFinite(distance) &&
                distance >= 0 &&
                distance <= sectionLength,
        )
        .sort((a, b) => a - b);
    const pieces: LaneChangeMarkingPiece[] = [];
    let travelled = 0;
    for (let i = 1; i < path.length; i += 1) {
        const first = path[i - 1];
        const second = path[i];
        const segmentLength = Math.hypot(
            second.x - first.x,
            second.z - first.z,
        );
        if (!Number.isFinite(segmentLength) || segmentLength <= 0) return [];
        const from = (travelled / length) * sectionLength;
        const to = ((travelled + segmentLength) / length) * sectionLength;
        const segmentCuts = [
            from,
            ...cuts.filter((cut) => cut > from && cut < to),
            to,
        ];
        for (let j = 1; j < segmentCuts.length; j += 1) {
            const a = segmentCuts[j - 1];
            const b = segmentCuts[j];
            const result = evaluateSectionLaneDividerInterval(
                relevant,
                sectionId,
                boundary,
                (a + b) / 2,
            );
            pieces.push({
                start: interpolate(first, second, (a - from) / (to - from)),
                end: interpolate(first, second, (b - from) / (to - from)),
                policy: result.permitted
                    ? 'permitted'
                    : result.reason === 'prohibited-marking'
                      ? 'prohibited'
                      : 'unknown',
            });
        }
        travelled += segmentLength;
    }
    return pieces;
}

function interpolate(a: RoadPoint, b: RoadPoint, t: number): RoadPoint {
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

function distanceToSegment(
    point: RoadPoint,
    a: RoadPoint,
    b: RoadPoint,
): number {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const squared = dx * dx + dz * dz;
    const t =
        squared === 0
            ? 0
            : Math.max(
                  0,
                  Math.min(
                      1,
                      ((point.x - a.x) * dx + (point.z - a.z) * dz) / squared,
                  ),
              );
    return Math.hypot(point.x - a.x - t * dx, point.z - a.z - t * dz);
}

function segmentDistance(
    a: RoadPoint,
    b: RoadPoint,
    c: RoadPoint,
    d: RoadPoint,
): number {
    const cross = (p: RoadPoint, q: RoadPoint, r: RoadPoint): number =>
        (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
    const abC = cross(a, b, c);
    const abD = cross(a, b, d);
    const cdA = cross(c, d, a);
    const cdB = cross(c, d, b);
    if (
        ((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) &&
        ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))
    )
        return 0;
    return Math.min(
        distanceToSegment(a, c, d),
        distanceToSegment(b, c, d),
        distanceToSegment(c, a, b),
        distanceToSegment(d, a, b),
    );
}
