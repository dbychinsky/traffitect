import {
    difference,
    type MultiPolygon,
    type Pair,
    type Polygon,
    type Ring,
    union,
} from 'polygon-clipping';
import type { RoadPoint } from '#/roads/model';
import type { RoadPavementSection } from '#/roads/roadGeometry';
import {
    calculatePathOffsetPoint,
    calculatePolygonSignedArea,
} from '#/roads/roadGeometryPrimitives';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { getRoadEndCap, ROAD_END_CAP_SEGMENTS } from '#/roads/roadEndCaps';
import type { RoadEdgeOffsets } from '#/roads/widening/roadTransition';

/**
 * Radius of the fillet applied to concave sidewalk corners.
 */
export const ROAD_SIDEWALK_CORNER_RADIUS: number = 1.2;

/** Radius of the corners where two detached residential sidewalks meet. */
export const RESIDENTIAL_CORNER_RADIUS: number = 0.3;

const ROAD_SIDEWALK_MINIMUM_FILLET_TURN: number = 0.17;

const ROAD_SIDEWALK_FILLET_EDGE_USAGE: number = 0.95;

const ROAD_SIDEWALK_FILLET_STEP: number = Math.PI / 12;

const ROAD_WEDGE_MINIMUM_TURN: number = 0.002;

/** Bends up to about 20 degrees belong to a curve and not to a corner. */
const SMOOTH_JOINT_MINIMUM_COSINE: number = 0.94;

const ROAD_MINIMUM_CONTOUR_EDGE_LENGTH: number = 0.02;

const ROAD_SIDEWALK_CORNER_SEGMENTS: number = 12;

export const ROAD_GEOMETRY_EPSILON: number = 0.000001;

const ROAD_PAVEMENT_SNAP_PRECISION: number = 1_000;

/** Steps per scene unit for operations that fail with the exact points. */
const FALLBACK_SNAP_PRECISIONS: readonly number[] = [10_000, 4_096, 1_000];

export interface PavementContour {
    readonly isHole: boolean;
    readonly points: readonly RoadPoint[];
}

/**
 * Runs a boolean operation that can fail for almost identical coordinates.
 *
 * The library then reports an incomplete ring. Coarser coordinates, still far
 * below a visible size, join such points and let the operation finish.
 */
export function runPolygonOperation(
    operation: typeof union,
    shapes: readonly (MultiPolygon | Polygon)[],
): MultiPolygon {
    try {
        return operation(shapes[0], ...shapes.slice(1));
    } catch (error) {
        for (const precision of FALLBACK_SNAP_PRECISIONS) {
            const snapped = shapes.map((shape) => snapShape(shape, precision));
            try {
                return operation(snapped[0], ...snapped.slice(1));
            } catch {
                // The next precision is coarser.
            }
        }
        throw error;
    }
}

function snapShape(
    shape: MultiPolygon | Polygon,
    precision: number,
): MultiPolygon {
    const polygons: MultiPolygon = isMultiPolygon(shape) ? shape : [shape];

    return polygons.map((polygon) =>
        polygon.map((ring) =>
            ring.map(([x, z]): Pair => [
                Math.round(x * precision) / precision,
                Math.round(z * precision) / precision,
            ]),
        ),
    );
}

function isMultiPolygon(shape: MultiPolygon | Polygon): shape is MultiPolygon {
    return Array.isArray(shape[0]?.[0]?.[0]);
}

/**
 * Returns every boundary contour of the pavement, including enclosed holes.
 *
 * The exterior of the pavement lies outside an outer ring and inside a hole
 * ring, so the offset side depends on both the winding and the ring kind.
 */
function createBoundaryContoursFromUnion(
    pavementUnion: MultiPolygon,
): readonly PavementContour[] {
    return pavementUnion.flatMap((polygon: Polygon) =>
        polygon
            .map((ring: Ring, ringIndex: number) => ({
                isHole: ringIndex > 0,
                points: removeShortContourEdges(createOpenContour(ring)),
            }))
            .filter((contour: PavementContour) => contour.points.length >= 3),
    );
}

/**
 * Drops vertices that create sliver edges where overlapping pavement shapes
 * meet. Such edges make the roadside boolean operations numerically unstable.
 */
