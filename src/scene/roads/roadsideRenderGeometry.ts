import {
    BufferGeometry,
    Float32BufferAttribute,
    ShapeUtils,
    Vector2,
} from 'three';
import {
    difference,
    intersection,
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
import { distanceToSegment } from '#/roads/roadPavement';
import { getRoadEndCap, ROAD_END_CAP_SEGMENTS } from '#/roads/roadEndCaps';
import type {
    RoadPavementJunction,
    RoadPavementLayout,
    RoadPavementSection,
} from '#/roads/roadGeometry';
import {
    getRoadProfileDescriptor,
    isHighwayProfile,
    type RoadPoint,
} from '#/roads/model';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';
import type { DrivewayAccess } from '#/scene/roads/drivewayAccess';
import { SCENERY_KINDS } from '#/scenery/scenery';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';
import {
    ROAD_CURB_TEXTURE_TILE_SIZE,
    ROAD_SIDEWALK_TEXTURE_TILE_LENGTH,
    ROAD_SIDEWALK_TEXTURE_TILE_WIDTH,
} from '#/scene/roads/roadsideTexture';
import {
    calculateDistance,
    smoothStep,
    interpolateNumber,
} from '#/roads/roadNetworkPrimitives';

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
/** Makes the cut along a highway wider than the band that it removes. */
const HIGHWAY_BAND_MARGIN: number = 0.05;
/** Largest distance between a road end and the edge of its junction. */
const JUNCTION_EDGE_TOLERANCE: number = 0.01;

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
/** Bends up to about 20 degrees belong to a curve and not to a corner. */
const SMOOTH_JOINT_MINIMUM_COSINE: number = 0.94;
const ROAD_MINIMUM_CONTOUR_EDGE_LENGTH: number = 0.02;
const ROAD_SIDEWALK_CORNER_SEGMENTS: number = 12;
const ROAD_GEOMETRY_EPSILON: number = 0.000001;
/** Stays above the epsilon after rounding to 32-bit positions. */
const MINIMUM_TRIANGLE_DOUBLE_AREA: number = 0.000002;
const ROAD_PAVEMENT_SNAP_PRECISION: number = 1_000;
/** Steps per scene unit for operations that fail with the exact points. */
const FALLBACK_SNAP_PRECISIONS: readonly number[] = [10_000, 4_096, 1_000];

/** Material slot of horizontal roadside surfaces. */
export const ROADSIDE_TOP_MATERIAL_INDEX: number = 0;

/** Material slot of vertical roadside faces. */
export const ROADSIDE_FACE_MATERIAL_INDEX: number = 1;

/**
 * One straight edge of the asphalt boundary used to align top textures.
 * `offset` is the distance along the boundary ring up to the edge start.
 */
interface PavementEdgeFrame {
    readonly directionX: number;
    readonly directionZ: number;
    readonly length: number;
    readonly offset: number;
    readonly ringIndex: number;
    readonly startX: number;
    readonly startZ: number;
}

/**
 * Cell size of the spatial grid over the asphalt boundary edges.
 * A cell lists every edge within `EDGE_SEARCH_RADIUS` of the cell, so a nearest
 * edge closer than that radius is found from one cell.
 */
const EDGE_GRID_CELL_SIZE: number = 2;
const EDGE_SEARCH_RADIUS: number = 1;

/** Straight edges of every asphalt boundary ring and the ring perimeters. */
interface PavementEdges {
    /** Edges listed per grid cell, see `EDGE_GRID_CELL_SIZE`. */
    readonly cells: ReadonlyMap<number, readonly PavementEdgeFrame[]>;
    readonly frames: readonly PavementEdgeFrame[];
    readonly ringLengths: readonly number[];
}

/** Nearest point of the asphalt boundary for one position. */
interface PavementEdgeProjection {
    /** Distance along the boundary ring up to the nearest point. */
    readonly along: number;
    /** Distance from the position to the nearest point. */
    readonly distance: number;
    readonly frame: PavementEdgeFrame;
}

/** Texture tile size along and across the road edge. */
interface TopTextureTile {
    readonly length: number;
    readonly width: number;
}

const SIDEWALK_TOP_TEXTURE_TILE: TopTextureTile = {
    length: ROAD_SIDEWALK_TEXTURE_TILE_LENGTH,
    width: ROAD_SIDEWALK_TEXTURE_TILE_WIDTH,
};

const CURB_TOP_TEXTURE_TILE: TopTextureTile = {
    length: ROAD_CURB_TEXTURE_TILE_SIZE,
    width: ROAD_CURB_TEXTURE_TILE_SIZE,
};

/**
 * Largest distance in scene units that texture coordinates of a top triangle
 * may deviate from the exact boundary projection at its centroid.
 * Triangles above this error are split so joints follow the asphalt boundary.
 */
export const ROADSIDE_TOP_UV_TOLERANCE: number = 0.01;

/**
 * Largest ratio between the distance along the boundary and the longest edge of
 * a top triangle. Arcs make the boundary longer than the chords of triangles
 * that follow it; larger ratios point to a ring start or a concave corner.
 */
export const ROADSIDE_TOP_MAX_STRETCH: number = 2;

/** Shortest edge in scene units that a top triangle is split down to. */
export const ROADSIDE_TOP_MIN_TRIANGLE_EDGE: number = 0.05;

/** Texture coordinates of the three corners of a top triangle. */
interface TriangleUvs {
    /** Whether the coordinates follow the boundary projection closely. */
    readonly isAccurate: boolean;
    readonly uvs: readonly (readonly [number, number])[];
}

interface RoadsideGeometryBuilder {
    readonly faceIndices: number[];
    readonly positions: number[];
    readonly topIndices: number[];
    readonly uvs: number[];
}

/**
 * Creates one batched roadside geometry from the exterior pavement union.
 *
 * The geometry has two material groups. Group `ROADSIDE_TOP_MATERIAL_INDEX`
 * holds the horizontal top surfaces and group `ROADSIDE_FACE_MATERIAL_INDEX`
 * holds the vertical side faces.
 * Top surfaces are aligned to the asphalt boundary: every vertex is projected
 * onto its nearest boundary point. The horizontal coordinate is the distance
 * along the boundary up to that point and the vertical coordinate is the
 * distance from it, so joints cross the band at right angles and fan out
 * around rounded corners.
 * Side faces use the distance along the contour as the horizontal coordinate,
 * so curb stone joints follow the road edge.
 *
 * The curb or sidewalk band is derived with boolean polygon operations.
 * This avoids self-intersecting offsets at concave junction corners.
 * The sidewalk replaces the curb: its raised edge meets the asphalt directly.
 * A highway has neither of them.
 */
export function createRoadsideGeometry(
    layout: RoadPavementLayout,
    treatment: RoadsideTreatment,
    accesses: readonly DrivewayAccess[] = [],
): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();

    if (treatment === 'none') {
        return geometry;
    }

    const builder: RoadsideGeometryBuilder = {
        faceIndices: [],
        positions: [],
        topIndices: [],
        uvs: [],
    };
    const pavementUnion: MultiPolygon = createPavementUnion(layout);
    const edgeFrames: PavementEdges = createPavementEdges(pavementUnion);

    if (treatment === 'sidewalk') {
        const band = removeHighwaySides(
            createSmoothedSidewalkPolygons(pavementUnion),
            layout,
            ROAD_SIDEWALK_WIDTH,
        );
        appendSidewalkPolygons(
            builder,
            lowerDrivewayCrossings(
                builder,
                band,
                accesses,
                edgeFrames,
                ROAD_SIDEWALK_WIDTH,
                ROAD_SIDEWALK_HEIGHT,
                SIDEWALK_TOP_TEXTURE_TILE,
            ),
            edgeFrames,
        );
    } else {
        const band = removeHighwaySides(
            createPavementBandPolygons(pavementUnion, ROAD_CURB_WIDTH),
            layout,
            ROAD_CURB_WIDTH,
        );
        appendCurbPolygons(
            builder,
            lowerDrivewayCrossings(
                builder,
                band,
                accesses,
                edgeFrames,
                ROAD_CURB_WIDTH,
                ROAD_CURB_HEIGHT,
                CURB_TOP_TEXTURE_TILE,
            ),
            edgeFrames,
        );
    }

    setRoadsideGeometryAttributes(geometry, builder);

    return geometry;
}

