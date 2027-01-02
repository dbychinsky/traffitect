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
    type Polygon,
    type Ring,
    union,
} from 'polygon-clipping';
import type { RoadPoint } from '#/roads/model';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import type {
    RoadPavementJunction,
    RoadPavementLayout,
    RoadPavementSection,
} from '#/roads/roadGeometry';
import { triangulateRoadPolygon } from '#/roads/roadGeometryPrimitives';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';
import {
    RESIDENTIAL_CURB_WIDTH,
    RESIDENTIAL_SIDEWALK_OFFSET,
    ROADSIDE_WIDTHS,
    SIDEWALK_WIDTH,
} from '#/roads/sidewalkTypes';
import {
    getJoinEdgeOffsets,
    getProfileEdgeOffsets,
} from '#/roads/widening/roadTransition';
import type { DrivewayAccess } from '#/scene/roads/drivewayAccess';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';
import {
    createClosedRing,
    createOpenContour,
    createPavementBandPolygons,
    createRoadPavementRing,
    createSectionEndCapPolygons,
    createSmoothedOutline,
    createSmoothedSidewalkPolygons,
    dilatePolygons,
    RESIDENTIAL_CORNER_RADIUS,
    ROAD_GEOMETRY_EPSILON,
    runPolygonOperation,
} from '#/scene/roads/roadsidePolygons';
import {
    ROAD_CURB_TEXTURE_TILE_SIZE,
    ROAD_SIDEWALK_TEXTURE_TILE_LENGTH,
    ROAD_SIDEWALK_TEXTURE_TILE_WIDTH,
} from '#/scene/roads/roadsideTexture';
import {
    createBareApproaches,
    createBareAreas,
    createResidentialRegions,
} from '#/scene/roads/sidewalkRegions';
import { SCENE_VISUAL_SURFACE_SIZE } from '#/scene/sceneConstants';
import { SCENERY_KINDS } from '#/scenery/scenery';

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
export const ROAD_SIDEWALK_WIDTH: number = SIDEWALK_WIDTH;

/**
 * Height of the sidewalk above the asphalt surface.
 */
export const ROAD_SIDEWALK_HEIGHT: number = 0.03;

const ROAD_SIDEWALK_ELEVATION: number = ROAD_ELEVATION + ROAD_SIDEWALK_HEIGHT;

/** Stays above the epsilon after rounding to 32-bit positions. */
const MINIMUM_TRIANGLE_DOUBLE_AREA: number = 0.000002;

/** Material slot of horizontal roadside surfaces. */
export const ROADSIDE_TOP_MATERIAL_INDEX: number = 0;

/** Material slot of vertical roadside faces. */
export const ROADSIDE_FACE_MATERIAL_INDEX: number = 1;

/** Material slot of the curb tops beside residential lawns. */
export const ROADSIDE_CURB_TOP_MATERIAL_INDEX: number = 2;

/** Material slot of residential lawns. */
export const ROADSIDE_LAWN_MATERIAL_INDEX: number = 3;

/** Distance from the asphalt within which a crosswalk reaches a sidewalk. */
const CROSSWALK_REACH: number = 1.2;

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
    readonly curbTopIndices: number[];
    readonly faceIndices: number[];
    readonly lawnIndices: number[];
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
 * An urban sidewalk replaces the curb: its raised edge meets the asphalt
 * directly. A residential sidewalk lies behind a curb and a lawn, which are
 * paved at driveways and crosswalks. A road without a sidewalk has no band.
 */
