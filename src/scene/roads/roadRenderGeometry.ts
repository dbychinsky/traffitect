import {
    BufferGeometry,
    DataTexture,
    Float32BufferAttribute,
    LinearFilter,
    RepeatWrapping,
    RGBAFormat,
    SRGBColorSpace,
} from 'three';
import {
    calculatePathOffsetPoint,
    triangulateRoadPolygon,
} from '#/roads/roadGeometry';
import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfile,
    type RoadProfileDefinition,
} from '#/roads/model';
import type { RoadMarkingStandardId } from '#/roads/markings/roadMarkingStandards';
import {
    buildRoadMarkings,
    getRoadMarkingDashRanges,
    type RoadMarking,
    type RoadMarkingColor,
    type RoadMarkingLayout,
    type RoadMarkingPath,
    type YieldLineRoadMarking,
} from '#/roads/markings/roadMarkings';
import type { CrosswalkStripeMarking } from '#/roads/markings/crosswalkMarkings';
import {
    InvalidRoadStripError,
    validateProfileRoadStrip,
} from '#/roads/roadStripValidation';

export const ROAD_ELEVATION: number = 0.04;
export const ROAD_MARKING_ELEVATION: number = 0.012;
const ROAD_MARKING_JOIN_SEGMENTS: number = 8;
const TRAJECTORY_DASH_LENGTH: number = 0.32;
const TRAJECTORY_GAP_LENGTH: number = 0.42;
const TRAJECTORY_WIDTH: number = 0.06;
const TRAJECTORY_ELEVATION: number = ROAD_ELEVATION + 0.08;
const ASPHALT_TEXTURE_SIZE: number = 64;
const ASPHALT_TEXTURE_SCALE: number = 1.6;
const ROAD_MARKING_COLORS: readonly RoadMarkingColor[] = ['white', 'yellow'];

/** Contains one generated mesh for all markings of one paint color. */
export interface RoadMarkingGeometry {
    readonly color: RoadMarkingColor;
    readonly geometry: BufferGeometry;
}

/**
 * Defines the depth-rendering rules for an asphalt junction surface.
 *
 * Junctions intentionally overlap trimmed road sections slightly.
 * Their depth offset prevents coplanar surfaces from flickering at the seam.
 */
export interface RoadJunctionSurfaceRendering {
    readonly renderOrder: number;
    readonly shouldDisableDepthWrite: boolean;
    readonly shouldUsePolygonOffset: boolean;
}

const ROAD_JUNCTION_RENDER_ORDER: number = 1;

/**
 * Returns rendering settings that keep a junction surface above its road sections.
 */
export function getRoadJunctionSurfaceRendering(
    isCurvedJoin: boolean,
): RoadJunctionSurfaceRendering {
    return {
        renderOrder: ROAD_JUNCTION_RENDER_ORDER,
        shouldDisableDepthWrite: isCurvedJoin,
        shouldUsePolygonOffset: true,
    };
}

/** Creates a textured strip mesh for a road or trajectory path. */
export function createRoadStripGeometry(
    points: readonly RoadPoint[],
    startWidth: number,
    elevation: number,
    endWidth: number = startWidth,
): BufferGeometry {
    return createRoadStripBetweenOffsets(
        points,
        startWidth / 2,
        -startWidth / 2,
        elevation,
        endWidth / 2,
        -endWidth / 2,
    );
}

/**
 * Creates a road strip using the signed pavement boundaries of a profile.
 */
export function createProfileRoadStripGeometry(
    points: readonly RoadPoint[],
    profile: RoadProfileDefinition,
    elevation: number,
): BufferGeometry {
    const descriptor = getRoadProfileDescriptor(profile);
    if (descriptor.asymmetricOrientation !== null) {
        const validation = validateProfileRoadStrip(points, profile);
        if (!validation.valid) {
            throw new InvalidRoadStripError(validation.reason);
        }
    }
    return createRoadStripBetweenOffsets(
        points,
        descriptor.rightBoundaryOffset,
        descriptor.leftBoundaryOffset,
        elevation,
        descriptor.rightBoundaryOffset,
        descriptor.leftBoundaryOffset,
    );
}