function lowerDrivewayCrossings(
    builder: RoadsideGeometryBuilder,
    band: MultiPolygon,
    accesses: readonly DrivewayAccess[],
    edges: PavementEdges,
    bandWidth: number,
    height: number,
    texture: TopTextureTile,
): MultiPolygon {
    if (band.length === 0 || edges.frames.length === 0) return band;
    const cuts: Polygon[] = [];
    for (const access of accesses) {
        const projection = projectOntoPavementEdges(
            edges,
            access.object.position.x,
            access.object.position.z,
        );
        const depth = SCENERY_KINDS[access.object.kind].footprint.depth;
        if (
            projection === null ||
            projection.distance >
                Math.hypot(access.width, depth) / 2 + bandWidth
        )
            continue;
        const ring: Ring = access.corners.map(({ x, z }) => [x, z]);
        ring.push(ring[0]);
        cuts.push([ring]);
    }
    if (cuts.length === 0) return band;
    const mask: MultiPolygon = runPolygonOperation(union, cuts);
    const crossing: MultiPolygon = runPolygonOperation(intersection, [
        band,
        mask,
    ]);
    if (crossing.length === 0) return band;
    const elevation = (point: RoadPoint): number =>
        ROAD_ELEVATION +
        height *
            Math.min(
                1,
                (projectOntoPavementEdges(edges, point.x, point.z)?.distance ??
                    bandWidth) / bandWidth,
            );
    for (const polygon of crossing) {
        const contours = polygon
            .map(createOpenContour)
            .filter((contour) => contour.length >= 3);
        if (contours.length === 0) continue;
        appendPolygonTop(
            builder,
            contours,
            ROAD_ELEVATION + height,
            texture,
            edges,
            elevation,
        );
        appendPolygonFaces(
            builder,
            contours,
            ROAD_ELEVATION + height,
            ROAD_ELEVATION,
            elevation,
        );
    }
    return runPolygonOperation(difference, [band, mask]);
}

