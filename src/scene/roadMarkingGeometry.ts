import { resolveRoadProfileSemantics } from '#/editor/roadProfileSemantics';
import type {
    CompiledRoadGeometry,
    RoadNetwork,
    RoadSegment,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

const GEOMETRY_EPSILON = 1e-9;

/** Width of one rendered lane marking in world units. */
export const ROAD_MARKING_WIDTH = 0.035;

/** Small inset that keeps edge markings inside the accepted pavement union. */
export const ROAD_EDGE_MARKING_INSET = ROAD_MARKING_WIDTH * 2;

/** Height used by the Three.js marking overlay above the canonical pavement. */
export const ROAD_MARKING_HEIGHT = 0.052;

/** Length of one dashed divider in world units. */
export const ROAD_CENTER_DASH_LENGTH = 0.8;

/** Gap between consecutive dashed dividers in world units. */
export const ROAD_CENTER_DASH_GAP = 0.8;

/** Offset of the two solid center lines on a four-lane profile. */
export const ROAD_CENTER_DOUBLE_LINE_OFFSET = ROAD_MARKING_WIDTH * 2;

/** Additional clearance from every compiled junction footprint. */
export const ROAD_JUNCTION_MARKING_CLEARANCE = 0.08;

/** One visual-only line segment derived from an accepted source road. */
export interface RoadMarkingGeometry {
    readonly sourceSegmentId: string;
    readonly center: WorldPoint;
    readonly length: number;
    readonly rotationY: number;
    readonly style: 'solid' | 'dashed';
    readonly materialRole: 'road' | 'highway';
}

/** Calculates deterministic profile-aware markings without changing road geometry. */
export function calculateRoadLaneMarkings(
    network: RoadNetwork,
    compiledGeometry: CompiledRoadGeometry,
): readonly RoadMarkingGeometry[] {
    const markings: RoadMarkingGeometry[] = [];
    const segments = Object.values(network.segments).sort(compareById);

    for (const segment of segments) {
        const segmentMarkings = calculateSegmentMarkings(
            network,
            compiledGeometry,
            segment,
        );
        markings.push(...segmentMarkings);
    }
    return markings;
}

function calculateSegmentMarkings(
    network: RoadNetwork,
    compiledGeometry: CompiledRoadGeometry,
    segment: RoadSegment,
): readonly RoadMarkingGeometry[] {
    const startNode = network.nodes[segment.startNodeId];
    const endNode = network.nodes[segment.endNodeId];
    const profile = network.profiles[segment.profileId];
    const semantics = resolveRoadProfileSemantics(segment.profileId);
    if (
        startNode === undefined ||
        endNode === undefined ||
        profile === undefined ||
        semantics === undefined ||
        profile.width <= 0
    ) {
        return [];
    }

    const canonicalEndpoints = canonicalizeEndpoints(
        startNode.position,
        endNode.position,
    );
    const direction = getDirection(
        canonicalEndpoints.start,
        canonicalEndpoints.end,
    );
    if (direction === undefined) {
        return [];
    }
    const intervals = calculateVisibleIntervals(
        network,
        compiledGeometry,
        segment,
        canonicalEndpoints.start,
        direction,
        profile.width,
    );
    const markings: RoadMarkingGeometry[] = [];
    const edgeOffset = Math.max(0, profile.width / 2 - ROAD_EDGE_MARKING_INSET);
    for (const offset of [-edgeOffset, edgeOffset]) {
        appendSolidMarkings(
            markings,
            segment.id,
            canonicalEndpoints.start,
            direction,
            intervals,
            offset,
            semantics.materialRole,
        );
    }

    if (semantics.markingPolicy === 'two-lane') {
        appendDashedMarkings(
            markings,
            segment.id,
            canonicalEndpoints.start,
            direction,
            intervals,
            0,
            semantics.materialRole,
        );
        return markings;
    }

    for (const offset of [-semantics.laneWidth, semantics.laneWidth]) {
        appendDashedMarkings(
            markings,
            segment.id,
            canonicalEndpoints.start,
            direction,
            intervals,
            offset,
            semantics.materialRole,
        );
    }
    for (const offset of [
        -ROAD_CENTER_DOUBLE_LINE_OFFSET,
        ROAD_CENTER_DOUBLE_LINE_OFFSET,
    ]) {
        appendSolidMarkings(
            markings,
            segment.id,
            canonicalEndpoints.start,
            direction,
            intervals,
            offset,
            semantics.materialRole,
        );
    }
    return markings;
}

interface SegmentDirection {
    readonly x: number;
    readonly z: number;
    readonly perpendicularX: number;
    readonly perpendicularZ: number;
    readonly length: number;
    readonly rotationY: number;
}

function getDirection(
    start: WorldPoint,
    end: WorldPoint,
): SegmentDirection | undefined {
    const deltaX = end.x - start.x;
    const deltaZ = end.z - start.z;
    const length = Math.hypot(deltaX, deltaZ);
    if (length <= GEOMETRY_EPSILON) {
        return undefined;
    }
    const x = deltaX / length;
    const z = deltaZ / length;
    return {
        x,
        z,
        perpendicularX: -z,
        perpendicularZ: x,
        length,
        rotationY: normalizeLineRotation(-Math.atan2(z, x)),
    };
}

function canonicalizeEndpoints(
    first: WorldPoint,
    second: WorldPoint,
): { readonly start: WorldPoint; readonly end: WorldPoint } {
    const firstComesFirst =
        first.x < second.x || (first.x === second.x && first.z <= second.z);
    return firstComesFirst
        ? { start: first, end: second }
        : { start: second, end: first };
}

interface VisibleInterval {
    start: number;
    end: number;
}

function calculateVisibleIntervals(
    network: RoadNetwork,
    compiledGeometry: CompiledRoadGeometry,
    segment: RoadSegment,
    start: WorldPoint,
    direction: SegmentDirection,
    profileWidth: number,
): readonly VisibleInterval[] {
    const cuts: VisibleInterval[] = [];
    for (const junction of compiledGeometry.junctions) {
        if (!junction.segmentIds.includes(segment.id)) {
            continue;
        }
        const distance = projectDistance(start, junction.position, direction);
        const clearance = calculateJunctionClearance(
            network,
            junction.segmentIds,
            segment.id,
            direction,
            profileWidth,
        );
        cuts.push({
            start: Math.max(0, distance - clearance),
            end: Math.min(direction.length, distance + clearance),
        });
    }

    if (cuts.length === 0) {
        return [{ start: 0, end: direction.length }];
    }
    const mergedCuts = mergeIntervals(cuts, direction.length);
    const intervals: VisibleInterval[] = [];
    let cursor = 0;
    for (const cut of mergedCuts) {
        if (cut.start - cursor > GEOMETRY_EPSILON) {
            intervals.push({ start: cursor, end: cut.start });
        }
        cursor = Math.max(cursor, cut.end);
    }
    if (direction.length - cursor > GEOMETRY_EPSILON) {
        intervals.push({ start: cursor, end: direction.length });
    }
    return intervals;
}

function calculateJunctionClearance(
    network: RoadNetwork,
    segmentIds: readonly string[],
    segmentId: string,
    direction: SegmentDirection,
    profileWidth: number,
): number {
    let clearance = profileWidth / 2;
    for (const incidentSegmentId of segmentIds) {
        if (incidentSegmentId === segmentId) {
            continue;
        }
        const incidentSegment = network.segments[incidentSegmentId];
        if (incidentSegment === undefined) {
            continue;
        }
        const incidentStart = network.nodes[incidentSegment.startNodeId];
        const incidentEnd = network.nodes[incidentSegment.endNodeId];
        const incidentProfile = network.profiles[incidentSegment.profileId];
        if (
            incidentStart === undefined ||
            incidentEnd === undefined ||
            incidentProfile === undefined
        ) {
            continue;
        }
        const incidentDirection = getDirection(
            incidentStart.position,
            incidentEnd.position,
        );
        if (incidentDirection === undefined) {
            continue;
        }
        const sineOfAngle = Math.abs(
            direction.x * incidentDirection.z -
                direction.z * incidentDirection.x,
        );
        if (sineOfAngle > GEOMETRY_EPSILON) {
            clearance = Math.max(
                clearance,
                incidentProfile.width / (2 * sineOfAngle),
            );
        }
    }
    return clearance + ROAD_JUNCTION_MARKING_CLEARANCE;
}

function projectDistance(
    start: WorldPoint,
    point: WorldPoint,
    direction: SegmentDirection,
): number {
    return (
        (point.x - start.x) * direction.x + (point.z - start.z) * direction.z
    );
}

function mergeIntervals(
    intervals: readonly VisibleInterval[],
    length: number,
): readonly VisibleInterval[] {
    const sorted = [...intervals]
        .map((interval) => ({
            start: Math.max(0, Math.min(length, interval.start)),
            end: Math.max(0, Math.min(length, interval.end)),
        }))
        .filter((interval) => interval.end - interval.start > GEOMETRY_EPSILON)
        .sort((first, second) => first.start - second.start);
    const merged: VisibleInterval[] = [];
    for (const interval of sorted) {
        const previous = merged.at(-1);
        if (previous === undefined || interval.start > previous.end) {
            merged.push(interval);
            continue;
        }
        previous.end = Math.max(previous.end, interval.end);
    }
    return merged;
}

function appendSolidMarkings(
    markings: RoadMarkingGeometry[],
    sourceSegmentId: string,
    start: WorldPoint,
    direction: SegmentDirection,
    intervals: readonly VisibleInterval[],
    offset: number,
    materialRole: 'road' | 'highway',
): void {
    for (const interval of intervals) {
        const length = interval.end - interval.start;
        if (length <= GEOMETRY_EPSILON) {
            continue;
        }
        markings.push(
            createMarking(
                sourceSegmentId,
                start,
                direction,
                interval.start,
                length,
                offset,
                'solid',
                materialRole,
            ),
        );
    }
}

function appendDashedMarkings(
    markings: RoadMarkingGeometry[],
    sourceSegmentId: string,
    start: WorldPoint,
    direction: SegmentDirection,
    intervals: readonly VisibleInterval[],
    offset: number,
    materialRole: 'road' | 'highway',
): void {
    for (const interval of intervals) {
        for (
            let distance = interval.start;
            distance + ROAD_CENTER_DASH_LENGTH <=
            interval.end + GEOMETRY_EPSILON;
            distance += ROAD_CENTER_DASH_LENGTH + ROAD_CENTER_DASH_GAP
        ) {
            markings.push(
                createMarking(
                    sourceSegmentId,
                    start,
                    direction,
                    distance,
                    ROAD_CENTER_DASH_LENGTH,
                    offset,
                    'dashed',
                    materialRole,
                ),
            );
        }
    }
}

function createMarking(
    sourceSegmentId: string,
    start: WorldPoint,
    direction: SegmentDirection,
    startDistance: number,
    length: number,
    offset: number,
    style: 'solid' | 'dashed',
    materialRole: 'road' | 'highway',
): RoadMarkingGeometry {
    const centerDistance = startDistance + length / 2;
    return {
        sourceSegmentId,
        center: {
            x:
                start.x +
                direction.x * centerDistance +
                direction.perpendicularX * offset,
            z:
                start.z +
                direction.z * centerDistance +
                direction.perpendicularZ * offset,
        },
        length,
        rotationY: direction.rotationY,
        style,
        materialRole,
    };
}

function normalizeLineRotation(rotationY: number): number {
    const normalized = rotationY % Math.PI;
    return normalized < 0 ? normalized + Math.PI : normalized;
}

function compareById(
    first: { readonly id: string },
    second: { readonly id: string },
): number {
    return first.id.localeCompare(second.id);
}