function createRoadStripBetweenOffsets(
    points: readonly RoadPoint[],
    startRight: number,
    startLeft: number,
    elevation: number,
    endRight: number,
    endLeft: number,
): BufferGeometry {
    const geometry = new BufferGeometry();

    if (points.length < 2) {
        return geometry;
    }

    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];

    appendRoadStripVertices(
        positions,
        textureCoordinates,
        points,
        startRight,
        startLeft,
        endRight,
        endLeft,
        elevation,
    );
    appendRoadStripIndices(indices, points.length);
    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function appendRoadStripVertices(
    positions: number[],
    textureCoordinates: number[],
    points: readonly RoadPoint[],
    startRight: number,
    startLeft: number,
    endRight: number,
    endLeft: number,
    elevation: number,
): void {
    const pathProgresses: readonly number[] = calculatePathProgresses(points);

    points.forEach((point, pointIndex) => {
        const progress: number = smoothStep(pathProgresses[pointIndex]);
        const rightOffset: number = interpolateNumber(
            startRight,
            endRight,
            progress,
        );
        const leftOffset: number = interpolateNumber(
            startLeft,
            endLeft,
            progress,
        );
        const leftPoint: RoadPoint = calculatePathOffsetPoint(
            points,
            pointIndex,
            rightOffset,
        );
        const rightPoint: RoadPoint = calculatePathOffsetPoint(
            points,
            pointIndex,
            leftOffset,
        );

        appendVertex(positions, textureCoordinates, leftPoint, elevation);
        appendVertex(positions, textureCoordinates, rightPoint, elevation);
    });
}

function calculatePathProgresses(
    points: readonly RoadPoint[],
): readonly number[] {
    const distances: number[] = [0];

    for (let index: number = 1; index < points.length; index += 1) {
        distances.push(
            distances[index - 1] +
                calculateDistance(points[index - 1], points[index]),
        );
    }

    const pathLength: number = distances.at(-1) ?? 0;

    return pathLength === 0
        ? distances.map(() => 0)
        : distances.map((distance) => distance / pathLength);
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

function appendRoadStripIndices(indices: number[], pointCount: number): void {
    for (
        let pointIndex: number = 0;
        pointIndex < pointCount - 1;
        pointIndex += 1
    ) {
        const leftCurrent: number = pointIndex * 2;
        const rightCurrent: number = leftCurrent + 1;
        const leftNext: number = leftCurrent + 2;
        const rightNext: number = leftCurrent + 3;

        indices.push(
            leftCurrent,
            rightCurrent,
            leftNext,
            rightCurrent,
            rightNext,
            leftNext,
        );
    }
}

/** Creates a triangulated mesh for a junction polygon. */
export function createPolygonGeometry(
    points: readonly RoadPoint[],
    elevation: number,
): BufferGeometry {
    const geometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [...triangulateRoadPolygon(points)];

    points.forEach((point) =>
        appendVertex(positions, textureCoordinates, point, elevation),
    );

    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

/** Builds markings for an uncommitted road preview. */
export function getPreviewRoadMarkingLayout(
    points: readonly RoadPoint[],
    profile: RoadProfile,
    standardId: RoadMarkingStandardId,
): RoadMarkingLayout {
    if (points.length < 2) {
        return buildRoadMarkings(
            { junctions: [], sections: [] },
            { standardId },
        );
    }

    const layout: RoadMarkingLayout = buildRoadMarkings(
        {
            junctions: [],
            sections: [
                {
                    endPoint: points.at(-1)!,
                    endJunctionId: null,
                    hasEndCap: true,
                    hasEndCurvedJunction: false,
                    hasEndJunction: false,
                    hasStartCap: true,
                    hasStartCurvedJunction: false,
                    hasStartJunction: false,
                    id: 'preview',
                    pathPoints: points,
                    profile,
                    startJunctionId: null,
                    startPoint: points[0],
                },
            ],
        },
        { standardId },
    );

    return layout;
}

/** Creates one mesh per road-marking paint color. */
export function createRoadMarkingGeometries(
    markings: readonly RoadMarking[],
): readonly RoadMarkingGeometry[] {
    return ROAD_MARKING_COLORS.flatMap((color: RoadMarkingColor) => {
        const colorMarkings: readonly RoadMarking[] = markings.filter(
            (marking: RoadMarking) => marking.color === color,
        );

        return colorMarkings.length === 0
            ? []
            : [{ color, geometry: createRoadMarkingGeometry(colorMarkings) }];
    });
}

/**
 * Creates one batched geometry for all white crosswalk stripe bars.
 */
export function createCrosswalkMarkingGeometry(
    stripes: readonly CrosswalkStripeMarking[],
): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];

    for (const stripe of stripes) {
        appendCrosswalkStripe(positions, textureCoordinates, indices, stripe);
    }

    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function createRoadMarkingGeometry(
    markings: readonly RoadMarking[],
): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];

    for (const marking of markings) {
        appendRoadMarking(positions, textureCoordinates, indices, marking);
    }

    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function appendCrosswalkStripe(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    stripe: CrosswalkStripeMarking,
): void {
    const firstVertexIndex: number = positions.length / 3;

    for (const corner of stripe.corners) {
        appendVertex(
            positions,
            textureCoordinates,
            corner,
            ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
        );
    }

    indices.push(
        firstVertexIndex,
        firstVertexIndex + 1,
        firstVertexIndex + 2,
        firstVertexIndex,
        firstVertexIndex + 2,
        firstVertexIndex + 3,
    );
}

