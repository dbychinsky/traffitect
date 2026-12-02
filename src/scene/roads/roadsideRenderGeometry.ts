import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    ShapeUtils,
    Vector2,
} from 'three';
import {
    difference,
    type MultiPolygon,
    type Pair,
    type Polygon,
    type Ring,
    union,
} from 'polygon-clipping';
import {
    calculatePathOffsetPoint,
    calculatePolygonSignedArea,
    triangulateRoadPolygon,
} from '#/roads/roadGeometryPrimitives';
import { getRoadEndCap, ROAD_END_CAP_SEGMENTS } from '#/roads/roadEndCaps';
import type {
    RoadJunctionPolygon,
    RoadRenderLayout,
    RoadRenderSection,
} from '#/roads/roadGeometry';
import {
    getRoadProfileDescriptor,
    getRoadWidth,
    type RoadPoint,
    type RoadProfile,
    type RoadProfileDefinition,
} from '#/roads/model';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';
import { sceneColors } from '#/shared/theme/colors';

/**
 * Width of the raised curb at the pavement edge.
 */
export const ROAD_CURB_WIDTH: number = 0.08;

/**
 * Height of the raised curb above the asphalt surface.
 */
export const ROAD_CURB_HEIGHT: number = 0.07;

/**
 * Width of the pedestrian band measured from the pavement edge.
 */
export const ROAD_SIDEWALK_WIDTH: number = 0.325;

/**
 * Height of the sidewalk above the asphalt surface.
 */
export const ROAD_SIDEWALK_HEIGHT: number = 0.03;

/**
 * Radius of the fillet applied to concave sidewalk corners.
 */
export const ROAD_SIDEWALK_CORNER_RADIUS: number = 1.2;

const ROAD_SIDEWALK_MINIMUM_FILLET_TURN: number = 0.17;
const ROAD_SIDEWALK_FILLET_EDGE_USAGE: number = 0.95;
const ROAD_SIDEWALK_FILLET_STEP: number = Math.PI / 12;
const ROAD_SIDEWALK_ELEVATION: number = ROAD_ELEVATION + ROAD_SIDEWALK_HEIGHT;
const ROAD_WEDGE_MINIMUM_TURN: number = 0.002;
const ROAD_MINIMUM_CONTOUR_EDGE_LENGTH: number = 0.02;
const ROAD_SIDEWALK_CORNER_SEGMENTS: number = 12;
const ROAD_GEOMETRY_EPSILON: number = 0.000001;
const ROAD_PAVEMENT_SNAP_PRECISION: number = 1_000;

interface RoadsideGeometryBuilder {
    readonly colors: number[];
    readonly indices: number[];
    readonly positions: number[];
}

type RoadsideRenderSection = Omit<RoadRenderSection, 'profile'> & {
    readonly profile: RoadProfileDefinition;
};

type RoadsideRenderLayout = Omit<RoadRenderLayout, 'sections'> & {
    readonly sections: readonly RoadsideRenderSection[];
};

/**
 * Creates one batched roadside geometry from the exterior pavement union.
 *
 * The curb or sidewalk band is derived with boolean polygon operations.
 * This avoids self-intersecting offsets at concave junction corners.
 * The sidewalk replaces the curb: its raised edge meets the asphalt directly.
 */
export function createRoadsideGeometry(
    layout: RoadsideRenderLayout,
    treatment: RoadsideTreatment,
): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();

    if (treatment === 'none') {
        return geometry;
    }

    const builder: RoadsideGeometryBuilder = {
        colors: [],
        indices: [],
        positions: [],
    };
    const pavementUnion: MultiPolygon = createPavementUnion(layout);

    if (treatment === 'sidewalk') {
        appendSidewalkPolygons(
            builder,
            createSmoothedSidewalkPolygons(pavementUnion),
        );
    } else {
        appendCurbPolygons(
            builder,
            createPavementBandPolygons(pavementUnion, ROAD_CURB_WIDTH),
        );
    }

    setRoadsideGeometryAttributes(geometry, builder);

    return geometry;
}

/**
 * Returns the outer contours of the merged pavement footprint.
 *
 * Hole contours are omitted. Roadside bands are still built around holes.
 */
export function createExteriorPavementContours(
    layout: RoadsideRenderLayout,
): readonly (readonly RoadPoint[])[] {
    return createExteriorContoursFromUnion(createPavementUnion(layout));
}