function removeShortContourEdges(
    contour: readonly RoadPoint[],
): readonly RoadPoint[] {
    const result: RoadPoint[] = [];

    for (const point of contour) {
        if (
            result.length === 0 ||
            calculateDistance(result.at(-1)!, point) >=
                ROAD_MINIMUM_CONTOUR_EDGE_LENGTH
        ) {
            result.push(point);
        }
    }

    while (
        result.length > 1 &&
        calculateDistance(result[0], result.at(-1)!) <
            ROAD_MINIMUM_CONTOUR_EDGE_LENGTH
    ) {
        result.pop();
    }

    return result;
}

export function createSectionEndCapPolygons(
    section: RoadPavementSection,
    margin: number = 0,
): readonly Polygon[] {
    const startCap = section.hasStartCap
        ? getRoadEndCap(section.pathPoints, section.profile, 'start')
        : null;
    const endCap = section.hasEndCap
        ? getRoadEndCap(section.pathPoints, section.profile, 'end')
        : null;

    return [
        ...(startCap === null
            ? []
            : [
                  createCirclePolygon(
                      startCap.center,
                      startCap.radius + margin,
                      ROAD_END_CAP_SEGMENTS,
                  ),
              ]),
        ...(endCap === null
            ? []
            : [
                  createCirclePolygon(
                      endCap.center,
                      endCap.radius + margin,
                      ROAD_END_CAP_SEGMENTS,
                  ),
              ]),
    ];
}

export function createRoadPavementRing(
    pathPoints: readonly RoadPoint[],
    { left, right }: RoadEdgeOffsets,
): Ring {
    if (pathPoints.length < 2) {
        return [];
    }

    const createEdge = (offsets: readonly number[]): readonly RoadPoint[] =>
        pathPoints.map((_, index) =>
            calculatePathOffsetPoint(pathPoints, index, offsets[index]),
        );

    return createClosedRing([
        ...createEdge(right),
        ...[...createEdge(left)].reverse(),
    ]);
}

export function createPavementBandPolygons(
    pavementUnion: MultiPolygon,
    width: number,
): MultiPolygon {
    if (pavementUnion.length === 0) {
        return [];
    }

    return runPolygonOperation(difference, [
        dilatePolygons(pavementUnion, width),
        pavementUnion,
    ]);
}

/** Builds the sidewalk beside the asphalt with rounded concave corners. */
export function createSmoothedSidewalkPolygons(
    pavementUnion: MultiPolygon,
    width: number,
): MultiPolygon {
    return pavementUnion.length === 0
        ? []
        : runPolygonOperation(difference, [
              createSmoothedOutline(pavementUnion, width),
              pavementUnion,
          ]);
}

/**
 * Returns the pavement and the land around it up to a distance.
 *
 * Reflex vertices of the outline receive a tangent arc. The fillet is applied
 * directly to contours, which avoids further boolean operations on many
 * overlapping circles.
 */
export function createSmoothedOutline(
    pavementUnion: MultiPolygon,
    width: number,
    cornerRadius: number = ROAD_SIDEWALK_CORNER_RADIUS,
): MultiPolygon {
    return dilatePolygons(pavementUnion, width).map(
        (polygon: Polygon): Polygon =>
            polygon.flatMap((ring: Ring, ringIndex: number): Ring[] => {
                const contour: PavementContour = {
                    isHole: ringIndex > 0,
                    points: removeShortContourEdges(createOpenContour(ring)),
                };

                return contour.points.length < 3
                    ? []
                    : [
                          createClosedRing(
                              filletReflexVertices(contour, cornerRadius),
                          ),
                      ];
            }),
    );
}

interface ContourFillet {
    readonly turnAngle: number;
    readonly outgoingNormal: RoadPoint;
    readonly incomingNormal: RoadPoint;
    readonly tangentLength: number;
}

/**
 * Replaces each sharp reflex vertex of a contour with a tangent arc.
 *
 * Tangent lengths that would overlap along a shared edge are scaled down
 * together, so an acute corner may use the full free length of its edges.
 */