/** Cuts the band along highways out of the band of the complete network. */
function removeHighwaySides(
    band: MultiPolygon,
    layout: RoadPavementLayout,
    bandWidth: number,
): MultiPolygon {
    const width: number = bandWidth + HIGHWAY_BAND_MARGIN;
    const { leftBoundaryOffset, rightBoundaryOffset } =
        getRoadProfileDescriptor('highway');
    const createStrip = (path: readonly RoadPoint[]): Polygon => [
        createRoadPavementRing(
            path,
            rightBoundaryOffset + width,
            rightBoundaryOffset + width,
            leftBoundaryOffset - width,
            leftBoundaryOffset - width,
        ),
    ];
    const strips: readonly Polygon[] = [
        ...layout.sections.flatMap((section) =>
            isHighwayProfile(section.profile)
                ? [
                      createStrip(section.pathPoints),
                      ...createSectionEndCapPolygons(section, width),
                  ]
                : [],
        ),
        ...layout.junctions.flatMap(({ pathPoints, pathProfiles }) =>
            pathPoints !== null && pathProfiles?.every(isHighwayProfile)
                ? [createStrip(pathPoints)]
                : [],
        ),
        ...createBareJunctionSides(layout, width),
    ];

    return band.length === 0 || strips.length === 0
        ? band
        : runPolygonOperation(difference, [band, ...strips]);
}

/**
 * Covers the band beside a junction where a highway continues straight and no
 * road joins, such as the far side of a T-junction.
 */
