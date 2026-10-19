import {
    intersection,
    SNAP_GRID,
    type IntegerPoint,
    type IntegerPolygon,
    type IntegerRegion,
} from '#/geometry/clipper2Adapter';
import { resolveRoadProfileSemantics } from '#/editor/roadProfileSemantics';
import {
    createCubicBezierArcLengthLookup,
    sampleCubicBezierByDistance,
} from '#/geometry/cubicBezier';
import {
    projectPointOntoCenterline,
    resolveCenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';
import type {
    CompiledRoadGeometry,
    RoadNetwork,
    RoadSegment,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

const GEOMETRY_EPSILON = 1e-9;
const CURVE_MARKING_GEOMETRY_OPTIONS = {
    flatteningError: 0.01,
    maxSubdivisionDepth: 10,
} as const;

/** Width of one rendered lane marking in world units. */
export const ROAD_MARKING_WIDTH = 0.035;

/** Small inset that keeps edge markings inside the accepted pavement union. */
export const ROAD_EDGE_MARKING_INSET = ROAD_MARKING_WIDTH * 2;

/** Height used by the Three.js marking overlay above the canonical pavement. */
export const ROAD_MARKING_HEIGHT = 0.052;

/** Lattice rounding margin used only while clipping visual marking footprints. */
export const ROAD_MARKING_CLIP_MARGIN = SNAP_GRID * 2;

/** Minimum visible solid marking length; this affects visual strips only. */
export const ROAD_MARKING_MIN_LENGTH = ROAD_MARKING_WIDTH * 2;

/** Length of one dashed divider in world units. */
export const ROAD_CENTER_DASH_LENGTH = 0.8;

/** Gap between consecutive dashed dividers in world units. */
export const ROAD_CENTER_DASH_GAP = 0.8;

/** Offset of the two solid center lines on a four-lane profile. */
export const ROAD_CENTER_DOUBLE_LINE_OFFSET = ROAD_MARKING_WIDTH * 2;

/** Maximum world length of one tessellated curved solid marking. */
export const ROAD_CURVE_MARKING_CHUNK_LENGTH = 0.45;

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

    if (segment.geometry?.kind === 'cubic-bezier') {
        return calculateCurvedSegmentMarkings(
            compiledGeometry,
            segment,
            profile.width,
            semantics.materialRole,
            semantics.markingPolicy,
            semantics.laneWidth,
            startNode.position,
            endNode.position,
        );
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
    const markings: RoadMarkingGeometry[] = [];
    const markingPhaseOffset = getMarkingPhaseOffset(segment);
    const edgeOffset = Math.max(0, profile.width / 2 - ROAD_EDGE_MARKING_INSET);
    for (const offset of [-edgeOffset, edgeOffset]) {
        const intervals = calculateVisibleIntervals(
            compiledGeometry,
            segment,
            canonicalEndpoints.start,
            direction,
            offset,
        );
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
        const intervals = calculateVisibleIntervals(
            compiledGeometry,
            segment,
            canonicalEndpoints.start,
            direction,
            0,
        );
        appendDashedMarkings(
            markings,
            segment.id,
            canonicalEndpoints.start,
            direction,
            intervals,
            0,
            semantics.materialRole,
            markingPhaseOffset,
        );
        return markings;
    }

    for (const offset of [-semantics.laneWidth, semantics.laneWidth]) {
        const intervals = calculateVisibleIntervals(
            compiledGeometry,
            segment,
            canonicalEndpoints.start,
            direction,
            offset,
        );
        appendDashedMarkings(
            markings,
            segment.id,
            canonicalEndpoints.start,
            direction,
            intervals,
            offset,
            semantics.materialRole,
            markingPhaseOffset,
        );
    }
    for (const offset of [
        -ROAD_CENTER_DOUBLE_LINE_OFFSET,
        ROAD_CENTER_DOUBLE_LINE_OFFSET,
    ]) {
        const intervals = calculateVisibleIntervals(
            compiledGeometry,
            segment,
            canonicalEndpoints.start,
            direction,
            offset,
        );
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

function calculateCurvedSegmentMarkings(
    compiledGeometry: CompiledRoadGeometry,
    segment: RoadSegment,
    width: number,
    materialRole: 'road' | 'highway',
    markingPolicy: 'two-lane' | 'four-lane',
    laneWidth: number,
    start: WorldPoint,
    end: WorldPoint,
): readonly RoadMarkingGeometry[] {
    const geometry = resolveCenterlineGeometry(segment, start, end);
    if (geometry.kind !== 'cubic-bezier') {
        return [];
    }
    const lookup = createCubicBezierArcLengthLookup(
        geometry.curve,
        CURVE_MARKING_GEOMETRY_OPTIONS,
    );
    if (lookup.totalLength <= GEOMETRY_EPSILON) {
        return [];
    }
    const markings: RoadMarkingGeometry[] = [];
    const markingPhaseOffset = getMarkingPhaseOffset(segment);
    const edgeOffset = Math.max(0, width / 2 - ROAD_EDGE_MARKING_INSET);
    for (const offset of [-edgeOffset, edgeOffset]) {
        const visibleIntervals = calculateCurveVisibleIntervals(
            compiledGeometry,
            segment.id,
            geometry,
            lookup,
            offset,
        );
        appendCurveSolidMarkings(
            markings,
            segment.id,
            geometry.curve,
            lookup,
            visibleIntervals,
            offset,
            materialRole,
        );
    }
    if (markingPolicy === 'two-lane') {
        const visibleIntervals = calculateCurveVisibleIntervals(
            compiledGeometry,
            segment.id,
            geometry,
            lookup,
            0,
        );
        appendCurveDashedMarkings(
            markings,
            segment.id,
            geometry.curve,
            lookup,
            visibleIntervals,
            0,
            materialRole,
            markingPhaseOffset,
        );
        return markings;
    }
    for (const offset of [-laneWidth, laneWidth]) {
        const visibleIntervals = calculateCurveVisibleIntervals(
            compiledGeometry,
            segment.id,
            geometry,
            lookup,
            offset,
        );
        appendCurveDashedMarkings(
            markings,
            segment.id,
            geometry.curve,
            lookup,
            visibleIntervals,
            offset,
            materialRole,
            markingPhaseOffset,
        );
    }
    for (const offset of [
        -ROAD_CENTER_DOUBLE_LINE_OFFSET,
        ROAD_CENTER_DOUBLE_LINE_OFFSET,
    ]) {
        const visibleIntervals = calculateCurveVisibleIntervals(
            compiledGeometry,
            segment.id,
            geometry,
            lookup,
            offset,
        );
        appendCurveSolidMarkings(
            markings,
            segment.id,
            geometry.curve,
            lookup,
            visibleIntervals,
            offset,
            materialRole,
        );
    }
    return markings;
}

function calculateCurveVisibleIntervals(
    compiledGeometry: CompiledRoadGeometry,
    sourceSegmentId: string,
    geometry: Exclude<
        ReturnType<typeof resolveCenterlineGeometry>,
        { kind: 'straight' }
    >,
    lookup: ReturnType<typeof createCubicBezierArcLengthLookup>,
    offset: number,
): readonly VisibleInterval[] {
    const markingStrip = createCurveMarkingStrip(
        geometry.curve,
        lookup,
        offset,
        compiledGeometry.frame,
    );
    if (markingStrip === undefined) {
        return [];
    }
    const sourceGeometry = compiledGeometry.segments.find(
        (compiledSegment) =>
            compiledSegment.sourceSegmentId === sourceSegmentId,
    );
    if (sourceGeometry === undefined) {
        return [];
    }
    const accepted = intersection([markingStrip], [sourceGeometry.corridor]);
    if (!accepted.ok) {
        return [];
    }
    const visible = projectCurveRegionIntervals(
        accepted.value,
        geometry,
        lookup,
        compiledGeometry.frame,
    );
    const blocked: VisibleInterval[] = [];
    for (const otherGeometry of compiledGeometry.segments) {
        if (otherGeometry.sourceSegmentId === sourceSegmentId) {
            continue;
        }
        const blockedStrip = intersection(
            [markingStrip],
            [otherGeometry.corridor],
        );
        if (!blockedStrip.ok) {
            return [];
        }
        blocked.push(
            ...projectCurveRegionIntervals(
                blockedStrip.value,
                geometry,
                lookup,
                compiledGeometry.frame,
            ),
        );
    }
    return subtractIntervals(
        visible,
        mergeIntervals(blocked, lookup.totalLength),
        lookup.totalLength,
    );
}

function createCurveMarkingStrip(
    curve: Parameters<typeof sampleCubicBezierByDistance>[0],
    lookup: ReturnType<typeof createCubicBezierArcLengthLookup>,
    offset: number,
    frame: CompiledRoadGeometry['frame'],
): IntegerPolygon | undefined {
    const halfWidth = ROAD_MARKING_WIDTH / 2 + ROAD_MARKING_CLIP_MARGIN;
    const left: IntegerPoint[] = [];
    const right: IntegerPoint[] = [];
    for (const point of lookup.points) {
        const sample = sampleCubicBezierByDistance(
            curve,
            lookup,
            point.distance,
        );
        const normal = { x: -sample.tangent.z, z: sample.tangent.x };
        const center = {
            x: sample.position.x + normal.x * offset,
            z: sample.position.z + normal.z * offset,
        };
        const leftPoint = toMarkingLatticePoint(
            {
                x: center.x + normal.x * halfWidth,
                z: center.z + normal.z * halfWidth,
            },
            frame,
        );
        const rightPoint = toMarkingLatticePoint(
            {
                x: center.x - normal.x * halfWidth,
                z: center.z - normal.z * halfWidth,
            },
            frame,
        );
        if (leftPoint === undefined || rightPoint === undefined) {
            return undefined;
        }
        left.push(leftPoint);
        right.push(rightPoint);
    }
    return { outer: [...left, ...right.reverse()] };
}

function projectCurveRegionIntervals(
    region: IntegerRegion,
    geometry: Exclude<
        ReturnType<typeof resolveCenterlineGeometry>,
        { kind: 'straight' }
    >,
    lookup: ReturnType<typeof createCubicBezierArcLengthLookup>,
    frame: CompiledRoadGeometry['frame'],
): readonly VisibleInterval[] {
    const outer = region.components.map((component) =>
        projectCurveRingInterval(component.outer, geometry, lookup, frame),
    );
    const holes = region.components.flatMap((component) =>
        (component.holes ?? []).map((hole) =>
            projectCurveRingInterval(hole, geometry, lookup, frame),
        ),
    );
    return subtractIntervals(
        mergeIntervals(outer, lookup.totalLength),
        mergeIntervals(holes, lookup.totalLength),
        lookup.totalLength,
    );
}

function projectCurveRingInterval(
    ring: readonly IntegerPoint[],
    geometry: Exclude<
        ReturnType<typeof resolveCenterlineGeometry>,
        { kind: 'straight' }
    >,
    lookup: ReturnType<typeof createCubicBezierArcLengthLookup>,
    frame: CompiledRoadGeometry['frame'],
): VisibleInterval {
    const distances = ring.map((point) => {
        const projection = projectPointOntoCenterline(geometry, {
            x: frame.anchorX + point.x * SNAP_GRID,
            z: frame.anchorZ + point.z * SNAP_GRID,
        });
        return curveDistanceForParameter(lookup, projection.parameter);
    });
    return {
        start: Math.max(
            0,
            Math.min(lookup.totalLength, Math.min(...distances)),
        ),
        end: Math.max(0, Math.min(lookup.totalLength, Math.max(...distances))),
    };
}

function curveDistanceForParameter(
    lookup: ReturnType<typeof createCubicBezierArcLengthLookup>,
    parameter: number,
): number {
    for (let index = 0; index < lookup.points.length - 1; index += 1) {
        const first = lookup.points[index]!;
        const second = lookup.points[index + 1]!;
        if (parameter <= second.parameter) {
            const span = second.parameter - first.parameter;
            const progress =
                span <= GEOMETRY_EPSILON
                    ? 0
                    : (parameter - first.parameter) / span;
            return (
                first.distance + (second.distance - first.distance) * progress
            );
        }
    }
    return lookup.totalLength;
}

function toMarkingLatticePoint(
    point: WorldPoint,
    frame: CompiledRoadGeometry['frame'],
): IntegerPoint | undefined {
    const latticePoint = {
        x: Math.round((point.x - frame.anchorX) / SNAP_GRID),
        z: Math.round((point.z - frame.anchorZ) / SNAP_GRID),
    };
    return Number.isSafeInteger(latticePoint.x) &&
        Number.isSafeInteger(latticePoint.z)
        ? latticePoint
        : undefined;
}

function appendCurveSolidMarkings(
    markings: RoadMarkingGeometry[],
    sourceSegmentId: string,
    curve: Parameters<typeof sampleCubicBezierByDistance>[0],
    lookup: ReturnType<typeof createCubicBezierArcLengthLookup>,
    intervals: readonly VisibleInterval[],
    offset: number,
    materialRole: 'road' | 'highway',
): void {
    for (const interval of intervals) {
        for (
            let distance = interval.start;
            distance < interval.end - ROAD_MARKING_MIN_LENGTH;
            distance += ROAD_CURVE_MARKING_CHUNK_LENGTH
        ) {
            const length = Math.min(
                ROAD_CURVE_MARKING_CHUNK_LENGTH,
                interval.end - distance,
            );
            if (length > ROAD_MARKING_MIN_LENGTH) {
                markings.push(
                    createCurveMarking(
                        sourceSegmentId,
                        curve,
                        lookup,
                        distance,
                        length,
                        offset,
                        'solid',
                        materialRole,
                    ),
                );
            }
        }
    }
}

function appendCurveDashedMarkings(
    markings: RoadMarkingGeometry[],
    sourceSegmentId: string,
    curve: Parameters<typeof sampleCubicBezierByDistance>[0],
    lookup: ReturnType<typeof createCubicBezierArcLengthLookup>,
    intervals: readonly VisibleInterval[],
    offset: number,
    materialRole: 'road' | 'highway',
    markingPhaseOffset: number,
): void {
    for (const interval of intervals) {
        const period = ROAD_CENTER_DASH_LENGTH + ROAD_CENTER_DASH_GAP;
        for (
            let distance = firstDashStart(
                interval.start,
                markingPhaseOffset,
                period,
            );
            distance + ROAD_CENTER_DASH_LENGTH <=
            interval.end + GEOMETRY_EPSILON;
            distance += period
        ) {
            markings.push(
                createCurveMarking(
                    sourceSegmentId,
                    curve,
                    lookup,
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

function createCurveMarking(
    sourceSegmentId: string,
    curve: Parameters<typeof sampleCubicBezierByDistance>[0],
    lookup: ReturnType<typeof createCubicBezierArcLengthLookup>,
    startDistance: number,
    length: number,
    offset: number,
    style: 'solid' | 'dashed',
    materialRole: 'road' | 'highway',
): RoadMarkingGeometry {
    const sample = sampleCubicBezierByDistance(
        curve,
        lookup,
        startDistance + length / 2,
    );
    const perpendicular = { x: -sample.tangent.z, z: sample.tangent.x };
    return {
        sourceSegmentId,
        center: {
            x: sample.position.x + perpendicular.x * offset,
            z: sample.position.z + perpendicular.z * offset,
        },
        length,
        rotationY: normalizeLineRotation(
            -Math.atan2(sample.tangent.z, sample.tangent.x),
        ),
        style,
        materialRole,
    };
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
    compiledGeometry: CompiledRoadGeometry,
    segment: RoadSegment,
    start: WorldPoint,
    direction: SegmentDirection,
    offset: number,
): readonly VisibleInterval[] {
    const sourceGeometry = compiledGeometry.segments.find(
        (compiledSegment) => compiledSegment.sourceSegmentId === segment.id,
    );
    if (sourceGeometry === undefined) {
        return [];
    }

    const markingStrip = createMarkingStrip(
        start,
        direction,
        0,
        direction.length,
        offset,
        compiledGeometry.frame,
    );
    if (markingStrip === undefined) {
        return [];
    }

    const acceptedStrip = intersection(
        [markingStrip],
        [sourceGeometry.corridor],
    );
    if (!acceptedStrip.ok) {
        return [];
    }
    const visibleIntervals = projectRegionIntervals(
        acceptedStrip.value,
        start,
        direction,
        compiledGeometry.frame,
        direction.length,
    );
    const blockedIntervals: VisibleInterval[] = [];
    for (const otherGeometry of compiledGeometry.segments) {
        if (otherGeometry.sourceSegmentId === segment.id) {
            continue;
        }
        const blockedStrip = intersection(
            [markingStrip],
            [otherGeometry.corridor],
        );
        if (!blockedStrip.ok) {
            return [];
        }
        blockedIntervals.push(
            ...projectRegionIntervals(
                blockedStrip.value,
                start,
                direction,
                compiledGeometry.frame,
                direction.length,
            ),
        );
    }
    return subtractIntervals(
        visibleIntervals,
        mergeIntervals(blockedIntervals, direction.length),
        direction.length,
    );
}

function createMarkingStrip(
    start: WorldPoint,
    direction: SegmentDirection,
    startDistance: number,
    endDistance: number,
    offset: number,
    frame: CompiledRoadGeometry['frame'],
): IntegerPolygon | undefined {
    const halfWidth = ROAD_MARKING_WIDTH / 2 + ROAD_MARKING_CLIP_MARGIN;
    const firstCenter = pointAtDistance(
        start,
        direction,
        startDistance - ROAD_MARKING_CLIP_MARGIN,
        offset,
    );
    const secondCenter = pointAtDistance(
        start,
        direction,
        endDistance + ROAD_MARKING_CLIP_MARGIN,
        offset,
    );
    const worldCorners: readonly WorldPoint[] = [
        addPerpendicular(firstCenter, direction, -halfWidth),
        addPerpendicular(secondCenter, direction, -halfWidth),
        addPerpendicular(secondCenter, direction, halfWidth),
        addPerpendicular(firstCenter, direction, halfWidth),
    ];
    const latticeCorners: IntegerPoint[] = [];
    for (const corner of worldCorners) {
        const latticeCorner: IntegerPoint = {
            x: Math.round((corner.x - frame.anchorX) / SNAP_GRID),
            z: Math.round((corner.z - frame.anchorZ) / SNAP_GRID),
        };
        if (
            !Number.isSafeInteger(latticeCorner.x) ||
            !Number.isSafeInteger(latticeCorner.z)
        ) {
            return undefined;
        }
        latticeCorners.push(latticeCorner);
    }
    return { outer: latticeCorners };
}

function projectRegionIntervals(
    region: IntegerRegion,
    start: WorldPoint,
    direction: SegmentDirection,
    frame: CompiledRoadGeometry['frame'],
    length: number,
): readonly VisibleInterval[] {
    const outerIntervals = region.components.map((component) =>
        projectRingInterval(component.outer, start, direction, frame, length),
    );
    const holeIntervals = region.components.flatMap((component) =>
        (component.holes ?? []).map((hole) =>
            projectRingInterval(hole, start, direction, frame, length),
        ),
    );
    return subtractIntervals(
        mergeIntervals(outerIntervals, length),
        mergeIntervals(holeIntervals, length),
        length,
    );
}

function projectRingInterval(
    ring: readonly IntegerPoint[],
    start: WorldPoint,
    direction: SegmentDirection,
    frame: CompiledRoadGeometry['frame'],
    length: number,
): VisibleInterval {
    const distances = ring.map((point) =>
        projectDistance(
            start,
            {
                x: frame.anchorX + point.x * SNAP_GRID,
                z: frame.anchorZ + point.z * SNAP_GRID,
            },
            direction,
        ),
    );
    return {
        start: Math.max(0, Math.min(length, Math.min(...distances))),
        end: Math.max(0, Math.min(length, Math.max(...distances))),
    };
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

function pointAtDistance(
    start: WorldPoint,
    direction: SegmentDirection,
    distance: number,
    offset: number,
): WorldPoint {
    return {
        x: start.x + direction.x * distance + direction.perpendicularX * offset,
        z: start.z + direction.z * distance + direction.perpendicularZ * offset,
    };
}

function addPerpendicular(
    point: WorldPoint,
    direction: SegmentDirection,
    offset: number,
): WorldPoint {
    return {
        x: point.x + direction.perpendicularX * offset,
        z: point.z + direction.perpendicularZ * offset,
    };
}

function subtractIntervals(
    visibleIntervals: readonly VisibleInterval[],
    blockedIntervals: readonly VisibleInterval[],
    length: number,
): readonly VisibleInterval[] {
    let remaining = [...visibleIntervals];
    for (const blocked of blockedIntervals) {
        const next: VisibleInterval[] = [];
        for (const visible of remaining) {
            if (blocked.end <= visible.start || blocked.start >= visible.end) {
                next.push(visible);
                continue;
            }
            if (blocked.start - visible.start > GEOMETRY_EPSILON) {
                next.push({ start: visible.start, end: blocked.start });
            }
            if (visible.end - blocked.end > GEOMETRY_EPSILON) {
                next.push({ start: blocked.end, end: visible.end });
            }
        }
        remaining = next;
    }
    return mergeIntervals(remaining, length);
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
        if (length <= ROAD_MARKING_MIN_LENGTH) {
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
    markingPhaseOffset: number,
): void {
    for (const interval of intervals) {
        const period = ROAD_CENTER_DASH_LENGTH + ROAD_CENTER_DASH_GAP;
        for (
            let distance = firstDashStart(
                interval.start,
                markingPhaseOffset,
                period,
            );
            distance + ROAD_CENTER_DASH_LENGTH <=
            interval.end + GEOMETRY_EPSILON;
            distance += period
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

function firstDashStart(
    intervalStart: number,
    phaseOffset: number,
    period: number,
): number {
    return (
        Math.ceil((phaseOffset + intervalStart - GEOMETRY_EPSILON) / period) *
            period -
        phaseOffset
    );
}

function getMarkingPhaseOffset(segment: RoadSegment): number {
    return segment.markingPathId !== undefined &&
        segment.markingPhaseOffset !== undefined &&
        Number.isFinite(segment.markingPhaseOffset)
        ? segment.markingPhaseOffset
        : 0;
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

/** Returns the world-space rectangle occupied by one rendered marking strip. */
export function getRoadMarkingFootprint(
    marking: RoadMarkingGeometry,
): readonly WorldPoint[] {
    const direction = {
        x: Math.cos(marking.rotationY),
        z: -Math.sin(marking.rotationY),
    };
    const perpendicular = { x: -direction.z, z: direction.x };
    const halfLength = marking.length / 2;
    const halfWidth = ROAD_MARKING_WIDTH / 2;
    return [
        {
            x:
                marking.center.x -
                direction.x * halfLength -
                perpendicular.x * halfWidth,
            z:
                marking.center.z -
                direction.z * halfLength -
                perpendicular.z * halfWidth,
        },
        {
            x:
                marking.center.x +
                direction.x * halfLength -
                perpendicular.x * halfWidth,
            z:
                marking.center.z +
                direction.z * halfLength -
                perpendicular.z * halfWidth,
        },
        {
            x:
                marking.center.x +
                direction.x * halfLength +
                perpendicular.x * halfWidth,
            z:
                marking.center.z +
                direction.z * halfLength +
                perpendicular.z * halfWidth,
        },
        {
            x:
                marking.center.x -
                direction.x * halfLength +
                perpendicular.x * halfWidth,
            z:
                marking.center.z -
                direction.z * halfLength +
                perpendicular.z * halfWidth,
        },
    ];
}

function compareById(
    first: { readonly id: string },
    second: { readonly id: string },
): number {
    return first.id.localeCompare(second.id);
}