export function filletReflexVertices(
    pavementContour: PavementContour,
    radius: number,
): readonly RoadPoint[] {
    const contour: readonly RoadPoint[] = pavementContour.points;
    const exteriorSide: 1 | -1 = resolveExteriorSide(pavementContour);
    const fillets: (ContourFillet | null)[] = contour.map(
        (vertex: RoadPoint, index: number) =>
            createContourFillet(
                contour[(index + contour.length - 1) % contour.length],
                vertex,
                contour[(index + 1) % contour.length],
                exteriorSide,
                radius,
            ),
    );
    const scales: readonly number[] = fillets.map(
        (_fillet: ContourFillet | null, index: number) =>
            Math.min(
                calculateEdgeFilletScale(contour, fillets, index),
                calculateEdgeFilletScale(
                    contour,
                    fillets,
                    (index + contour.length - 1) % contour.length,
                ),
            ),
    );
    const result: RoadPoint[] = [];

    contour.forEach((vertex: RoadPoint, index: number) => {
        const fillet: ContourFillet | null = fillets[index];

        if (fillet === null) {
            result.push(vertex);
            return;
        }

        result.push(
            ...sampleContourFillet(
                contour[(index + contour.length - 1) % contour.length],
                vertex,
                fillet,
                scales[index],
            ),
        );
    });

    return result;
}

function createContourFillet(
    previous: RoadPoint,
    vertex: RoadPoint,
    next: RoadPoint,
    exteriorSide: 1 | -1,
    radius: number,
): ContourFillet | null {
    const incoming: RoadPoint = normalizeDirection(previous, vertex);
    const outgoing: RoadPoint = normalizeDirection(vertex, next);
    const incomingNormal: RoadPoint = {
        x: -incoming.z * exteriorSide,
        z: incoming.x * exteriorSide,
    };
    const turnToExterior: number =
        outgoing.x * incomingNormal.x + outgoing.z * incomingNormal.z;
    const turnAngle: number = Math.acos(
        Math.min(
            1,
            Math.max(-1, incoming.x * outgoing.x + incoming.z * outgoing.z),
        ),
    );

    if (turnToExterior <= 0 || turnAngle < ROAD_SIDEWALK_MINIMUM_FILLET_TURN) {
        return null;
    }

    return {
        incomingNormal,
        outgoingNormal: {
            x: -outgoing.z * exteriorSide,
            z: outgoing.x * exteriorSide,
        },
        tangentLength: radius * Math.tan(turnAngle / 2),
        turnAngle,
    };
}

/**
 * Returns the factor that keeps both fillets on one edge within its length.
 */
function calculateEdgeFilletScale(
    contour: readonly RoadPoint[],
    fillets: readonly (ContourFillet | null)[],
    startIndex: number,
): number {
    const endIndex: number = (startIndex + 1) % contour.length;
    const demand: number =
        (fillets[startIndex]?.tangentLength ?? 0) +
        (fillets[endIndex]?.tangentLength ?? 0);
    const edgeLength: number = calculateDistance(
        contour[startIndex],
        contour[endIndex],
    );

    return demand <= edgeLength * ROAD_SIDEWALK_FILLET_EDGE_USAGE
        ? 1
        : (edgeLength * ROAD_SIDEWALK_FILLET_EDGE_USAGE) / demand;
}

function sampleContourFillet(
    previous: RoadPoint,
    vertex: RoadPoint,
    fillet: ContourFillet,
    scale: number,
): readonly RoadPoint[] {
    const incoming: RoadPoint = normalizeDirection(previous, vertex);
    const tangentLength: number = fillet.tangentLength * scale;
    const arcRadius: number = tangentLength / Math.tan(fillet.turnAngle / 2);
    const center: RoadPoint = {
        x:
            vertex.x -
            incoming.x * tangentLength +
            fillet.incomingNormal.x * arcRadius,
        z:
            vertex.z -
            incoming.z * tangentLength +
            fillet.incomingNormal.z * arcRadius,
    };
    const startAngle: number = Math.atan2(
        -fillet.incomingNormal.z,
        -fillet.incomingNormal.x,
    );
    const endAngle: number = Math.atan2(
        -fillet.outgoingNormal.z,
        -fillet.outgoingNormal.x,
    );
    const sweep: number = Math.atan2(
        Math.sin(endAngle - startAngle),
        Math.cos(endAngle - startAngle),
    );
    const segments: number = Math.max(
        1,
        Math.ceil(Math.abs(sweep) / ROAD_SIDEWALK_FILLET_STEP),
    );
    const points: RoadPoint[] = [];

    for (let step: number = 0; step <= segments; step += 1) {
        const angle: number = startAngle + (sweep * step) / segments;

        points.push({
            x: center.x + Math.cos(angle) * arcRadius,
            z: center.z + Math.sin(angle) * arcRadius,
        });
    }

    return points;
}