function createPavementUnion(layout: RoadsideRenderLayout): MultiPolygon {
    const pavementPolygons: readonly Polygon[] = [
        ...layout.sections.map(createSectionPavementPolygon),
        ...layout.junctions.flatMap(createJunctionPavementPolygons),
        ...layout.sections.flatMap(createSectionEndCapPolygons),
    ].filter((polygon: Polygon) => polygon.length > 0);

    return createPolygonUnion(pavementPolygons);
}

function createPolygonUnion(polygons: readonly Polygon[]): MultiPolygon {
    if (polygons.length === 0) {
        return [];
    }

    return union(polygons[0], ...polygons.slice(1));
}

function createExteriorContoursFromUnion(
    pavementUnion: MultiPolygon,
): readonly (readonly RoadPoint[])[] {
    return pavementUnion.flatMap((polygon: Polygon) => {
        const outerRing: Ring | undefined = polygon[0];
        const contour: readonly RoadPoint[] =
            outerRing === undefined ? [] : createOpenContour(outerRing);

        return contour.length >= 3 ? [contour] : [];
    });
}

export interface PavementContour {
    readonly isHole: boolean;
    readonly points: readonly RoadPoint[];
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

function createSectionPavementPolygon(section: RoadsideRenderSection): Polygon {
    const descriptor = getRoadProfileDescriptor(section.profile);

    return [
        createRoadPavementRing(
            section.pathPoints,
            descriptor.rightBoundaryOffset,
            descriptor.rightBoundaryOffset,
            descriptor.leftBoundaryOffset,
            descriptor.leftBoundaryOffset,
        ),
    ];
}

function createSectionEndCapPolygons(
    section: RoadsideRenderSection,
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
                      startCap.radius,
                      ROAD_END_CAP_SEGMENTS,
                  ),
              ]),
        ...(endCap === null
            ? []
            : [
                  createCirclePolygon(
                      endCap.center,
                      endCap.radius,
                      ROAD_END_CAP_SEGMENTS,
                  ),
              ]),
    ];
}

function createJunctionPavementPolygons(
    junction: RoadJunctionPolygon,
): readonly Polygon[] {
    if (junction.pathPoints === null || junction.pathProfiles === null) {
        return createJunctionTrianglePolygons(junction.points);
    }

    return [
        [
            createRoadPavementRing(
                junction.pathPoints,
                getRoadWidthFromProfile(junction.pathProfiles[0]) / 2,
                getRoadWidthFromProfile(junction.pathProfiles[1]) / 2,
                -getRoadWidthFromProfile(junction.pathProfiles[0]) / 2,
                -getRoadWidthFromProfile(junction.pathProfiles[1]) / 2,
            ),
        ],
    ];
}

function createJunctionTrianglePolygons(
    points: readonly RoadPoint[],
): readonly Polygon[] {
    const triangleIndices: readonly number[] = triangulateRoadPolygon(points);
    const trianglePolygons: Polygon[] = [];

    for (let index: number = 0; index < triangleIndices.length; index += 3) {
        const triangle: readonly RoadPoint[] = [
            points[triangleIndices[index]],
            points[triangleIndices[index + 1]],
            points[triangleIndices[index + 2]],
        ];

        trianglePolygons.push([createClosedRing(triangle)]);
    }

    return trianglePolygons;
}

function createRoadPavementRing(
    pathPoints: readonly RoadPoint[],
    startRightOffset: number,
    endRightOffset: number,
    startLeftOffset: number,
    endLeftOffset: number,
): Ring {
    if (pathPoints.length < 2) {
        return [];
    }

    const rightEdge: readonly RoadPoint[] = createRoadEdgePath(
        pathPoints,
        startRightOffset,
        endRightOffset,
    );
    const leftEdge: readonly RoadPoint[] = createRoadEdgePath(
        pathPoints,
        startLeftOffset,
        endLeftOffset,
    );

    return createClosedRing([...rightEdge, ...[...leftEdge].reverse()]);
}

function createRoadEdgePath(
    pathPoints: readonly RoadPoint[],
    startOffset: number,
    endOffset: number,
): readonly RoadPoint[] {
    const progresses: readonly number[] = calculateProgresses(pathPoints);

    return pathPoints.map((_point: RoadPoint, pointIndex: number) => {
        const width: number = interpolateNumber(
            startOffset,
            endOffset,
            smoothStep(progresses[pointIndex]),
        );

        return calculatePathOffsetPoint(pathPoints, pointIndex, width);
    });
}

function createPavementBandPolygons(
    pavementUnion: MultiPolygon,
    width: number,
): MultiPolygon {
    if (pavementUnion.length === 0) {
        return [];
    }

    return difference(dilatePolygons(pavementUnion, width), pavementUnion);
}