function createBareJunctionSides(
    { junctions, sections }: RoadPavementLayout,
    width: number,
): readonly Polygon[] {
    const { rightBoundaryOffset } = getRoadProfileDescriptor('highway');
    const ends: readonly RoadPoint[] = sections.flatMap(
        ({ pathPoints, profile }) =>
            isHighwayProfile(profile)
                ? [pathPoints[0], pathPoints[pathPoints.length - 1]]
                : [],
    );

    return junctions.flatMap(({ pathPoints, points }) => {
        if (pathPoints !== null) return [];

        const junctionEnds: readonly RoadPoint[] = ends.filter(
            (end) => distanceToRing(end, points) < JUNCTION_EDGE_TOLERANCE,
        );

        return junctionEnds.flatMap((start, index) =>
            junctionEnds.slice(index + 1).flatMap((end) => {
                const length: number = calculateDistance(start, end);
                if (length < JUNCTION_EDGE_TOLERANCE) return [];

                const normal: RoadPoint = {
                    x: -(end.z - start.z) / length,
                    z: (end.x - start.x) / length,
                };
                const offsets: readonly number[] = points.map(
                    ({ x, z }) =>
                        (x - start.x) * normal.x + (z - start.z) * normal.z,
                );

                return [-1, 1].flatMap((side): Polygon[] => {
                    const extent: number = Math.max(
                        ...offsets.map((offset) => offset * side),
                    );
                    if (
                        extent >
                        rightBoundaryOffset + JUNCTION_EDGE_TOLERANCE
                    ) {
                        return [];
                    }
                    const shift = (point: RoadPoint, offset: number) => ({
                        x: point.x + normal.x * offset * side,
                        z: point.z + normal.z * offset * side,
                    });
                    const outer: number = rightBoundaryOffset + width;

                    return [
                        [
                            createClosedRing([
                                start,
                                end,
                                shift(end, outer),
                                shift(start, outer),
                            ]),
                        ],
                    ];
                });
            }),
        );
    });
}

function distanceToRing(point: RoadPoint, ring: readonly RoadPoint[]): number {
    return Math.min(
        ...ring.map((start, index) =>
            distanceToSegment(point, start, ring[(index + 1) % ring.length]),
        ),
    );
}

/**
 * Returns the outer contours of the merged pavement footprint.
 *
 * Hole contours are omitted. Roadside bands are still built around holes.
 */
export function createExteriorPavementContours(
    layout: RoadPavementLayout,
): readonly (readonly RoadPoint[])[] {
    return createExteriorContoursFromUnion(createPavementUnion(layout));
}

function createPavementUnion(layout: RoadPavementLayout): MultiPolygon {
    const pavementPolygons: readonly Polygon[] = [
        ...layout.sections.map(createSectionPavementPolygon),
        ...layout.junctions.flatMap(createJunctionPavementPolygons),
        ...layout.sections.flatMap((section) =>
            createSectionEndCapPolygons(section),
        ),
        ...(layout.turningCircles ?? []).map(({ points }): Polygon => [
            createClosedRing(points),
        ]),
    ].filter((polygon: Polygon) => polygon.length > 0);

    return createPolygonUnion(pavementPolygons);
}

/**
 * Runs a boolean operation that can fail for almost identical coordinates.
 *
 * The library then reports an incomplete ring. Coarser coordinates, still far
 * below a visible size, join such points and let the operation finish.
 */