function appendRoadMarking(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    marking: RoadMarking,
): void {
    if (marking.kind === 'solid-line') {
        appendMarkingPath(
            positions,
            textureCoordinates,
            indices,
            marking.path,
            marking.width,
        );
        return;
    }

    if (marking.kind === 'dashed-line') {
        appendDashedMarkingPath(
            positions,
            textureCoordinates,
            indices,
            marking,
        );
        return;
    }

    if (marking.kind === 'double-solid-line') {
        for (const path of marking.paths) {
            appendMarkingPath(
                positions,
                textureCoordinates,
                indices,
                path,
                marking.width,
            );
        }
        return;
    }

    if (marking.kind === 'stop-line') {
        appendMarkingPath(
            positions,
            textureCoordinates,
            indices,
            marking.path,
            marking.width,
        );
        return;
    }

    if (marking.kind === 'yield-line') {
        appendYieldLineMarking(positions, textureCoordinates, indices, marking);
        return;
    }

    if (marking.kind === 'pavement-symbol') {
        for (const polygon of marking.polygons) {
            appendMarkingPolygon(
                positions,
                textureCoordinates,
                indices,
                polygon,
            );
        }
        return;
    }

    appendMarkingPolygon(
        positions,
        textureCoordinates,
        indices,
        marking.points,
    );
}

function appendYieldLineMarking(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    marking: YieldLineRoadMarking,
): void {
    for (const triangle of marking.triangles) {
        const firstVertexIndex: number = positions.length / 3;

        appendVertex(
            positions,
            textureCoordinates,
            triangle.tip,
            ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
        );
        appendVertex(
            positions,
            textureCoordinates,
            triangle.leftBase,
            ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
        );
        appendVertex(
            positions,
            textureCoordinates,
            triangle.rightBase,
            ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
        );
        indices.push(
            firstVertexIndex,
            firstVertexIndex + 1,
            firstVertexIndex + 2,
        );
    }
}

function appendDashedMarkingPath(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    marking: Extract<RoadMarking, { readonly kind: 'dashed-line' }>,
): void {
    for (const dashRange of getRoadMarkingDashRanges(
        marking.path,
        marking.dashLength,
        marking.gapLength,
        marking.shouldSuppressShortDash ? marking.dashLength : 0,
    )) {
        appendPathMarking(
            positions,
            textureCoordinates,
            indices,
            marking.path.points,
            dashRange.startDistance,
            dashRange.endDistance,
            marking.width,
        );
    }
}

function appendMarkingPath(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    path: RoadMarkingPath,
    width: number,
): void {
    appendPathMarking(
        positions,
        textureCoordinates,
        indices,
        path.points,
        path.startDistance,
        path.endDistance,
        width,
    );
}