export function createRoadsideGeometry(
    layout: RoadPavementLayout,
    treatment: RoadsideTreatment,
    accesses: readonly DrivewayAccess[] = [],
    crosswalks: readonly CrosswalkArea[] = [],
): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();

    if (treatment === 'none') {
        return geometry;
    }

    const builder: RoadsideGeometryBuilder = {
        curbTopIndices: [],
        faceIndices: [],
        lawnIndices: [],
        positions: [],
        topIndices: [],
        uvs: [],
    };
    const pavementUnion: MultiPolygon = createPavementUnion(layout);
    const edgeFrames: PavementEdges = createPavementEdges(pavementUnion);

    if (treatment === 'sidewalk') {
        const urbanBand: MultiPolygon = removeAreas(
            createSmoothedSidewalkPolygons(pavementUnion, ROAD_SIDEWALK_WIDTH),
            createBareAreas(layout, ROAD_SIDEWALK_WIDTH),
        );
        const residential: ResidentialRoadside | null =
            createResidentialRoadside(layout, pavementUnion);

        if (residential !== null) {
            appendResidentialLand(
                builder,
                residential,
                [
                    ...createDrivewayCuts(
                        accesses,
                        edgeFrames,
                        ROADSIDE_WIDTHS.residential,
                    ),
                    ...crosswalks.map(createCrosswalkPassage),
                ],
                edgeFrames,
            );
        }
        appendSidewalkPolygons(
            builder,
            lowerDrivewayCrossings(
                builder,
                residential === null
                    ? urbanBand
                    : runPolygonOperation(union, [
                          removeAreas(urbanBand, residential.land),
                          residential.sidewalk,
                      ]),
                accesses,
                edgeFrames,
                ROAD_SIDEWALK_WIDTH,
                ROAD_SIDEWALK_HEIGHT,
                SIDEWALK_TOP_TEXTURE_TILE,
            ),
            edgeFrames,
        );
    } else {
        const band: MultiPolygon = removeAreas(
            createPavementBandPolygons(pavementUnion, ROAD_CURB_WIDTH),
            createBareAreas(layout, ROAD_CURB_WIDTH),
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

/** Contains the parts of a crosswalk that lead to a sidewalk. */
export type CrosswalkArea = Pick<
    RoadCrosswalk,
    'center' | 'crossingDirection' | 'crossingPolygon'
>;

/** Contains the surfaces beside all residential streets. */
interface ResidentialRoadside {
    readonly curb: MultiPolygon;
    /** Land on which these surfaces replace the urban sidewalk. */
    readonly land: readonly Polygon[];
    readonly lawn: MultiPolygon;
    readonly sidewalk: MultiPolygon;
}

/**
 * Builds the cross section of residential streets: curb, lawn, and sidewalk.
 * Returns null on a map without such a street.
 */
function createResidentialRoadside(
    layout: RoadPavementLayout,
    pavementUnion: MultiPolygon,
): ResidentialRoadside | null {
    const regions = createResidentialRegions(layout);
    if (regions === null) return null;

    const bareAreas: readonly Polygon[] = createBareAreas(
        layout,
        ROADSIDE_WIDTHS.residential,
    );
    const complete: MultiPolygon = removeAreas(
        runPolygonOperation(union, regions.complete),
        bareAreas,
    );
    const outline = (width: number): MultiPolygon =>
        createSmoothedOutline(pavementUnion, width, RESIDENTIAL_CORNER_RADIUS);
    const curbOutline: MultiPolygon = dilatePolygons(
        pavementUnion,
        RESIDENTIAL_CURB_WIDTH,
    );
    const lawnOutline: MultiPolygon = outline(RESIDENTIAL_SIDEWALK_OFFSET);
    const sidewalk: MultiPolygon = removeAreas(
        mergeAreas([
            intersectAreas(
                removeAreas(outline(ROADSIDE_WIDTHS.residential), lawnOutline),
                complete,
            ),
            ...regions.shifts.map(({ sidewalk: area }) => area),
        ]),
        [
            ...pavementUnion,
            ...createBareApproaches(
                layout,
                ROADSIDE_WIDTHS.residential + RESIDENTIAL_CORNER_RADIUS,
            ),
        ],
    );
    const shiftAreas: readonly Polygon[] = regions.shifts.map(
        ({ area }) => area,
    );

    return {
        curb: removeAreas(
            intersectAreas(curbOutline, mergeAreas([complete, ...shiftAreas])),
            [...pavementUnion, ...sidewalk],
        ),
        land: regions.land,
        lawn: removeAreas(
            mergeAreas([intersectAreas(lawnOutline, complete), ...shiftAreas]),
            [...curbOutline, ...sidewalk],
        ),
        sidewalk,
    };
}

/**
 * Adds curbs and lawns. Where people or vehicles cross them, pavement rises
 * from the asphalt to the sidewalk instead.
 */
function appendResidentialLand(
    builder: RoadsideGeometryBuilder,
    { curb, lawn }: ResidentialRoadside,
    passages: readonly Polygon[],
    edges: PavementEdges,
): void {
    for (const polygon of removeAreas(curb, passages)) {
        appendRaisedPolygon(
            builder,
            polygon,
            ROAD_SIDEWALK_ELEVATION,
            ROAD_ELEVATION,
            CURB_TOP_TEXTURE_TILE,
            edges,
            builder.curbTopIndices,
        );
    }
    for (const polygon of removeAreas(lawn, passages)) {
        appendLawn(builder, polygon);
    }
    if (passages.length === 0) return;

    appendSlopedPolygons(
        builder,
        intersectAreas(
            mergeAreas([curb, lawn]),
            runPolygonOperation(union, passages),
        ),
        edges,
        RESIDENTIAL_SIDEWALK_OFFSET,
        ROAD_SIDEWALK_HEIGHT,
        SIDEWALK_TOP_TEXTURE_TILE,
    );
}

/** Extends a crosswalk from the asphalt to the sidewalks on both sides. */
function createCrosswalkPassage({
    center,
    crossingDirection: { x, z },
    crossingPolygon,
}: CrosswalkArea): Polygon {
    return [
        createClosedRing(
            crossingPolygon.map((corner) => {
                const side: number = Math.sign(
                    (corner.x - center.x) * x + (corner.z - center.z) * z,
                );

                return {
                    x: corner.x + x * side * CROSSWALK_REACH,
                    z: corner.z + z * side * CROSSWALK_REACH,
                };
            }),
        ),
    ];
}

function mergeAreas(areas: readonly (MultiPolygon | Polygon)[]): MultiPolygon {
    const shapes = areas.filter((area) => area.length > 0);

    return shapes.length === 0 ? [] : runPolygonOperation(union, shapes);
}

function intersectAreas(
    first: MultiPolygon,
    second: MultiPolygon,
): MultiPolygon {
    return first.length === 0 || second.length === 0
        ? []
        : runPolygonOperation(intersection, [first, second]);
}

function removeAreas(
    shape: MultiPolygon,
    areas: readonly Polygon[],
): MultiPolygon {
    return shape.length === 0 || areas.length === 0
        ? shape
        : runPolygonOperation(difference, [shape, ...areas]);
}

/** Returns the land of the driveways that reach the band beside a road. */
function createDrivewayCuts(
    accesses: readonly DrivewayAccess[],
    edges: PavementEdges,
    bandWidth: number,
): readonly Polygon[] {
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

    return cuts;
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
    const cuts: readonly Polygon[] = createDrivewayCuts(
        accesses,
        edges,
        bandWidth,
    );
    if (cuts.length === 0) return band;
    const mask: MultiPolygon = runPolygonOperation(union, cuts);
    const crossing: MultiPolygon = runPolygonOperation(intersection, [
        band,
        mask,
    ]);
    if (crossing.length === 0) return band;
    appendSlopedPolygons(builder, crossing, edges, bandWidth, height, texture);

    return runPolygonOperation(difference, [band, mask]);
}

/** Adds pavement that rises from the asphalt to the height of a band. */
function appendSlopedPolygons(
    builder: RoadsideGeometryBuilder,
    polygons: MultiPolygon,
    edges: PavementEdges,
    bandWidth: number,
    height: number,
    texture: TopTextureTile,
): void {
    const elevation = (point: RoadPoint): number =>
        ROAD_ELEVATION +
        height *
            Math.min(
                1,
                (projectOntoPavementEdges(edges, point.x, point.z)?.distance ??
                    bandWidth) / bandWidth,
            );
    for (const polygon of polygons) {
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

function createSectionPavementPolygon(section: RoadPavementSection): Polygon {
    return [
        createRoadPavementRing(
            section.pathPoints,
            getProfileEdgeOffsets(section.pathPoints, section.profile),
        ),
    ];
}

function createJunctionPavementPolygons(
    junction: RoadPavementJunction,
): readonly Polygon[] {
    if (junction.pathPoints === null || junction.pathProfiles === null) {
        return createJunctionTrianglePolygons(junction.points);
    }

    return [
        [
            createRoadPavementRing(
                junction.pathPoints,
                getJoinEdgeOffsets(
                    junction.pathPoints,
                    junction.pathProfiles,
                    junction.transition,
                ),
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
    topIndices: number[] = builder.topIndices,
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
        undefined,
        topIndices,
    );
    appendPolygonFaces(builder, contours, topElevation, baseElevation);
}

/** Adds a lawn with the texture coordinates of the meadow around it. */
function appendLawn(builder: RoadsideGeometryBuilder, polygon: Polygon): void {
    const contours: readonly (readonly RoadPoint[])[] = polygon
        .map(createOpenContour)
        .filter((contour) => contour.length >= 3);
    if (contours.length === 0) return;

    const addVertex = (point: RoadPoint, elevation: number): number => {
        appendRoadsideVertex(
            builder,
            point,
            elevation,
            point.x / SCENE_VISUAL_SURFACE_SIZE + 0.5,
            0.5 - point.z / SCENE_VISUAL_SURFACE_SIZE,
        );

        return builder.positions.length / 3 - 1;
    };
    const top: readonly number[] = contours
        .flat()
        .map((point) => addVertex(point, ROAD_SIDEWALK_ELEVATION));
    for (const [first, second, third] of ShapeUtils.triangulateShape(
        contours[0].map(toVector2),
        contours.slice(1).map((contour) => contour.map(toVector2)),
    )) {
        // The ground material shows only the front, which has to look up.
        appendNondegenerateTriangle(
            builder,
            builder.lawnIndices,
            top[first],
            top[third],
            top[second],
        );
    }
    for (const contour of contours) {
        contour.forEach((start, index) => {
            const end: RoadPoint = contour[(index + 1) % contour.length];
            const corners: readonly number[] = [
                addVertex(start, ROAD_SIDEWALK_ELEVATION),
                addVertex(end, ROAD_SIDEWALK_ELEVATION),
                addVertex(end, 0),
                addVertex(start, 0),
            ];
            appendNondegenerateTriangle(
                builder,
                builder.lawnIndices,
                corners[0],
                corners[1],
                corners[2],
            );
            appendNondegenerateTriangle(
                builder,
                builder.lawnIndices,
                corners[0],
                corners[2],
                corners[3],
            );
        });
    }
}

function appendPolygonTop(
    builder: RoadsideGeometryBuilder,
    contours: readonly (readonly RoadPoint[])[],
    elevation: number,
    textureTile: TopTextureTile,
    edgeFrames: PavementEdges,
    heightAt?: (point: RoadPoint) => number,
    topIndices: number[] = builder.topIndices,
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
            topIndices,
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
    geometry.setIndex([
        ...builder.topIndices,
        ...builder.faceIndices,
        ...builder.curbTopIndices,
        ...builder.lawnIndices,
    ]);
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
    let start: number = builder.topIndices.length + builder.faceIndices.length;
    for (const [indices, materialIndex] of [
        [builder.curbTopIndices, ROADSIDE_CURB_TOP_MATERIAL_INDEX],
        [builder.lawnIndices, ROADSIDE_LAWN_MATERIAL_INDEX],
    ] as const) {
        if (indices.length === 0) continue;
        geometry.addGroup(start, indices.length, materialIndex);
        start += indices.length;
    }
    geometry.computeVertexNormals();
    // The end of a lawn has the light of the meadow, so no dark step is visible.
    const normals = geometry.getAttribute('normal');
    for (const index of builder.lawnIndices) normals.setXYZ(index, 0, 1, 0);
}

function toVector2(point: RoadPoint): Vector2 {
    return new Vector2(point.x, point.z);
}