function runPolygonOperation(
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

function createPolygonUnion(polygons: readonly Polygon[]): MultiPolygon {
    if (polygons.length === 0) {
        return [];
    }

    return runPolygonOperation(union, polygons);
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

function createSectionPavementPolygon(section: RoadPavementSection): Polygon {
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

function createJunctionPavementPolygons(
    junction: RoadPavementJunction,
): readonly Polygon[] {
    if (junction.pathPoints === null || junction.pathProfiles === null) {
        return createJunctionTrianglePolygons(junction.points);
    }

    const startDescriptor = getRoadProfileDescriptor(junction.pathProfiles[0]);
    const endDescriptor = getRoadProfileDescriptor(junction.pathProfiles[1]);

    return [
        [
            createRoadPavementRing(
                junction.pathPoints,
                startDescriptor.rightBoundaryOffset,
                endDescriptor.rightBoundaryOffset,
                startDescriptor.leftBoundaryOffset,
                endDescriptor.leftBoundaryOffset,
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

    return runPolygonOperation(difference, [
        dilatePolygons(pavementUnion, width),
        pavementUnion,
    ]);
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

    return runPolygonOperation(difference, [smoothedOutline, pavementUnion]);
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

/**
 * Splits the asphalt boundary rings into straight edges with running offsets.
 * Rings of the pavement union include enclosed holes.
 */
function createPavementEdges(pavementUnion: MultiPolygon): PavementEdges {
    const frames: PavementEdgeFrame[] = [];
    const ringLengths: number[] = [];

    for (const polygon of pavementUnion) {
        for (const ring of polygon) {
            const contour: readonly RoadPoint[] = createOpenContour(ring);
            const ringIndex: number = ringLengths.length;
            let offset: number = 0;

            for (let index: number = 0; index < contour.length; index += 1) {
                const start: RoadPoint = contour[index];
                const end: RoadPoint = contour[(index + 1) % contour.length];
                const length: number = calculateDistance(start, end);

                if (length <= ROAD_GEOMETRY_EPSILON) {
                    continue;
                }

                frames.push({
                    directionX: (end.x - start.x) / length,
                    directionZ: (end.z - start.z) / length,
                    length,
                    offset,
                    ringIndex,
                    startX: start.x,
                    startZ: start.z,
                });
                offset += length;
            }

            ringLengths.push(offset);
        }
    }

    return { cells: createEdgeGrid(frames), frames, ringLengths };
}

function getEdgeCellKey(cellX: number, cellZ: number): number {
    return cellX * 65536 + cellZ;
}

function createEdgeGrid(
    frames: readonly PavementEdgeFrame[],
): ReadonlyMap<number, PavementEdgeFrame[]> {
    const cells: Map<number, PavementEdgeFrame[]> = new Map();

    for (const frame of frames) {
        const endX: number = frame.startX + frame.directionX * frame.length;
        const endZ: number = frame.startZ + frame.directionZ * frame.length;
        const firstCellX: number = Math.floor(
            (Math.min(frame.startX, endX) - EDGE_SEARCH_RADIUS) /
                EDGE_GRID_CELL_SIZE,
        );
        const lastCellX: number = Math.floor(
            (Math.max(frame.startX, endX) + EDGE_SEARCH_RADIUS) /
                EDGE_GRID_CELL_SIZE,
        );
        const firstCellZ: number = Math.floor(
            (Math.min(frame.startZ, endZ) - EDGE_SEARCH_RADIUS) /
                EDGE_GRID_CELL_SIZE,
        );
        const lastCellZ: number = Math.floor(
            (Math.max(frame.startZ, endZ) + EDGE_SEARCH_RADIUS) /
                EDGE_GRID_CELL_SIZE,
        );

        for (let cellX: number = firstCellX; cellX <= lastCellX; cellX += 1) {
            for (
                let cellZ: number = firstCellZ;
                cellZ <= lastCellZ;
                cellZ += 1
            ) {
                const key: number = getEdgeCellKey(cellX, cellZ);
                const cell: PavementEdgeFrame[] | undefined = cells.get(key);

                if (cell === undefined) {
                    cells.set(key, [frame]);
                } else {
                    cell.push(frame);
                }
            }
        }
    }

    return cells;
}

/**
 * Finds the nearest point of the asphalt boundary for a position.
 * Only the edges of the position's grid cell are searched. All edges are
 * searched when no edge lies within `EDGE_SEARCH_RADIUS`.
 */
function projectOntoPavementEdges(
    edges: PavementEdges,
    x: number,
    z: number,
): PavementEdgeProjection | null {
    const cell: readonly PavementEdgeFrame[] | undefined = edges.cells.get(
        getEdgeCellKey(
            Math.floor(x / EDGE_GRID_CELL_SIZE),
            Math.floor(z / EDGE_GRID_CELL_SIZE),
        ),
    );
    const nearest: PavementEdgeProjection | null =
        cell === undefined ? null : findNearestEdge(cell, x, z);

    if (nearest !== null && nearest.distance <= EDGE_SEARCH_RADIUS) {
        return nearest;
    }

    return findNearestEdge(edges.frames, x, z);
}

function findNearestEdge(
    frames: readonly PavementEdgeFrame[],
    x: number,
    z: number,
): PavementEdgeProjection | null {
    let nearest: PavementEdgeFrame | null = null;
    let nearestProjection: number = 0;
    let nearestSquaredDistance: number = Infinity;

    // This runs for every corner of every triangle, so it creates no objects.
    for (const frame of frames) {
        const offsetX: number = x - frame.startX;
        const offsetZ: number = z - frame.startZ;
        const projection: number =
            offsetX * frame.directionX + offsetZ * frame.directionZ;
        const clampedProjection: number = Math.min(
            frame.length,
            Math.max(0, projection),
        );
        const excess: number = projection - clampedProjection;
        const perpendicular: number =
            offsetX * frame.directionZ - offsetZ * frame.directionX;
        const squaredDistance: number =
            excess * excess + perpendicular * perpendicular;

        if (squaredDistance < nearestSquaredDistance) {
            nearest = frame;
            nearestProjection = clampedProjection;
            nearestSquaredDistance = squaredDistance;
        }
    }

    return nearest === null
        ? null
        : {
              along: nearest.offset + nearestProjection,
              distance: Math.sqrt(nearestSquaredDistance),
              frame: nearest,
          };
}

/**
 * Returns texture coordinates aligned to one straight asphalt edge.
 * Used where vertex projections cannot describe a triangle consistently.
 */
function calculateFrameUv(
    frame: PavementEdgeFrame,
    x: number,
    z: number,
    tile: TopTextureTile,
): readonly [number, number] {
    const offsetX: number = x - frame.startX;
    const offsetZ: number = z - frame.startZ;
    const along: number =
        frame.offset + offsetX * frame.directionX + offsetZ * frame.directionZ;
    const across: number = Math.abs(
        offsetX * frame.directionZ - offsetZ * frame.directionX,
    );

    return [along / tile.length, across / tile.width];
}

/**
 * Returns texture coordinates for the three corners of a top triangle.
 *
 * Each corner uses its own projection onto the asphalt boundary, so joints
 * follow the boundary smoothly around curves. The projections are used only
 * when they lie on one ring and do not stretch the texture beyond the longest
 * triangle edge, as happens at concave corners and across the ring start.
 * Other triangles use the straight edge nearest to the triangle centroid and
 * are reported as inaccurate, like projections that differ from the exact
 * centroid projection by more than `ROADSIDE_TOP_UV_TOLERANCE`.
 */
function calculateTriangleUvs(
    edges: PavementEdges,
    corners: readonly RoadPoint[],
    tile: TopTextureTile,
): TriangleUvs {
    const centroidX: number = (corners[0].x + corners[1].x + corners[2].x) / 3;
    const centroidZ: number = (corners[0].z + corners[1].z + corners[2].z) / 3;
    const centroid: PavementEdgeProjection | null = projectOntoPavementEdges(
        edges,
        centroidX,
        centroidZ,
    );

    if (centroid === null) {
        return {
            isAccurate: true,
            uvs: corners.map((corner: RoadPoint) => [
                corner.x / tile.length,
                corner.z / tile.width,
            ]),
        };
    }

    const projections: readonly PavementEdgeProjection[] = corners.map(
        (corner: RoadPoint): PavementEdgeProjection =>
            projectOntoPavementEdges(edges, corner.x, corner.z) ?? centroid,
    );
    const ringIndex: number = projections[0].frame.ringIndex;

    if (
        projections.every(
            (projection: PavementEdgeProjection) =>
                projection.frame.ringIndex === ringIndex,
        )
    ) {
        const ringLength: number = edges.ringLengths[ringIndex];
        const firstAlong: number = projections[0].along;
        const alongValues: readonly number[] = projections.map(
            (projection: PavementEdgeProjection): number => {
                const difference: number = projection.along - firstAlong;

                return (
                    firstAlong +
                    difference -
                    ringLength * Math.round(difference / ringLength)
                );
            },
        );
        const longestEdge: number = Math.max(
            calculateDistance(corners[0], corners[1]),
            calculateDistance(corners[1], corners[2]),
            calculateDistance(corners[2], corners[0]),
        );

        if (
            Math.max(...alongValues) - Math.min(...alongValues) <=
            longestEdge * ROADSIDE_TOP_MAX_STRETCH
        ) {
            const centroidDifference: number = centroid.along - firstAlong;
            const centroidAlong: number =
                firstAlong +
                centroidDifference -
                ringLength * Math.round(centroidDifference / ringLength);
            const alongError: number = Math.abs(
                centroidAlong -
                    (alongValues[0] + alongValues[1] + alongValues[2]) / 3,
            );
            const distanceError: number = Math.abs(
                centroid.distance -
                    (projections[0].distance +
                        projections[1].distance +
                        projections[2].distance) /
                        3,
            );

            return {
                isAccurate:
                    Math.max(alongError, distanceError) <=
                    ROADSIDE_TOP_UV_TOLERANCE,
                uvs: projections.map(
                    (
                        projection: PavementEdgeProjection,
                        index: number,
                    ): readonly [number, number] => [
                        alongValues[index] / tile.length,
                        projection.distance / tile.width,
                    ],
                ),
            };
        }
    }

    return {
        isAccurate: false,
        uvs: corners.map((corner: RoadPoint) =>
            calculateFrameUv(centroid.frame, corner.x, corner.z, tile),
        ),
    };
}

function appendSidewalkPolygons(
    builder: RoadsideGeometryBuilder,
    polygons: MultiPolygon,
    edgeFrames: PavementEdges,
): void {
    for (const polygon of polygons) {
        appendRaisedPolygon(
            builder,
            polygon,
            ROAD_SIDEWALK_ELEVATION,
            ROAD_ELEVATION,
            SIDEWALK_TOP_TEXTURE_TILE,
            edgeFrames,
        );
    }
}

function appendCurbPolygons(
    builder: RoadsideGeometryBuilder,
    polygons: MultiPolygon,
    edgeFrames: PavementEdges,
): void {
    for (const polygon of polygons) {
        appendRaisedPolygon(
            builder,
            polygon,
            ROAD_ELEVATION + ROAD_CURB_HEIGHT,
            ROAD_ELEVATION,
            CURB_TOP_TEXTURE_TILE,
            edgeFrames,
        );
    }
}

function appendRaisedPolygon(
    builder: RoadsideGeometryBuilder,
    polygon: Polygon,
    topElevation: number,
    baseElevation: number,
    topTextureTile: TopTextureTile,
    edgeFrames: PavementEdges,
): void {
    const contours: readonly (readonly RoadPoint[])[] = polygon
        .map(createOpenContour)
        .filter((contour: readonly RoadPoint[]) => contour.length >= 3);

    if (contours.length === 0) {
        return;
    }

    appendPolygonTop(
        builder,
        contours,
        topElevation,
        topTextureTile,
        edgeFrames,
    );
    appendPolygonFaces(builder, contours, topElevation, baseElevation);
}

function appendPolygonTop(
    builder: RoadsideGeometryBuilder,
    contours: readonly (readonly RoadPoint[])[],
    elevation: number,
    textureTile: TopTextureTile,
    edgeFrames: PavementEdges,
    heightAt?: (point: RoadPoint) => number,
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

    const pendingTriangles: (readonly RoadPoint[])[] = triangles
        .map((triangle: readonly number[]) =>
            triangle.map((vertexIndex: number) => vertices[vertexIndex]),
        )
        .reverse();

    while (pendingTriangles.length > 0) {
        const corners: readonly RoadPoint[] | undefined =
            pendingTriangles.pop();

        if (corners === undefined) {
            break;
        }

        const { isAccurate, uvs } = calculateTriangleUvs(
            edgeFrames,
            corners,
            textureTile,
        );

        if (!isAccurate) {
            const halves: readonly (readonly RoadPoint[])[] | null =
                splitTriangleAcrossLongestEdge(
                    corners,
                    ROADSIDE_TOP_MIN_TRIANGLE_EDGE,
                );

            if (halves !== null) {
                pendingTriangles.push(halves[1], halves[0]);
                continue;
            }
        }

        const firstVertexIndex: number = builder.positions.length / 3;

        corners.forEach((corner: RoadPoint, index: number) => {
            const [u, v] = uvs[index];

            appendRoadsideVertex(
                builder,
                corner,
                heightAt?.(corner) ?? elevation,
                u,
                v,
            );
        });

        appendNondegenerateTriangle(
            builder,
            builder.topIndices,
            firstVertexIndex,
            firstVertexIndex + 1,
            firstVertexIndex + 2,
        );
    }
}

/**
 * Splits a triangle across its longest edge when that edge is longer than the
 * minimum length. The corner order, and therefore the winding, is preserved.
 */
function splitTriangleAcrossLongestEdge(
    corners: readonly RoadPoint[],
    minEdgeLength: number,
): readonly (readonly RoadPoint[])[] | null {
    let longestIndex: number = 0;
    let longestLength: number = 0;

    for (let index: number = 0; index < 3; index += 1) {
        const length: number = calculateDistance(
            corners[index],
            corners[(index + 1) % 3],
        );

        if (length > longestLength) {
            longestLength = length;
            longestIndex = index;
        }
    }

    if (longestLength <= minEdgeLength) {
        return null;
    }

    const start: RoadPoint = corners[longestIndex];
    const end: RoadPoint = corners[(longestIndex + 1) % 3];
    const opposite: RoadPoint = corners[(longestIndex + 2) % 3];
    const middle: RoadPoint = {
        x: (start.x + end.x) / 2,
        z: (start.z + end.z) / 2,
    };

    return [
        [start, middle, opposite],
        [middle, end, opposite],
    ];
}

function appendPolygonFaces(
    builder: RoadsideGeometryBuilder,
    contours: readonly (readonly RoadPoint[])[],
    topElevation: number,
    baseElevation: number,
    heightAt?: (point: RoadPoint) => number,
): void {
    for (const contour of contours) {
        appendContourFaces(
            builder,
            contour,
            topElevation,
            baseElevation,
            heightAt,
        );
    }
}

function appendContourFaces(
    builder: RoadsideGeometryBuilder,
    contour: readonly RoadPoint[],
    topElevation: number,
    baseElevation: number,
    heightAt?: (point: RoadPoint) => number,
): void {
    const topV: number =
        (topElevation - baseElevation) / ROAD_CURB_TEXTURE_TILE_SIZE;
    let distanceAlongContour: number = 0;

    for (let index: number = 0; index < contour.length; index += 1) {
        const start: RoadPoint = contour[index];
        const end: RoadPoint = contour[(index + 1) % contour.length];
        const firstVertexIndex: number = builder.positions.length / 3;
        const startU: number =
            distanceAlongContour / ROAD_CURB_TEXTURE_TILE_SIZE;

        distanceAlongContour += calculateDistance(start, end);

        const endU: number = distanceAlongContour / ROAD_CURB_TEXTURE_TILE_SIZE;

        appendRoadsideVertex(
            builder,
            start,
            heightAt?.(start) ?? topElevation,
            startU,
            topV,
        );
        appendRoadsideVertex(
            builder,
            end,
            heightAt?.(end) ?? topElevation,
            endU,
            topV,
        );
        appendRoadsideVertex(builder, start, baseElevation, startU, 0);
        appendRoadsideVertex(builder, end, baseElevation, endU, 0);
        appendNondegenerateTriangle(
            builder,
            builder.faceIndices,
            firstVertexIndex,
            firstVertexIndex + 1,
            firstVertexIndex + 3,
        );
        appendNondegenerateTriangle(
            builder,
            builder.faceIndices,
            firstVertexIndex,
            firstVertexIndex + 3,
            firstVertexIndex + 2,
        );
    }
}

function appendNondegenerateTriangle(
    builder: RoadsideGeometryBuilder,
    indices: number[],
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

    if (doubleArea > MINIMUM_TRIANGLE_DOUBLE_AREA) {
        indices.push(firstIndex, secondIndex, thirdIndex);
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
    u: number,
    v: number,
): void {
    builder.positions.push(point.x, elevation, point.z);
    builder.uvs.push(u, v);
}

function setRoadsideGeometryAttributes(
    geometry: BufferGeometry,
    builder: RoadsideGeometryBuilder,
): void {
    geometry.setAttribute(
        'position',
        new Float32BufferAttribute(builder.positions, 3),
    );
    geometry.setAttribute('uv', new Float32BufferAttribute(builder.uvs, 2));
    geometry.setIndex([...builder.topIndices, ...builder.faceIndices]);
    geometry.addGroup(
        0,
        builder.topIndices.length,
        ROADSIDE_TOP_MATERIAL_INDEX,
    );
    geometry.addGroup(
        builder.topIndices.length,
        builder.faceIndices.length,
        ROADSIDE_FACE_MATERIAL_INDEX,
    );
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