/**
 * Appends one filled marking polygon, such as an arrow outline or a glyph
 * stroke.
 */
function appendMarkingPolygon(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    points: readonly RoadPoint[],
): void {
    const firstVertexIndex: number = positions.length / 3;

    for (const point of points) {
        appendVertex(
            positions,
            textureCoordinates,
            point,
            ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
        );
    }
    indices.push(
        ...triangulateRoadPolygon(points).map(
            (index) => firstVertexIndex + index,
        ),
    );
}
/** Creates a dashed mesh for a lane trajectory overlay. */
export function createDashedTrajectoryGeometry(
    points: readonly RoadPoint[],
): BufferGeometry {
    const geometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];

    for (let index: number = 0; index < points.length - 1; index += 1) {
        appendDashedTrajectorySegment(
            positions,
            textureCoordinates,
            indices,
            points[index],
            points[index + 1],
        );
    }

    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function appendDashedTrajectorySegment(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): void {
    const direction: RoadPoint = calculateUnitDirection(startPoint, endPoint);
    const length: number = calculateDistance(startPoint, endPoint);

    for (
        let dashStart: number = 0;
        dashStart < length;
        dashStart += TRAJECTORY_DASH_LENGTH + TRAJECTORY_GAP_LENGTH
    ) {
        appendMarkingQuad(
            positions,
            textureCoordinates,
            indices,
            movePoint(startPoint, direction, dashStart),
            movePoint(
                startPoint,
                direction,
                Math.min(dashStart + TRAJECTORY_DASH_LENGTH, length),
            ),
            TRAJECTORY_WIDTH,
            TRAJECTORY_ELEVATION,
        );
    }
}

function appendPathMarking(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    points: readonly RoadPoint[],
    markingStart: number,
    markingEnd: number,
    width: number,
): void {
    let segmentStartDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const segmentLength: number = calculateDistance(
            points[index],
            points[index + 1],
        );
        const segmentEndDistance: number = segmentStartDistance + segmentLength;
        const overlapStart: number = Math.max(
            markingStart,
            segmentStartDistance,
        );
        const overlapEnd: number = Math.min(markingEnd, segmentEndDistance);

        if (overlapStart < overlapEnd) {
            const direction: RoadPoint = calculateUnitDirection(
                points[index],
                points[index + 1],
            );
            appendMarkingQuad(
                positions,
                textureCoordinates,
                indices,
                movePoint(
                    points[index],
                    direction,
                    overlapStart - segmentStartDistance,
                ),
                movePoint(
                    points[index],
                    direction,
                    overlapEnd - segmentStartDistance,
                ),
                width,
            );
        }

        if (
            markingStart < segmentEndDistance &&
            segmentEndDistance < markingEnd
        ) {
            appendMarkingJoin(
                positions,
                textureCoordinates,
                indices,
                points[index + 1],
                width,
            );
        }

        segmentStartDistance = segmentEndDistance;
    }
}

function appendMarkingJoin(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    centrePoint: RoadPoint,
    width: number,
): void {
    const centreVertexIndex: number = positions.length / 3;
    const elevation: number = ROAD_ELEVATION + ROAD_MARKING_ELEVATION;

    appendVertex(positions, textureCoordinates, centrePoint, elevation);

    for (
        let index: number = 0;
        index < ROAD_MARKING_JOIN_SEGMENTS;
        index += 1
    ) {
        const angle: number =
            (index / ROAD_MARKING_JOIN_SEGMENTS) * Math.PI * 2;
        const point: RoadPoint = {
            x: centrePoint.x + Math.cos(angle) * (width / 2),
            z: centrePoint.z + Math.sin(angle) * (width / 2),
        };

        appendVertex(positions, textureCoordinates, point, elevation);
    }

    for (
        let index: number = 0;
        index < ROAD_MARKING_JOIN_SEGMENTS;
        index += 1
    ) {
        indices.push(
            centreVertexIndex,
            centreVertexIndex + index + 1,
            centreVertexIndex + ((index + 1) % ROAD_MARKING_JOIN_SEGMENTS) + 1,
        );
    }
}