export function dilatePolygons(
    shape: MultiPolygon,
    width: number,
): MultiPolygon {
    const extensionPolygons: readonly Polygon[] =
        createBoundaryContoursFromUnion(shape).flatMap(
            (contour: PavementContour) =>
                createPavementExtensionPolygons(contour, width),
        );

    return extensionPolygons.length === 0
        ? shape
        : runPolygonOperation(union, [shape, ...extensionPolygons]);
}

function resolveExteriorSide(pavementContour: PavementContour): 1 | -1 {
    const windingSide: 1 | -1 =
        calculatePolygonSignedArea(pavementContour.points) >= 0 ? -1 : 1;

    return pavementContour.isHole ? (windingSide === 1 ? -1 : 1) : windingSide;
}

function createPavementExtensionPolygons(
    pavementContour: PavementContour,
    width: number,
): readonly Polygon[] {
    const contour: readonly RoadPoint[] = pavementContour.points;
    const exteriorSide: 1 | -1 = resolveExteriorSide(pavementContour);
    const extensionPolygons: Polygon[] = [];
    const joints: readonly (RoadPoint | null)[] = contour.map((vertex, index) =>
        createSmoothJoint(
            contour[(index + contour.length - 1) % contour.length],
            vertex,
            contour[(index + 1) % contour.length],
            exteriorSide * width,
        ),
    );

    for (let index: number = 0; index < contour.length; index += 1) {
        const previous: RoadPoint =
            contour[(index + contour.length - 1) % contour.length];
        const start: RoadPoint = contour[index];
        const endIndex: number = (index + 1) % contour.length;
        const end: RoadPoint = contour[endIndex];

        extensionPolygons.push(
            createPavementEdgePolygon(
                start,
                end,
                exteriorSide,
                width,
                joints[index],
                joints[endIndex],
            ),
        );

        if (
            joints[index] === null &&
            hasExteriorWedge(previous, start, end, exteriorSide)
        ) {
            extensionPolygons.push(createPavementCornerPolygon(start, width));
        }
    }

    return extensionPolygons;
}

/**
 * Returns the common outer corner of two bands that meet at a gentle bend.
 *
 * Bands with a common corner neither overlap nor leave a gap. A finely sampled
 * curve then needs no circle at each of its points. Returns null for a sharp
 * bend or for edges that are too short for the width of the band.
 */
function createSmoothJoint(
    previous: RoadPoint,
    vertex: RoadPoint,
    next: RoadPoint,
    signedWidth: number,
): RoadPoint | null {
    const incoming: RoadPoint = normalizeDirection(previous, vertex);
    const outgoing: RoadPoint = normalizeDirection(vertex, next);
    const cosine: number = incoming.x * outgoing.x + incoming.z * outgoing.z;
    if (cosine < SMOOTH_JOINT_MINIMUM_COSINE) return null;

    const halfTangent: number = Math.sqrt((1 - cosine) / (1 + cosine));
    const shortestEdge: number = Math.min(
        calculateDistance(previous, vertex),
        calculateDistance(vertex, next),
    );
    if (halfTangent * Math.abs(signedWidth) > shortestEdge * 0.45) return null;

    const scale: number = signedWidth / (1 + cosine);

    return {
        x: vertex.x - (incoming.z + outgoing.z) * scale,
        z: vertex.z + (incoming.x + outgoing.x) * scale,
    };
}

/**
 * Detects a contour vertex that leaves a gap between adjacent edge bands.
 *
 * Concave and almost straight vertices are covered by the edge bands. Skipping
 * them avoids near-degenerate boolean operations on finely sampled curves.
 */