/**
 * Builds the sidewalk with rounded concave corners.
 *
 * Reflex vertices of the outer sidewalk outline receive a tangent arc. The
 * fillet is applied directly to contours, which avoids further boolean
 * operations on many overlapping circles.
 */
function createSmoothedSidewalkPolygons(
    pavementUnion: MultiPolygon,
): MultiPolygon {
    if (pavementUnion.length === 0) {
        return [];
    }

    const sidewalkOutline: MultiPolygon = dilatePolygons(
        pavementUnion,
        ROAD_SIDEWALK_WIDTH,
    );
    const smoothedOutline: MultiPolygon = sidewalkOutline.map(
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
                              filletReflexVertices(
                                  contour,
                                  ROAD_SIDEWALK_CORNER_RADIUS,
                              ),
                          ),
                      ];
            }),
    );

    return difference(smoothedOutline, pavementUnion);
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

function dilatePolygons(shape: MultiPolygon, width: number): MultiPolygon {
    const extensionPolygons: readonly Polygon[] =
        createBoundaryContoursFromUnion(shape).flatMap(
            (contour: PavementContour) =>
                createPavementExtensionPolygons(contour, width),
        );

    return extensionPolygons.length === 0
        ? shape
        : union(shape, ...extensionPolygons);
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

    for (let index: number = 0; index < contour.length; index += 1) {
        const previous: RoadPoint =
            contour[(index + contour.length - 1) % contour.length];
        const start: RoadPoint = contour[index];
        const end: RoadPoint = contour[(index + 1) % contour.length];

        extensionPolygons.push(
            createPavementEdgePolygon(start, end, exteriorSide, width),
        );

        if (hasExteriorWedge(previous, start, end, exteriorSide)) {
            extensionPolygons.push(createPavementCornerPolygon(start, width));
        }
    }

    return extensionPolygons;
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
            toPair({ x: end.x + offset.x, z: end.z + offset.z }),
            toPair({ x: start.x + offset.x, z: start.z + offset.z }),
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

function appendSidewalkPolygons(
    builder: RoadsideGeometryBuilder,
    polygons: MultiPolygon,
): void {
    for (const polygon of polygons) {
        appendRaisedPolygon(
            builder,
            polygon,
            ROAD_SIDEWALK_ELEVATION,
            ROAD_ELEVATION,
            sceneColors.roadSidewalkTop,
            sceneColors.roadSidewalkFace,
        );
    }
}

function appendCurbPolygons(
    builder: RoadsideGeometryBuilder,
    polygons: MultiPolygon,
): void {
    for (const polygon of polygons) {
        appendRaisedPolygon(
            builder,
            polygon,
            ROAD_ELEVATION + ROAD_CURB_HEIGHT,
            ROAD_ELEVATION,
            sceneColors.roadCurbTop,
            sceneColors.roadCurbFace,
        );
    }
}

function appendRaisedPolygon(
    builder: RoadsideGeometryBuilder,
    polygon: Polygon,
    topElevation: number,
    baseElevation: number,
    topColorValue: string,
    faceColorValue: string,
): void {
    const contours: readonly (readonly RoadPoint[])[] = polygon
        .map(createOpenContour)
        .filter((contour: readonly RoadPoint[]) => contour.length >= 3);

    if (contours.length === 0) {
        return;
    }

    appendPolygonTop(builder, contours, topElevation, new Color(topColorValue));
    appendPolygonFaces(
        builder,
        contours,
        topElevation,
        baseElevation,
        new Color(faceColorValue),
    );
}

function appendPolygonTop(
    builder: RoadsideGeometryBuilder,
    contours: readonly (readonly RoadPoint[])[],
    elevation: number,
    color: Color,
): void {
    const outerContour: readonly RoadPoint[] = contours[0];
    const holeContours: readonly (readonly RoadPoint[])[] = contours.slice(1);
    const vertices: readonly RoadPoint[] = contours.flat();
    const triangles: readonly number[][] = ShapeUtils.triangulateShape(
        outerContour.map(toVector2),
        holeContours.map((contour: readonly RoadPoint[]) =>
            contour.map(toVector2),
        ),
    );
    const firstVertexIndex: number = builder.positions.length / 3;

    for (const point of vertices) {
        appendRoadsideVertex(builder, point, elevation, color);
    }

    for (const triangle of triangles) {
        appendNondegenerateTriangle(
            builder,
            firstVertexIndex + triangle[0],
            firstVertexIndex + triangle[1],
            firstVertexIndex + triangle[2],
        );
    }
}

function appendPolygonFaces(
    builder: RoadsideGeometryBuilder,
    contours: readonly (readonly RoadPoint[])[],
    topElevation: number,
    baseElevation: number,
    color: Color,
): void {
    for (const contour of contours) {
        appendContourFaces(
            builder,
            contour,
            topElevation,
            baseElevation,
            color,
        );
    }
}

function appendContourFaces(
    builder: RoadsideGeometryBuilder,
    contour: readonly RoadPoint[],
    topElevation: number,
    baseElevation: number,
    color: Color,
): void {
    for (let index: number = 0; index < contour.length; index += 1) {
        const start: RoadPoint = contour[index];
        const end: RoadPoint = contour[(index + 1) % contour.length];
        const firstVertexIndex: number = builder.positions.length / 3;

        appendRoadsideVertex(builder, start, topElevation, color);
        appendRoadsideVertex(builder, end, topElevation, color);
        appendRoadsideVertex(builder, start, baseElevation, color);
        appendRoadsideVertex(builder, end, baseElevation, color);
        appendNondegenerateTriangle(
            builder,
            firstVertexIndex,
            firstVertexIndex + 1,
            firstVertexIndex + 3,
        );
        appendNondegenerateTriangle(
            builder,
            firstVertexIndex,
            firstVertexIndex + 3,
            firstVertexIndex + 2,
        );
    }
}

function appendNondegenerateTriangle(
    builder: RoadsideGeometryBuilder,
    firstIndex: number,
    secondIndex: number,
    thirdIndex: number,
): void {
    const firstEdge: RoadPoint3D = subtractPosition(
        builder.positions,
        secondIndex,
        firstIndex,
    );
    const secondEdge: RoadPoint3D = subtractPosition(
        builder.positions,
        thirdIndex,
        firstIndex,
    );
    const doubleArea: number = Math.hypot(
        firstEdge.y * secondEdge.z - firstEdge.z * secondEdge.y,
        firstEdge.z * secondEdge.x - firstEdge.x * secondEdge.z,
        firstEdge.x * secondEdge.y - firstEdge.y * secondEdge.x,
    );

    if (doubleArea > ROAD_GEOMETRY_EPSILON) {
        builder.indices.push(firstIndex, secondIndex, thirdIndex);
    }
}

interface RoadPoint3D {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

function subtractPosition(
    positions: readonly number[],
    pointIndex: number,
    originIndex: number,
): RoadPoint3D {
    const pointOffset: number = pointIndex * 3;
    const originOffset: number = originIndex * 3;

    return {
        x: positions[pointOffset] - positions[originOffset],
        y: positions[pointOffset + 1] - positions[originOffset + 1],
        z: positions[pointOffset + 2] - positions[originOffset + 2],
    };
}

function createClosedRing(points: readonly RoadPoint[]): Ring {
    const contour: readonly RoadPoint[] = deduplicateContour(points);

    if (contour.length < 3) {
        return [];
    }

    return [...contour, contour[0]].map(toPair);
}

function createOpenContour(ring: Ring): readonly RoadPoint[] {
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

function appendRoadsideVertex(
    builder: RoadsideGeometryBuilder,
    point: RoadPoint,
    elevation: number,
    color: Color,
): void {
    builder.positions.push(point.x, elevation, point.z);
    builder.colors.push(color.r, color.g, color.b);
}

function setRoadsideGeometryAttributes(
    geometry: BufferGeometry,
    builder: RoadsideGeometryBuilder,
): void {
    geometry.setAttribute(
        'position',
        new Float32BufferAttribute(builder.positions, 3),
    );
    geometry.setAttribute(
        'color',
        new Float32BufferAttribute(builder.colors, 3),
    );
    geometry.setIndex(builder.indices);
    geometry.computeVertexNormals();
}

function calculateProgresses(points: readonly RoadPoint[]): readonly number[] {
    const distances: number[] = [0];

    for (let index: number = 1; index < points.length; index += 1) {
        distances.push(
            distances[index - 1] +
                calculateDistance(points[index - 1], points[index]),
        );
    }

    const totalDistance: number = distances.at(-1) ?? 0;

    return totalDistance <= ROAD_GEOMETRY_EPSILON
        ? distances.map(() => 0)
        : distances.map((distance: number) => distance / totalDistance);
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

function toVector2(point: RoadPoint): Vector2 {
    return new Vector2(point.x, point.z);
}

function getRoadWidthFromProfile(profile: RoadProfile): number {
    return getRoadWidth(profile);
}

function calculateDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(second.x - first.x, second.z - first.z);
}

function interpolateNumber(
    start: number,
    end: number,
    progress: number,
): number {
    return start + (end - start) * progress;
}

function smoothStep(progress: number): number {
    return progress * progress * (3 - 2 * progress);
}