function appendMarkingQuad(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    width: number,
    elevation: number = ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
): void {
    const firstVertexIndex: number = positions.length / 3;
    const direction: RoadPoint = calculateUnitDirection(startPoint, endPoint);
    const normal: RoadPoint = { x: -direction.z, z: direction.x };
    const halfWidth: number = width / 2;

    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(startPoint, normal, halfWidth),
        elevation,
    );
    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(startPoint, normal, -halfWidth),
        elevation,
    );
    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(endPoint, normal, halfWidth),
        elevation,
    );
    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(endPoint, normal, -halfWidth),
        elevation,
    );
    indices.push(
        firstVertexIndex,
        firstVertexIndex + 1,
        firstVertexIndex + 2,
        firstVertexIndex + 1,
        firstVertexIndex + 3,
        firstVertexIndex + 2,
    );
}

function appendVertex(
    positions: number[],
    textureCoordinates: number[],
    point: RoadPoint,
    elevation: number,
): void {
    positions.push(point.x, elevation, point.z);
    textureCoordinates.push(
        point.x / ASPHALT_TEXTURE_SCALE,
        point.z / ASPHALT_TEXTURE_SCALE,
    );
}

function setGeometryAttributes(
    geometry: BufferGeometry,
    positions: readonly number[],
    textureCoordinates: readonly number[],
    indices: number[],
): void {
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute(
        'uv',
        new Float32BufferAttribute(textureCoordinates, 2),
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
}

function calculateUnitDirection(from: RoadPoint, to: RoadPoint): RoadPoint {
    const distance: number = calculateDistance(from, to);

    return { x: (to.x - from.x) / distance, z: (to.z - from.z) / distance };
}

function calculateDistance(from: RoadPoint, to: RoadPoint): number {
    return Math.hypot(to.x - from.x, to.z - from.z);
}

function movePoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function offsetPoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return movePoint(point, direction, distance);
}

/** Creates the deterministic asphalt texture used by rendered road surfaces. */
export function createAsphaltTexture(): DataTexture {
    const pixelCount: number = ASPHALT_TEXTURE_SIZE * ASPHALT_TEXTURE_SIZE;
    const pixels: Uint8Array = new Uint8Array(pixelCount * 4);

    for (let pixelIndex: number = 0; pixelIndex < pixelCount; pixelIndex += 1) {
        const noise: number = calculateAsphaltNoise(pixelIndex);
        const offset: number = pixelIndex * 4;

        pixels[offset] = noise;
        pixels[offset + 1] = noise;
        pixels[offset + 2] = noise;
        pixels[offset + 3] = 255;
    }

    const texture = new DataTexture(
        pixels,
        ASPHALT_TEXTURE_SIZE,
        ASPHALT_TEXTURE_SIZE,
        RGBAFormat,
    );
    texture.colorSpace = SRGBColorSpace;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearFilter;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.needsUpdate = true;

    return texture;
}

function calculateAsphaltNoise(pixelIndex: number): number {
    const x: number = pixelIndex % ASPHALT_TEXTURE_SIZE;
    const y: number = Math.floor(pixelIndex / ASPHALT_TEXTURE_SIZE);
    const fineHash: number = createAsphaltHash(x + 1, y + 1);
    const coarseHash: number = createAsphaltHash(
        Math.floor(x / 4) + 1,
        Math.floor(y / 4) + 1,
    );
    const fineGrain: number = ((fineHash >>> 16) & 15) - 7;
    const coarseGrain: number = ((coarseHash >>> 16) & 15) - 7;
    const rareAggregateVariation: number = (fineHash & 255) === 0 ? -6 : 0;

    return (
        236 + fineGrain + Math.round(coarseGrain * 0.6) + rareAggregateVariation
    );
}

function createAsphaltHash(x: number, y: number): number {
    const positionHash: number =
        Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263);
    const mixedHash: number = Math.imul(
        positionHash ^ (positionHash >>> 13),
        1_274_126_177,
    );

    return mixedHash ^ (mixedHash >>> 16);
}