function hasExteriorWedge(
    previous: RoadPoint,
    vertex: RoadPoint,
    next: RoadPoint,
    exteriorSide: 1 | -1,
): boolean {
    const incoming: RoadPoint = normalizeDirection(previous, vertex);
    const outgoing: RoadPoint = normalizeDirection(vertex, next);
    const exteriorNormal: RoadPoint = {
        x: -incoming.z * exteriorSide,
        z: incoming.x * exteriorSide,
    };
    const turnAwayFromExterior: number = -(
        outgoing.x * exteriorNormal.x +
        outgoing.z * exteriorNormal.z
    );

    return turnAwayFromExterior > ROAD_WEDGE_MINIMUM_TURN;
}

function createPavementEdgePolygon(
    start: RoadPoint,
    end: RoadPoint,
    exteriorSide: 1 | -1,
    width: number,
    startJoint: RoadPoint | null,
    endJoint: RoadPoint | null,
): Polygon {
    const direction: RoadPoint = normalizeDirection(start, end);
    const normal: RoadPoint = { x: -direction.z, z: direction.x };
    const offset: RoadPoint = {
        x: normal.x * exteriorSide * width,
        z: normal.z * exteriorSide * width,
    };

    return [
        [
            toPair(start),
            toPair(end),
            toPair(endJoint ?? { x: end.x + offset.x, z: end.z + offset.z }),
            toPair(
                startJoint ?? { x: start.x + offset.x, z: start.z + offset.z },
            ),
            toPair(start),
        ],
    ];
}

function createPavementCornerPolygon(
    center: RoadPoint,
    width: number,
): Polygon {
    return createCirclePolygon(center, width, ROAD_SIDEWALK_CORNER_SEGMENTS);
}

function createCirclePolygon(
    center: RoadPoint,
    radius: number,
    segments: number = ROAD_END_CAP_SEGMENTS,
): Polygon {
    const ring: Ring = [];

    for (let index: number = 0; index <= segments; index += 1) {
        const angle: number = (index / segments) * Math.PI * 2;

        ring.push(
            toPair({
                x: center.x + Math.cos(angle) * radius,
                z: center.z + Math.sin(angle) * radius,
            }),
        );
    }

    return [ring];
}

export function createClosedRing(points: readonly RoadPoint[]): Ring {
    const contour: readonly RoadPoint[] = deduplicateContour(points);

    if (contour.length < 3) {
        return [];
    }

    return [...contour, contour[0]].map(toPair);
}

export function createOpenContour(ring: Ring): readonly RoadPoint[] {
    const contour: readonly RoadPoint[] = deduplicateContour(
        ring.map(fromPair),
    );

    if (contour.length === 0) {
        return [];
    }

    return arePointsEqual(contour[0], contour.at(-1)!)
        ? contour.slice(0, -1)
        : contour;
}

function deduplicateContour(
    points: readonly RoadPoint[],
): readonly RoadPoint[] {
    const result: RoadPoint[] = [];

    for (const point of points) {
        if (result.length === 0 || !arePointsEqual(result.at(-1)!, point)) {
            result.push(point);
        }
    }

    return result;
}

function normalizeDirection(start: RoadPoint, end: RoadPoint): RoadPoint {
    const length: number = calculateDistance(start, end);

    return length <= ROAD_GEOMETRY_EPSILON
        ? { x: 0, z: 0 }
        : {
              x: (end.x - start.x) / length,
              z: (end.z - start.z) / length,
          };
}

function arePointsEqual(first: RoadPoint, second: RoadPoint): boolean {
    return calculateDistance(first, second) <= ROAD_GEOMETRY_EPSILON;
}

function toPair(point: RoadPoint): Pair {
    return [snapPavementCoordinate(point.x), snapPavementCoordinate(point.z)];
}

function fromPair(pair: Pair): RoadPoint {
    return { x: pair[0], z: pair[1] };
}

function snapPavementCoordinate(coordinate: number): number {
    return (
        Math.round(coordinate * ROAD_PAVEMENT_SNAP_PRECISION) /
        ROAD_PAVEMENT_SNAP_PRECISION
    );
}
